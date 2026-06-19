'use strict';
require('dotenv').config();
const express       = require('express');
const session       = require('express-session');
const flash         = require('connect-flash');
const methodOverride= require('method-override');
const path          = require('path');

const { locals }    = require('./middleware/auth');

const app  = express();
const PORT = process.env.PORT || 3000;

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

app.use(express.urlencoded({ extended: true, limit: '10mb' }));
app.use(express.json({ limit: '10mb' }));
// Read _method from query string (?_method=DELETE) and from body (hidden input)
app.use(methodOverride('_method'));
app.use(methodOverride((req) => {
  if (req.body && typeof req.body === 'object' && '_method' in req.body) {
    const method = req.body._method;
    delete req.body._method;
    return method;
  }
}));
app.use(express.static(path.join(__dirname, 'public')));

app.use(session({
  secret: process.env.SESSION_SECRET || 'kms_pro_secret_2025',
  resave: false,
  saveUninitialized: false,
  cookie: { maxAge: 8 * 60 * 60 * 1000 }
}));
app.use(flash());
app.use(locals);

// routes
app.use('/auth',        require('./routes/auth'));
app.use('/dashboard',   require('./routes/dashboard'));
app.use('/articles',    require('./routes/articles'));
app.use('/admin',       require('./routes/admin'));
app.use('/profile',     require('./routes/profile'));
app.use('/notifications', require('./routes/notifications'));
app.get('/', (req, res) => res.redirect(req.session?.user ? '/dashboard' : '/auth/login'));

app.use((req, res) => res.status(404).render('404'));
app.use((err, req, res, next) => {
  console.error(err);
  req.flash('error', err.message);
  res.redirect('back');
});

app.listen(PORT, () => console.log(`KMS Pro → http://localhost:${PORT}`));
