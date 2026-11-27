const express = require('express');
const db = require('../db');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();
router.use(requireAuth, requireRole('admin'));

router.get('/users', (req, res) => {
  const users = db
    .prepare(`
      SELECT u.id, u.email, u.name, u.role, u.created_at AS createdAt, COUNT(t.id) AS taskCount
      FROM users u LEFT JOIN tasks t ON t.user_id = u.id
      GROUP BY u.id ORDER BY u.id`)
    .all();
  res.json({ data: users });
});

module.exports = router;
