# KMS Pro — Knowledge Management System

A full-featured, user-friendly Knowledge Management System built with **Node.js**, **Express**, and **EJS**.

---

## Features

### 1. User Management
- Register / Login / Logout (session-based, bcrypt passwords)
- **Three roles**: Admin · Editor · Viewer
- Profile management (name, bio, password change)
- Admin: create, edit, disable, delete users

### 2. Knowledge Creation
- Rich-text WYSIWYG editor (bold, italic, headings, lists, tables, code, links)
- Draft / Published / Pending Review / Archived statuses
- File attachments (PDF, Word, Excel, images, ZIP — up to 10 MB)

### 3. Knowledge Organization
- Categories with sub-categories (parent→child)
- Tags/keywords (comma-separated, clickable)
- Author, date, and version metadata on every article

### 4. Search & Retrieval
- Full-text search across title, content, and tags
- Filter by category, tag, status
- Sort by: Recently Updated · Newest · Most Viewed · A→Z

### 5. Version Control
- Every save creates a numbered revision snapshot
- Full revision history panel on every article
- One-click restore to any previous version

### 6. Collaboration
- Threaded comments on articles
- Review & approval workflow (Editor submits → Admin approves)
- In-app notifications (new comments, approval events)

### 7. Dashboard & Reporting
- Live stats strip (published/drafts/views/users)
- Most viewed articles widget
- Popular tags cloud
- Admin reports page: user activity, articles by category, bar charts

---

## Quick Start

```bash
npm install
npm start
# Visit http://localhost:3000
```

## Demo Accounts

| Role   | Email               | Password    |
|--------|---------------------|-------------|
| Admin  | admin@kms.com       | Admin@123   |
| Editor | editor@kms.com      | Editor@123  |
| Viewer | viewer@kms.com      | Viewer@123  |

---

## Project Structure

```
kms-pro/
├── app.js                   # Express entry point
├── .env                     # PORT + SESSION_SECRET
├── db/
│   ├── database.js          # Pure-JS JSON data layer (all models)
│   └── kms.json             # Auto-generated data file (gitignored)
├── middleware/
│   └── auth.js              # isAuthenticated, requireRole, locals
├── routes/
│   ├── auth.js              # /auth/login, /auth/register, /auth/logout
│   ├── dashboard.js         # /dashboard (search + filter)
│   ├── articles.js          # /articles CRUD, comments, versions, attachments
│   ├── admin.js             # /admin users, categories, reports
│   ├── profile.js           # /profile
│   └── notifications.js     # /notifications
├── views/
│   ├── partials/            # header.ejs, footer.ejs
│   ├── auth/                # login.ejs, register.ejs
│   ├── articles/            # form.ejs, view.ejs
│   ├── admin/               # dashboard.ejs, users.ejs, categories.ejs, reports.ejs
│   ├── dashboard.ejs
│   ├── profile.ejs
│   ├── notifications.ejs
│   └── 404.ejs
└── public/
    ├── css/style.css        # Full design system
    ├── js/app.js            # Client-side helpers
    └── uploads/             # File attachment storage
```

## Role Permissions

| Action                     | Viewer | Editor | Admin |
|----------------------------|--------|--------|-------|
| Read published articles    | ✅     | ✅     | ✅    |
| Read drafts (own)          | —      | ✅     | ✅    |
| Create articles            | —      | ✅     | ✅    |
| Edit own articles          | —      | ✅     | ✅    |
| Edit any article           | —      | —      | ✅    |
| Delete any article         | —      | —      | ✅    |
| Approve pending articles   | —      | —      | ✅    |
| Comment                    | ✅     | ✅     | ✅    |
| Manage users               | —      | —      | ✅    |
| Manage categories          | —      | —      | ✅    |
| View reports               | —      | —      | ✅    |

## Production Notes

- Change `SESSION_SECRET` in `.env` before deploying
- Data persists to `db/kms.json` — back this up or migrate to PostgreSQL/MySQL for production
- Uploaded files live in `public/uploads/` — serve via CDN or object storage in production
