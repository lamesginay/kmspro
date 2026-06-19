'use strict';
const router = require('express').Router();
const bcrypt = require('bcryptjs');
const { Users, Articles } = require('../db/database');
const { isAuthenticated } = require('../middleware/auth');

router.get('/', isAuthenticated, (req, res) => {
  const u = Users.findById(req.session.user.id);
  const myArticles = Articles.all({ author_id: u.id }).map(a => Articles.enrich(a));
  res.render('profile', { profileUser: u, myArticles });
});

router.post('/', isAuthenticated, (req, res) => {
  const { name, bio, current_password, new_password, confirm_password } = req.body;
  const u = Users.findById(req.session.user.id);

  const fields = { name: name?.trim() || u.name, bio: bio?.trim() || '' };

  if (new_password) {
    if (!bcrypt.compareSync(current_password, u.password)) {
      req.flash('error', 'Current password is incorrect.'); return res.redirect('/profile');
    }
    if (new_password !== confirm_password) {
      req.flash('error', 'New passwords do not match.'); return res.redirect('/profile');
    }
    fields.password = new_password;
  }

  const updated = Users.update(u.id, fields);
  req.session.user.name = updated.name;
  req.flash('success', 'Profile updated.');
  res.redirect('/profile');
});

module.exports = router;
