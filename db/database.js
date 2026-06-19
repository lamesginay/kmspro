'use strict';
const fs   = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');

const FILE = path.join(__dirname, 'kms.json');

const DEFAULTS = {
  users: [], categories: [], folders: [], tags: [],
  articles: [], versions: [], comments: [],
  notifications: [], attachments: [],
  _seq: {}
};

let D = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, 'utf8')) : { ...DEFAULTS };
// ensure all tables present after schema changes
Object.keys(DEFAULTS).forEach(k => { if (!D[k]) D[k] = Array.isArray(DEFAULTS[k]) ? [] : {}; });

const save = () => fs.writeFileSync(FILE, JSON.stringify(D, null, 2));
const id   = (t) => { D._seq[t] = (D._seq[t] || 0) + 1; return D._seq[t]; };
const now  = () => new Date().toISOString();
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// ─── Users ────────────────────────────────────────────────────────────────
const Users = {
  create({ name, email, password, role = 'viewer' }) {
    if (D.users.find(u => u.email === email)) throw new Error('Email already registered');
    const u = { id: id('users'), name, email, password: bcrypt.hashSync(password, 10), role, status: 'active', bio: '', avatar_color: randomColor(), created_at: now(), last_login: null };
    D.users.push(u); save(); return u;
  },
  findByEmail: (e) => D.users.find(u => u.email === e),
  findById:    (i) => D.users.find(u => u.id === Number(i)),
  all:         ()  => [...D.users].sort((a,b) => a.created_at < b.created_at ? 1 : -1),
  update(id, fields) {
    const u = D.users.find(u => u.id === Number(id));
    if (!u) return null;
    if (fields.password) fields.password = bcrypt.hashSync(fields.password, 10);
    Object.assign(u, fields); save(); return u;
  },
  delete(id) { D.users = D.users.filter(u => u.id !== Number(id)); save(); },
  touch(id)  { const u = D.users.find(u=>u.id===Number(id)); if(u){u.last_login=now(); save();} }
};

// ─── Categories ───────────────────────────────────────────────────────────
const Categories = {
  create({ name, description = '', parent_id = null }) {
    const c = { id: id('categories'), name, description, parent_id: parent_id ? Number(parent_id) : null, created_at: now() };
    D.categories.push(c); save(); return c;
  },
  all: () => [...D.categories].sort((a,b) => a.name.localeCompare(b.name)),
  find: (i) => D.categories.find(c => c.id === Number(i)),
  update(id, fields) { const c = D.categories.find(c=>c.id===Number(id)); if(c){Object.assign(c,fields); save();} return c; },
  delete(id) { D.categories = D.categories.filter(c=>c.id!==Number(id)); save(); },
  countArticles: (cid) => D.articles.filter(a => a.category_id === Number(cid)).length
};

// ─── Tags ─────────────────────────────────────────────────────────────────
const Tags = {
  ensure(name) {
    let t = D.tags.find(t => t.name.toLowerCase() === name.toLowerCase().trim());
    if (!t) { t = { id: id('tags'), name: name.trim(), created_at: now() }; D.tags.push(t); save(); }
    return t;
  },
  all: () => [...D.tags].sort((a,b) => a.name.localeCompare(b.name)),
  popular() {
    return D.tags.map(t => ({
      ...t,
      count: D.articles.filter(a => a.tags && a.tags.includes(t.name)).length
    })).sort((a,b) => b.count - a.count).slice(0, 20);
  }
};

// ─── Folders ──────────────────────────────────────────────────────────────
const Folders = {
  create({ name, parent_id = null, owner_id }) {
    const f = { id: id('folders'), name, parent_id: parent_id ? Number(parent_id) : null, owner_id: Number(owner_id), created_at: now() };
    D.folders.push(f); save(); return f;
  },
  all: () => [...D.folders],
  find: (i) => D.folders.find(f => f.id === Number(i)),
  delete(id) { D.folders = D.folders.filter(f => f.id !== Number(id)); save(); }
};

