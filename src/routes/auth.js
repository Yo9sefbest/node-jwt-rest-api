const crypto = require('node:crypto');
const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const rateLimit = require('express-rate-limit');
const { z } = require('zod');
const db = require('../db');
const config = require('../config');
const { validate } = require('../middleware/validate');
const { requireAuth } = require('../middleware/auth');
const { HttpError } = require('../middleware/errors');

const router = express.Router();

// Brute-force protection for the credential endpoints (disabled in tests).
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skip: () => config.env === 'test',
  message: { error: 'Too many attempts, please try again later' },
});

const email = z.email().transform((value) => value.toLowerCase());
const registerSchema = z.object({
  email,
  name: z.string().trim().min(1).max(80),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .refine((value) => Buffer.byteLength(value, 'utf8') <= 72, 'Password must be at most 72 bytes'),
});
const loginSchema = z.object({ email, password: z.string().min(1) });
const refreshSchema = z.object({ refreshToken: z.string().min(1) });

const sha256 = (value) => crypto.createHash('sha256').update(value).digest('hex');
// Compared against when the email is unknown, so response time doesn't reveal which emails exist.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', config.bcryptRounds);

const publicUser = (u) => ({ id: u.id, email: u.email, name: u.name, role: u.role, createdAt: u.created_at });

function issueTokens(user) {
  const accessToken = jwt.sign({ role: user.role }, config.jwtAccessSecret, {
    subject: String(user.id),
    expiresIn: config.accessTtl,
    algorithm: 'HS256',
  });
  const refreshToken = jwt.sign({ jti: crypto.randomUUID() }, config.jwtRefreshSecret, {
    subject: String(user.id),
    expiresIn: config.refreshTtl,
    algorithm: 'HS256',
  });
  const { exp } = jwt.decode(refreshToken);
  db.prepare('INSERT INTO refresh_tokens (token_hash, user_id, expires_at) VALUES (?, ?, ?)')
    .run(sha256(refreshToken), user.id, new Date(exp * 1000).toISOString());
  return { accessToken, refreshToken };
}

router.post('/register', authLimiter, validate(registerSchema), async (req, res) => {
  const { email: address, name, password } = req.valid.body;
  if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(address)) {
    throw new HttpError(409, 'An account with this email already exists');
  }
  const role = address === config.adminEmail ? 'admin' : 'user';
  const passwordHash = await bcrypt.hash(password, config.bcryptRounds);
  const { lastInsertRowid } = db
    .prepare('INSERT INTO users (email, name, password_hash, role) VALUES (?, ?, ?, ?)')
    .run(address, name, passwordHash, role);
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(lastInsertRowid);
  res.status(201).json({ user: publicUser(user), ...issueTokens(user) });
});

router.post('/login', authLimiter, validate(loginSchema), async (req, res) => {
  const { email: address, password } = req.valid.body;
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(address);
  const passwordOk = await bcrypt.compare(password, user?.password_hash ?? DUMMY_HASH);
  if (!user || !passwordOk) throw new HttpError(401, 'Invalid email or password');

  db.prepare('DELETE FROM refresh_tokens WHERE expires_at < ?').run(new Date().toISOString()); // housekeeping
  res.json({ user: publicUser(user), ...issueTokens(user) });
});

// Refresh tokens are single-use: each call revokes the old one and returns a new pair.
router.post('/refresh', authLimiter, validate(refreshSchema), (req, res) => {
  const { refreshToken } = req.valid.body;
  let payload;
  try {
    payload = jwt.verify(refreshToken, config.jwtRefreshSecret, { algorithms: ['HS256'] });
  } catch {
    throw new HttpError(401, 'Invalid or expired refresh token');
  }
  const revoked = db.prepare('DELETE FROM refresh_tokens WHERE token_hash = ?').run(sha256(refreshToken));
  if (revoked.changes === 0) throw new HttpError(401, 'Refresh token was already used or revoked');

  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(Number(payload.sub));
  if (!user) throw new HttpError(401, 'User no longer exists');
  res.json(issueTokens(user));
});

router.post('/logout', validate(refreshSchema), (req, res) => {
  db.prepare('DELETE FROM refresh_tokens WHERE token_hash = ?').run(sha256(req.valid.body.refreshToken));
  res.status(204).end();
});

router.get('/me', requireAuth, (req, res) => {
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  if (!user) throw new HttpError(404, 'User not found');
  res.json({ user: publicUser(user) });
});

module.exports = router;
