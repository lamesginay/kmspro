'use strict';
const router = require('express').Router();
const { Articles, Categories, Tags, Stats } = require('../db/database');
const { isAuthenticated } = require('../middleware/auth');

router.get('/', isAuthenticated, (req, res) => {
  const { q, category_id, tag, sort, status } = req.query;
  const u = req.session.user;

  // build filters
  const filters = { sort: sort || 'updated' };
  if (q)           filters.q = q;
  if (category_id) filters.category_id = category_id;
  if (tag)         filters.tag = tag;

  // viewers only see published; editors/admins see all statuses
  if (u.role === 'viewer') {
    filters.status = 'published';
  } else if (status) {
    filters.status = status;
  }

  const articles   = Articles.all(filters).map(a => Articles.enrich(a));
  const categories = Categories.all();
  const popularTags= Tags.popular();
  const stats      = Stats.dashboard();

  res.render('dashboard', { articles, categories, popularTags, stats, q: q||'', filters, currentStatus: status||'' });
});

module.exports = router;