// ─── Articles ─────────────────────────────────────────────────────────────
const Articles = {
  create({ title, content, category_id, folder_id, tags = [], author_id, status = 'published' }) {
    const a = {
      id: id('articles'), title, content,
      category_id: category_id ? Number(category_id) : null,
      folder_id:   folder_id   ? Number(folder_id)   : null,
      tags: normalizeTags(tags),
      author_id: Number(author_id),
      status, // draft | published | archived | pending_review
      views: 0, version: 1,
      created_at: now(), updated_at: now()
    };
    D.articles.push(a);
    // save initial version
    Versions._save({ article_id: a.id, content, title, version: 1, author_id: Number(author_id), note: 'Initial version' });
    ensureTags(a.tags);
    save(); return a;
  },
  find: (i) => D.articles.find(a => a.id === Number(i)),
  all(filters = {}) {
    let list = [...D.articles];
    if (filters.status)      list = list.filter(a => a.status === filters.status);
    if (filters.author_id)   list = list.filter(a => a.author_id === Number(filters.author_id));
    if (filters.category_id) list = list.filter(a => a.category_id === Number(filters.category_id));
    if (filters.folder_id)   list = list.filter(a => a.folder_id === Number(filters.folder_id));
    if (filters.tag)         list = list.filter(a => a.tags && a.tags.includes(filters.tag));
    if (filters.q) {
      const q = filters.q.toLowerCase();
      list = list.filter(a =>
        a.title.toLowerCase().includes(q) ||
        a.content.toLowerCase().includes(q) ||
        (a.tags && a.tags.some(t => t.toLowerCase().includes(q)))
      );
    }
    // sorting
    const sort = filters.sort || 'updated';
    if (sort === 'updated') list.sort((a,b) => a.updated_at < b.updated_at ? 1 : -1);
    if (sort === 'created') list.sort((a,b) => a.created_at < b.created_at ? 1 : -1);
    if (sort === 'views')   list.sort((a,b) => b.views - a.views);
    if (sort === 'title')   list.sort((a,b) => a.title.localeCompare(b.title));
    return list;
  },
  update(id, { title, content, category_id, folder_id, tags, status, author_id, note = '' }) {
    const a = D.articles.find(a => a.id === Number(id));
    if (!a) return null;
    a.version += 1;
    // save old version snapshot before overwriting
    Versions._save({ article_id: a.id, content, title, version: a.version, author_id: Number(author_id), note });
    Object.assign(a, {
      title, content,
      category_id: category_id ? Number(category_id) : null,
      folder_id:   folder_id   ? Number(folder_id)   : null,
      tags: normalizeTags(tags || []),
      status,
      updated_at: now()
    });
    ensureTags(a.tags);
    save(); return a;
  },
  touch(id) { const a = D.articles.find(a=>a.id===Number(id)); if(a){a.views++; save();} },
  delete(id) {
    D.articles     = D.articles.filter(a=>a.id!==Number(id));
    D.versions     = D.versions.filter(v=>v.article_id!==Number(id));
    D.comments     = D.comments.filter(c=>c.article_id!==Number(id));
    D.attachments  = D.attachments.filter(x=>x.article_id!==Number(id));
    save();
  },
  // helpers
  enrich(a) {
    if (!a) return null;
    return {
      ...a,
      author:      Users.findById(a.author_id),
      category:    a.category_id ? Categories.find(a.category_id) : null,
      folder:      a.folder_id   ? Folders.find(a.folder_id)   : null,
      commentCount: D.comments.filter(c=>c.article_id===a.id).length,
      attachments: D.attachments.filter(x=>x.article_id===a.id)
    };
  }
};

// ─── Versions ─────────────────────────────────────────────────────────────
const Versions = {
  _save({ article_id, content, title, version, author_id, note }) {
    D.versions.push({ id: id('versions'), article_id, title, content, version, author_id, note, created_at: now() });
  },
  forArticle: (aid) => [...D.versions].filter(v=>v.article_id===Number(aid)).sort((a,b)=>b.version-a.version),
  find: (i) => D.versions.find(v=>v.id===Number(i)),
  restore(article_id, version_id) {
    const v = D.versions.find(v=>v.id===Number(version_id));
    const a = D.articles.find(a=>a.id===Number(article_id));
    if (!v || !a) return null;
    a.version += 1;
    Versions._save({ article_id: a.id, content: a.content, title: a.title, version: a.version, author_id: a.author_id, note: `Restored from v${v.version}` });
    a.title = v.title; a.content = v.content; a.updated_at = now();
    save(); return a;
  }
};

