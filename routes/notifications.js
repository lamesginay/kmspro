'use strict';
const router = require('express').Router();
const { Notifications, Articles } = require('../db/database');
const { isAuthenticated } = require('../middleware/auth');

router.get('/', isAuthenticated, (req, res) => {
  const notifs = Notifications.forUser(req.session.user.id);
  Notifications.markRead(req.session.user.id);
  res.render('notifications', { notifs });
});

module.exports = router;
