'use strict';
const router = require('express').Router();
const bcrypt = require('bcryptjs');
const { Users } = require('../db/database');
const { isGuest, isAuthenticated } = require('../middleware/auth');

router.get('/login',    isGuest, (req, res) => res.render('auth/login'));
router.get('/register', isGuest, (req, res) => res.render('auth/register'));

router.post('/login', isGuest, (req, res) => {
  const { email, password } = req.body;
  const u = Users.findByEmail((email||'').trim().toLowerCase());
  if (!u || !bcrypt.compareSync(password, u.password)) {
    req.flash('error', 'Incorrect email or password.');
    return res.redirect('/auth/login');
  }
  if (u.status !== 'active') {
    req.flash('error', 'Your account is disabled. Contact an administrator.');
    return res.redirect('/auth/login');
  }
  Users.touch(u.id);
  req.session.user = { id: u.id, name: u.name, email: u.email, role: u.role, avatar_color: u.avatar_color };
  req.flash('success', `Welcome back, ${u.name}!`);
  res.redirect('/dashboard');
});

router.post('/register', isGuest, (req, res) => {
  const { name, email, password, confirm } = req.body;
  if (!name || !email || !password) { req.flash('error', 'All fields required.'); return res.redirect('/auth/register'); }
  if (password !== confirm)         { req.flash('error', 'Passwords do not match.'); return res.redirect('/auth/register'); }
  if (password.length < 6)          { req.flash('error', 'Password must be at least 6 characters.'); return res.redirect('/auth/register'); }
  try {
    Users.create({ name: name.trim(), email: email.trim().toLowerCase(), password, role: 'viewer' });
    req.flash('success', 'Account created! Please log in.');
    res.redirect('/auth/login');
  } catch(e) { req.flash('error', e.message); res.redirect('/auth/register'); }
});

router.post('/logout', isAuthenticated, (req, res) => {
  req.session.destroy(() => res.redirect('/auth/login'));
});

module.exports = router;
