'use strict';
const { Notifications } = require('../db/database');

const ROLE_WEIGHT = { viewer: 1, editor: 2, admin: 3 };

function isAuthenticated(req, res, next) {
  if (req.session?.user) return next();
  req.flash('error', 'Please log in to continue.');
  return res.redirect('/auth/login');
}

function requireRole(minRole) {
  return (req, res, next) => {
    const u = req.session?.user;
    if (!u || ROLE_WEIGHT[u.role] < ROLE_WEIGHT[minRole]) {
      req.flash('error', 'You do not have permission to do that.');
      return res.redirect('/dashboard');
    }
    next();
  };
}

function isGuest(req, res, next) {
  if (req.session?.user) return res.redirect('/dashboard');
  next();
}

function locals(req, res, next) {
  res.locals.user    = req.session?.user || null;
  res.locals.success = req.flash('success');
  res.locals.error   = req.flash('error');
  res.locals.info    = req.flash('info');
  res.locals.unread  = req.session?.user ? Notifications.unreadCount(req.session.user.id) : 0;
  res.locals.ROLE_WEIGHT = ROLE_WEIGHT;
  next();
}

module.exports = { isAuthenticated, requireRole, isGuest, locals };
