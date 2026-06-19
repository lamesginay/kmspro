'use strict';
const router  = require('express').Router();
const multer  = require('multer');
const path    = require('path');
const fs      = require('fs');
const { Articles, Categories, Folders, Tags, Versions, Comments, Attachments, Notifications } = require('../db/database');
const { isAuthenticated, requireRole } = require('../middleware/auth');

const UPLOADS_DIR = path.join(__dirname, '../public/uploads/');

// Ensure uploads directory exists
if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const storage = multer.diskStorage({
  destination(req, file, cb) { cb(null, UPLOADS_DIR); },
  filename(req, file, cb) {
    const ext  = path.extname(file.originalname).toLowerCase();
    const base = path.basename(file.originalname, ext).replace(/[^a-z0-9]/gi, '_').substring(0, 40);
    cb(null, Date.now() + '_' + base + ext);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter(req, file, cb) {
    const allowed = /\.(pdf|doc|docx|xls|xlsx|ppt|pptx|txt|png|jpg|jpeg|gif|webp|zip|csv)$/i;
    if (allowed.test(path.extname(file.originalname))) { cb(null, true); }
    else { cb(new Error('File type not allowed')); }
  }
});

// ══════════════════════════════════════════════════════════════════════════
// IMPORTANT: Specific routes MUST come before /:id wildcard
// ══════════════════════════════════════════════════════════════════════════

// ─── Attachment download (must be before /:id) ────────────────────────────
router.get('/attachments/:aid/download', isAuthenticated, (req, res) => {
  const att = Attachments.find(req.params.aid);
  if (!att) {
    req.flash('error', 'Attachment not found.');
    return res.redirect(`/dashboard`);
  }

  const filePath = path.resolve(UPLOADS_DIR, att.filename);
  if (!fs.existsSync(filePath)) {
    req.flash('error', 'File not found on server.');
    return res.redirect(`/articles/${att.article_id}`);
  }

  // Open inline for images & PDFs; force download for everything else
  const inlineTypes = /^(image\/|application\/pdf)/;
  if (inlineTypes.test(att.mimetype)) {
    res.setHeader('Content-Type', att.mimetype);
    res.setHeader('Content-Disposition', `inline; filename="${att.originalname}"`);
    res.sendFile(filePath);
  } else {
    res.download(filePath, att.originalname, (err) => {
      if (err && !res.headersSent) {
        req.flash('error', 'Could not download file.');
        res.redirect(`/articles/${att.article_id}`);
      }
    });
  }
});

// ─── Attachment delete (must be before /:id) ──────────────────────────────
router.delete('/attachments/:aid', isAuthenticated, requireRole('editor'), (req, res) => {
  const att = Attachments.find(req.params.aid);
  if (!att) { req.flash('error', 'Attachment not found.'); return res.redirect('/dashboard'); }
  const filePath = path.join(UPLOADS_DIR, att.filename);
  if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  Attachments.delete(req.params.aid);
  req.flash('success', 'Attachment removed.');
  res.redirect(`/articles/${att.article_id}`);
});

// ─── Comment delete (must be before /:id) ─────────────────────────────────
router.delete('/comments/:cid', isAuthenticated, (req, res) => {
  const c = Comments.find(req.params.cid);
  if (!c) return res.redirect('back');
  if (req.session.user.role !== 'admin' && c.user_id !== req.session.user.id) {
    req.flash('error', 'Permission denied.'); return res.redirect('back');
  }
  Comments.delete(req.params.cid);
  res.redirect(`/articles/${c.article_id}#comments`);
});

// ─── New article form ─────────────────────────────────────────────────────
router.get('/new', isAuthenticated, requireRole('editor'), (req, res) => {
  res.render('articles/form', {
    article: null,
    categories: Categories.all(),
    folders: Folders.all(),
    allTags: Tags.all()
  });
});

// ─── Create article ────────────────────────────────────────────────────────
router.post('/', isAuthenticated, requireRole('editor'), (req, res) => {
  const { title, content, category_id, folder_id, tags, status } = req.body;
  if (!title?.trim() || !content?.trim()) {
    req.flash('error', 'Title and content are required.');
    return res.redirect('/articles/new');
  }
  const a = Articles.create({
    title: title.trim(), content: content.trim(),
    category_id, folder_id, tags: parseTags(tags),
    author_id: req.session.user.id, status: status || 'published'
  });
  req.flash('success', 'Article created.');
  res.redirect(`/articles/${a.id}`);
});

// ─── Edit form ────────────────────────────────────────────────────────────
router.get('/:id/edit', isAuthenticated, requireRole('editor'), (req, res) => {
  const article = Articles.find(req.params.id);
  if (!article) { req.flash('error', 'Article not found.'); return res.redirect('/dashboard'); }
  if (req.session.user.role === 'editor' && article.author_id !== req.session.user.id) {
    req.flash('error', 'You can only edit your own articles.'); return res.redirect('/dashboard');
  }
  res.render('articles/form', {
    article: Articles.enrich(article),
    categories: Categories.all(),
    folders: Folders.all(),
    allTags: Tags.all()
  });
});

// ─── View article ─────────────────────────────────────────────────────────
router.get('/:id', isAuthenticated, (req, res) => {
  const raw = Articles.find(req.params.id);
  if (!raw) { req.flash('error', 'Article not found.'); return res.redirect('/dashboard'); }
  if (req.session.user.role === 'viewer' && raw.status !== 'published') {
    req.flash('error', 'This article is not available.'); return res.redirect('/dashboard');
  }
  Articles.touch(raw.id);
  const article  = Articles.enrich(raw);
  const comments = Comments.forArticle(raw.id);
  const { Users } = require('../db/database');
  const versions = Versions.forArticle(raw.id).map(v => ({
    ...v,
    author_name: v.author_id ? (Users.findById(v.author_id)?.name || 'Unknown') : 'Unknown'
  }));
  const canEdit = req.session.user.role === 'admin' ||
    (req.session.user.role === 'editor' && raw.author_id === req.session.user.id);
  res.render('articles/view', { article, comments, versions, canEdit });
});

// ─── Update article ────────────────────────────────────────────────────────
router.put('/:id', isAuthenticated, requireRole('editor'), (req, res) => {
  const { title, content, category_id, folder_id, tags, status, note } = req.body;
  const raw = Articles.find(req.params.id);
  if (!raw) { req.flash('error', 'Not found.'); return res.redirect('/dashboard'); }
  if (req.session.user.role === 'editor' && raw.author_id !== req.session.user.id) {
    req.flash('error', 'Permission denied.'); return res.redirect('/dashboard');
  }
  Articles.update(req.params.id, {
    title: title.trim(), content: content.trim(),
    category_id, folder_id, tags: parseTags(tags),
    status: status || 'published',
    author_id: req.session.user.id, note: note || ''
  });
  if (status === 'pending_review') {
    const { Users } = require('../db/database');
    Users.all().filter(u => u.role === 'admin').forEach(admin => {
      Notifications.create({ user_id: admin.id, type: 'review', ref_id: Number(req.params.id), message: `Article "${title}" submitted for review` });
    });
  }
  req.flash('success', 'Article updated.');
  res.redirect(`/articles/${req.params.id}`);
});

// ─── Delete article ────────────────────────────────────────────────────────
router.delete('/:id', isAuthenticated, requireRole('editor'), (req, res) => {
  const raw = Articles.find(req.params.id);
  if (!raw) { req.flash('error', 'Not found.'); return res.redirect('/dashboard'); }
  if (req.session.user.role === 'editor' && raw.author_id !== req.session.user.id) {
    req.flash('error', 'Permission denied.'); return res.redirect('/dashboard');
  }
  Articles.delete(req.params.id);
  req.flash('success', 'Article deleted.');
  res.redirect('/dashboard');
});

// ─── Version restore ──────────────────────────────────────────────────────
router.post('/:id/restore/:vid', isAuthenticated, requireRole('editor'), (req, res) => {
  Versions.restore(req.params.id, req.params.vid);
  req.flash('success', 'Article restored to previous version.');
  res.redirect(`/articles/${req.params.id}`);
});

// ─── Add comment ──────────────────────────────────────────────────────────
router.post('/:id/comments', isAuthenticated, (req, res) => {
  const { content } = req.body;
  if (!content?.trim()) { req.flash('error', 'Comment cannot be empty.'); return res.redirect(`/articles/${req.params.id}`); }
  Comments.create({ article_id: req.params.id, user_id: req.session.user.id, content: content.trim() });
  res.redirect(`/articles/${req.params.id}#comments`);
});

// ─── Upload attachment ────────────────────────────────────────────────────
router.post('/:id/attach', isAuthenticated, requireRole('editor'), upload.single('file'), (req, res) => {
  if (!req.file) { req.flash('error', 'No file uploaded or file type not allowed.'); return res.redirect(`/articles/${req.params.id}`); }
  Attachments.create({
    article_id: req.params.id,
    filename: req.file.filename,
    originalname: req.file.originalname,
    mimetype: req.file.mimetype,
    size: req.file.size,
    uploader_id: req.session.user.id
  });
  req.flash('success', `"${req.file.originalname}" attached successfully.`);
  res.redirect(`/articles/${req.params.id}`);
});

// ─── Approve article (admin) ──────────────────────────────────────────────
router.post('/:id/approve', isAuthenticated, requireRole('admin'), (req, res) => {
  const raw = Articles.find(req.params.id);
  if (!raw) return res.redirect('/dashboard');
  Articles.update(req.params.id, { ...raw, tags: raw.tags, status: 'published', author_id: req.session.user.id, note: 'Approved by admin' });
  Notifications.create({ user_id: raw.author_id, type: 'approved', ref_id: raw.id, message: `Your article "${raw.title}" was approved and published` });
  req.flash('success', 'Article approved and published.');
  res.redirect(`/articles/${req.params.id}`);
});

function parseTags(t) {
  if (!t) return [];
  return String(t).split(',').map(s => s.trim()).filter(Boolean);
}

module.exports = router;
