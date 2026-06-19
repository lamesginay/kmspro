'use strict';
const router = require('express').Router();
const bcrypt = require('bcryptjs');
const { Users, Categories, Folders, Articles, Stats } = require('../db/database');
const { isAuthenticated, requireRole } = require('../middleware/auth');

router.use(isAuthenticated, requireRole('admin'));

// ─── Admin dashboard ──────────────────────────────────────────────────────
router.get('/', (req, res) => {
  const stats    = Stats.dashboard();
  const activity = Stats.userActivity();
  const pending  = Articles.all({ status: 'pending_review' }).map(a => Articles.enrich(a));
  res.render('admin/dashboard', { stats, activity, pending });
});

// ─── Users ────────────────────────────────────────────────────────────────
router.get('/users', (req, res) => {
  const users = Users.all();
  res.render('admin/users', { users });
});

// Create user
router.post('/users', (req, res) => {
  const { name, email, password, role } = req.body;
  if (!name || !email || !password) {
    req.flash('error', 'Name, email and password are required.');
    return res.redirect('/admin/users');
  }
  if (password.length < 6) {
    req.flash('error', 'Password must be at least 6 characters.');
    return res.redirect('/admin/users');
  }
  try {
    Users.create({ name: name.trim(), email: email.trim().toLowerCase(), password, role: role || 'viewer' });
    req.flash('success', `User "${name.trim()}" created successfully.`);
  } catch(e) {
    req.flash('error', e.message);
  }
  res.redirect('/admin/users');
});

// Update user  (form posts to /admin/users/:id)
router.post('/users/:id', (req, res) => {
  const { name, email, role, status, password } = req.body;
  const userId = Number(req.params.id);

  if (userId === req.session.user.id) {
    if (role !== 'admin') { req.flash('error', 'You cannot change your own role.'); return res.redirect('/admin/users'); }
    if (status !== 'active') { req.flash('error', 'You cannot disable your own account.'); return res.redirect('/admin/users'); }
  }

  const fields = {
    name:   (name  || '').trim(),
    email:  (email || '').trim().toLowerCase(),
    role:   role   || 'viewer',
    status: status || 'active'
  };
  if (password && password.trim().length > 0) {
    if (password.trim().length < 6) { req.flash('error', 'New password must be at least 6 characters.'); return res.redirect('/admin/users'); }
    fields.password = password.trim();
  }

  const updated = Users.update(userId, fields);
  if (!updated) { req.flash('error', 'User not found.'); }
  else { req.flash('success', `User "${updated.name}" updated.`); }
  res.redirect('/admin/users');
});

// Delete user
router.delete('/users/:id', (req, res) => {
  const userId = Number(req.params.id);
  if (userId === req.session.user.id) { req.flash('error', 'You cannot delete your own account.'); return res.redirect('/admin/users'); }
  const u = Users.findById(userId);
  if (!u) { req.flash('error', 'User not found.'); return res.redirect('/admin/users'); }
  Users.delete(userId);
  req.flash('success', `User "${u.name}" deleted.`);
  res.redirect('/admin/users');
});

// ─── Categories ───────────────────────────────────────────────────────────
router.get('/categories', (req, res) => {
  const cats = Categories.all().map(c => ({
    ...c,
    count: Categories.countArticles(c.id),
    parent: c.parent_id ? Categories.find(c.parent_id) : null
  }));
  res.render('admin/categories', { categories: cats, allCats: Categories.all() });
});

// Create category
router.post('/categories', (req, res) => {
  const { name, description, parent_id } = req.body;
  if (!name || !name.trim()) { req.flash('error', 'Category name is required.'); return res.redirect('/admin/categories'); }
  try {
    Categories.create({ name: name.trim(), description: (description || '').trim(), parent_id: parent_id || null });
    req.flash('success', `Category "${name.trim()}" created.`);
  } catch(e) { req.flash('error', e.message); }
  res.redirect('/admin/categories');
});

// Update category
router.post('/categories/:id', (req, res) => {
  const { name, description, parent_id } = req.body;
  if (!name || !name.trim()) { req.flash('error', 'Category name is required.'); return res.redirect('/admin/categories'); }
  const updated = Categories.update(req.params.id, {
    name: name.trim(),
    description: (description || '').trim(),
    parent_id: parent_id || null
  });
  if (!updated) { req.flash('error', 'Category not found.'); }
  else { req.flash('success', `Category "${name.trim()}" updated.`); }
  res.redirect('/admin/categories');
});

// Delete category
router.delete('/categories/:id', (req, res) => {
  const cat = Categories.find(req.params.id);
  if (!cat) { req.flash('error', 'Category not found.'); return res.redirect('/admin/categories'); }
  Categories.delete(req.params.id);
  req.flash('success', `Category "${cat.name}" deleted.`);
  res.redirect('/admin/categories');
});

// ─── Reports ─────────────────────────────────────────────────────────────
router.get('/reports', (req, res) => {
  const stats    = Stats.dashboard();
  const activity = Stats.userActivity();
  res.render('admin/reports', { stats, activity });
});

module.exports = router;