// ─── Comments ─────────────────────────────────────────────────────────────
const Comments = {
  create({ article_id, user_id, content, parent_id = null }) {
    const c = { id: id('comments'), article_id: Number(article_id), user_id: Number(user_id), content, parent_id: parent_id ? Number(parent_id) : null, created_at: now() };
    D.comments.push(c); save();
    // notify article author
    const a = D.articles.find(a=>a.id===Number(article_id));
    if (a && a.author_id !== Number(user_id)) {
      Notifications.create({ user_id: a.author_id, type: 'comment', ref_id: a.id, message: `New comment on "${a.title}"` });
    }
    return c;
  },
  forArticle: (aid) => D.comments.filter(c=>c.article_id===Number(aid)).sort((a,b)=>a.created_at>b.created_at?1:-1).map(c=>({...c, author: Users.findById(c.user_id)})),
  delete(id) { D.comments = D.comments.filter(c=>c.id!==Number(id)); save(); },
  find: (i) => D.comments.find(c=>c.id===Number(i))
};

// ─── Attachments ──────────────────────────────────────────────────────────
const Attachments = {
  create({ article_id, filename, originalname, mimetype, size, uploader_id }) {
    const a = { id: id('attachments'), article_id: Number(article_id), filename, originalname, mimetype, size, uploader_id: Number(uploader_id), created_at: now() };
    D.attachments.push(a); save(); return a;
  },
  forArticle: (aid) => D.attachments.filter(x=>x.article_id===Number(aid)),
  find: (i) => D.attachments.find(x=>x.id===Number(i)),
  delete(id) { D.attachments = D.attachments.filter(x=>x.id!==Number(id)); save(); }
};

// ─── Notifications ────────────────────────────────────────────────────────
const Notifications = {
  create({ user_id, type, ref_id, message }) {
    D.notifications.push({ id: id('notifications'), user_id: Number(user_id), type, ref_id, message, read: false, created_at: now() });
    save();
  },
  forUser: (uid) => [...D.notifications].filter(n=>n.user_id===Number(uid)).sort((a,b)=>a.created_at<b.created_at?1:-1),
  markRead(uid) { D.notifications.filter(n=>n.user_id===Number(uid)).forEach(n=>n.read=true); save(); },
  unreadCount: (uid) => D.notifications.filter(n=>n.user_id===Number(uid)&&!n.read).length
};

// ─── Stats ────────────────────────────────────────────────────────────────
const Stats = {
  dashboard() {
    const pub = D.articles.filter(a=>a.status==='published');
    return {
      total_articles:   D.articles.length,
      published:        pub.length,
      drafts:           D.articles.filter(a=>a.status==='draft').length,
      pending_review:   D.articles.filter(a=>a.status==='pending_review').length,
      total_users:      D.users.length,
      total_categories: D.categories.length,
      total_comments:   D.comments.length,
      total_views:      D.articles.reduce((s,a)=>s+a.views,0),
      recent:           D.articles.sort((a,b)=>a.updated_at<b.updated_at?1:-1).slice(0,5).map(a=>Articles.enrich(a)),
      most_viewed:      [...D.articles].sort((a,b)=>b.views-a.views).slice(0,5).map(a=>Articles.enrich(a)),
      popular_tags:     Tags.popular().slice(0,10),
      by_category:      D.categories.map(c=>({ ...c, count: D.articles.filter(a=>a.category_id===c.id).length })).sort((a,b)=>b.count-a.count)
    };
  },
  userActivity() {
    return D.users.map(u => ({
      ...u,
      article_count: D.articles.filter(a=>a.author_id===u.id).length,
      comment_count: D.comments.filter(c=>c.user_id===u.id).length
    }));
  }
};

// ─── Helpers ──────────────────────────────────────────────────────────────
function normalizeTags(tags) {
  if (!tags) return [];
  if (typeof tags === 'string') return tags.split(',').map(t=>t.trim()).filter(Boolean);
  if (Array.isArray(tags)) return tags.map(t=>t.trim()).filter(Boolean);
  return [];
}
function ensureTags(tagNames) { tagNames.forEach(n => Tags.ensure(n)); }
function randomColor() {
  const colors = ['#4F46E5','#0891B2','#059669','#D97706','#DC2626','#7C3AED','#0D9488','#B45309'];
  return colors[Math.floor(Math.random() * colors.length)];
}

