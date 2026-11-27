const express = require('express');
const { z } = require('zod');
const db = require('../db');
const { requireAuth } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const { HttpError } = require('../middleware/errors');

const router = express.Router();
router.use(requireAuth); // every task route needs a valid access token

const createSchema = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(2000).default(''),
  done: z.boolean().default(false),
});

const updateSchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    description: z.string().trim().max(2000),
    done: z.boolean(),
  })
  .partial()
  .refine((body) => Object.keys(body).length > 0, 'Provide at least one field to update');

const listSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  done: z.enum(['true', 'false']).optional(),
});

const toTask = (row) => ({
  id: row.id,
  title: row.title,
  description: row.description,
  done: row.done === 1,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

// A user can only ever touch their own tasks; other people's tasks look like they don't exist.
function findOwnedTask(req) {
  const id = Number(req.params.id);
  const row = Number.isInteger(id)
    ? db.prepare('SELECT * FROM tasks WHERE id = ? AND user_id = ?').get(id, req.user.id)
    : undefined;
  if (!row) throw new HttpError(404, 'Task not found');
  return row;
}

router.get('/', validate(listSchema, 'query'), (req, res) => {
  const { page, limit, done } = req.valid.query;
  const where = ['user_id = ?'];
  const params = [req.user.id];
  if (done !== undefined) {
    where.push('done = ?');
    params.push(done === 'true' ? 1 : 0);
  }
  const clause = where.join(' AND ');
  const { total } = db.prepare(`SELECT COUNT(*) AS total FROM tasks WHERE ${clause}`).get(...params);
  const rows = db
    .prepare(`SELECT * FROM tasks WHERE ${clause} ORDER BY id DESC LIMIT ? OFFSET ?`)
    .all(...params, limit, (page - 1) * limit);

  res.json({
    data: rows.map(toTask),
    pagination: { page, limit, total, pages: Math.ceil(total / limit) },
  });
});

router.post('/', validate(createSchema), (req, res) => {
  const { title, description, done } = req.valid.body;
  const { lastInsertRowid } = db
    .prepare('INSERT INTO tasks (user_id, title, description, done) VALUES (?, ?, ?, ?)')
    .run(req.user.id, title, description, done ? 1 : 0);
  const row = db.prepare('SELECT * FROM tasks WHERE id = ?').get(lastInsertRowid);
  res.status(201).json({ task: toTask(row) });
});

router.get('/:id', (req, res) => {
  res.json({ task: toTask(findOwnedTask(req)) });
});

router.patch('/:id', validate(updateSchema), (req, res) => {
  const task = findOwnedTask(req);
  const changes = req.valid.body;
  // Column names come from the validated schema keys only, never from raw user input.
  const sets = Object.keys(changes).map((key) => `${key} = ?`);
  const values = Object.values(changes).map((value) => (typeof value === 'boolean' ? Number(value) : value));
  db.prepare(`UPDATE tasks SET ${sets.join(', ')}, updated_at = datetime('now') WHERE id = ?`).run(...values, task.id);
  res.json({ task: toTask(db.prepare('SELECT * FROM tasks WHERE id = ?').get(task.id)) });
});

router.delete('/:id', (req, res) => {
  const task = findOwnedTask(req);
  db.prepare('DELETE FROM tasks WHERE id = ?').run(task.id);
  res.status(204).end();
});

module.exports = router;