// ─── Seed ─────────────────────────────────────────────────────────────────
if (!D.users.find(u=>u.email==='admin@kms.com')) {
  Users.create({ name: 'Admin User', email: 'admin@kms.com', password: 'Admin@123', role: 'admin' });
  Users.create({ name: 'Jane Editor', email: 'editor@kms.com', password: 'Editor@123', role: 'editor' });
  Users.create({ name: 'Bob Viewer', email: 'viewer@kms.com', password: 'Viewer@123', role: 'viewer' });
  console.log('Seeded default accounts');
}
if (D.categories.length === 0) {
  const cats = [
    ['Engineering', 'Technical docs, architecture, APIs', null],
    ['HR & Policies', 'Company policies, benefits, onboarding', null],
    ['Product', 'Product specs, roadmaps, releases', null],
    ['General', 'General company knowledge', null],
  ];
  cats.forEach(([name, description]) => Categories.create({ name, description }));
  // sub-categories
  const engId = D.categories.find(c=>c.name==='Engineering')?.id;
  if (engId) {
    Categories.create({ name: 'Backend', description: 'Server-side docs', parent_id: engId });
    Categories.create({ name: 'Frontend', description: 'UI/UX docs', parent_id: engId });
    Categories.create({ name: 'DevOps', description: 'Infrastructure & CI/CD', parent_id: engId });
  }
}
if (D.articles.length === 0) {
  const admin = D.users.find(u=>u.role==='admin');
  const editor= D.users.find(u=>u.role==='editor');
  const engCat = D.categories.find(c=>c.name==='Engineering')?.id;
  const hrCat  = D.categories.find(c=>c.name==='HR & Policies')?.id;
  Articles.create({ title: 'Welcome to the Knowledge Base', content: '<h2>Getting Started</h2><p>Welcome to our internal Knowledge Management System. This platform helps your team create, share, and find knowledge efficiently.</p><p>Use the navigation to browse categories, search for articles, or create new knowledge entries.</p><ul><li>Editors can create and manage articles</li><li>Admins manage users and settings</li><li>All team members can comment and share</li></ul>', category_id: D.categories.find(c=>c.name==='General')?.id, tags: ['onboarding','getting-started'], author_id: admin.id, status: 'published' });
  Articles.create({ title: 'API Documentation Guidelines', content: '<h2>Writing Good API Docs</h2><p>Every API endpoint must be documented with the following structure:</p><ol><li><strong>Endpoint URL</strong> and HTTP method</li><li><strong>Description</strong> of what it does</li><li><strong>Request parameters</strong> with types and validation</li><li><strong>Response format</strong> with example</li><li><strong>Error codes</strong> and their meanings</li></ol><p>Use OpenAPI/Swagger specification where possible.</p>', category_id: engCat, tags: ['api','documentation','engineering'], author_id: editor.id, status: 'published' });
  Articles.create({ title: 'Employee Onboarding Checklist', content: '<h2>First Week</h2><p>Complete the following during your first week:</p><ul><li>Set up your workstation and accounts</li><li>Meet your team and manager</li><li>Review company handbook</li><li>Complete mandatory compliance training</li></ul><h2>First Month</h2><p>Goals for your first 30 days include understanding team workflows and shipping your first contribution.</p>', category_id: hrCat, tags: ['hr','onboarding','employees'], author_id: admin.id, status: 'published' });
  Articles.create({ title: 'Code Review Best Practices', content: '<h2>Why Code Reviews Matter</h2><p>Code reviews improve quality, spread knowledge, and catch bugs early. Our review process requires at least one approved reviewer before merging.</p><h2>Checklist</h2><ul><li>Does the code do what the ticket describes?</li><li>Are there unit tests for new functionality?</li><li>Is the code readable and well-commented?</li><li>Are there any security concerns?</li></ul>', category_id: engCat, tags: ['engineering','best-practices','git'], author_id: editor.id, status: 'published' });
  Articles.create({ title: 'Draft: Security Policy 2025', content: '<p>This document is a work in progress. Security team is reviewing access control requirements...</p>', category_id: hrCat, tags: ['security','policy'], author_id: admin.id, status: 'draft' });
  D.articles[0].views = 142; D.articles[1].views = 87; D.articles[2].views = 63; D.articles[3].views = 55;
  save();
}

module.exports = { Users, Categories, Tags, Folders, Articles, Versions, Comments, Attachments, Notifications, Stats, save, D };
