// Set the environment BEFORE the app is loaded.
process.env.NODE_ENV = 'test';
process.env.DB_PATH = ':memory:';
process.env.JWT_ACCESS_SECRET = 'test-access-secret';
process.env.JWT_REFRESH_SECRET = 'test-refresh-secret';
process.env.BCRYPT_ROUNDS = '4'; // fast hashing for tests only
process.env.ADMIN_EMAIL = 'boss@example.com';

const test = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const app = require('../src/app');

const bearer = (token) => ({ Authorization: `Bearer ${token}` });

async function register(email, name = 'Test User', password = 'password123') {
  const res = await request(app).post('/api/auth/register').send({ email, name, password });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body;
}

test('health check works without a token', async () => {
  const res = await request(app).get('/health');
  assert.equal(res.status, 200);
  assert.equal(res.body.status, 'ok');
});

test('project landing page and assets are served from the root', async () => {
  const page = await request(app).get('/');
  assert.equal(page.status, 200);
  assert.match(page.headers['content-type'], /text\/html/);
  assert.match(page.text, /A sturdy start/);

  const stylesheet = await request(app).get('/styles.css');
  assert.equal(stylesheet.status, 200);
  assert.match(stylesheet.headers['content-type'], /text\/css/);

  const script = await request(app).get('/app.js');
  assert.equal(script.status, 200);
  assert.match(script.headers['content-type'], /javascript/);
});

test('register returns user and tokens, and never exposes the password hash', async () => {
  const body = await register('Ada@Example.com', 'Ada');
  assert.equal(body.user.email, 'ada@example.com'); // normalised to lower case
  assert.equal(body.user.role, 'user');
  assert.ok(body.accessToken && body.refreshToken);
  assert.equal(JSON.stringify(body).includes('password'), false);
});

test('register rejects bad input and duplicate emails', async () => {
  const bad = await request(app).post('/api/auth/register').send({ email: 'nope', name: '', password: 'short' });
  assert.equal(bad.status, 400);
  assert.deepEqual(bad.body.details.map((d) => d.field).sort(), ['email', 'name', 'password']);

  await register('dup@example.com');
  const dup = await request(app)
    .post('/api/auth/register')
    .send({ email: 'DUP@example.com', name: 'Again', password: 'password123' });
  assert.equal(dup.status, 409);
});

test('register rejects passwords longer than bcrypt’s 72-byte limit', async () => {
  const res = await request(app)
    .post('/api/auth/register')
    .send({ email: 'long-password@example.com', name: 'Long Password', password: 'é'.repeat(37) });
  assert.equal(res.status, 400);
  assert.equal(res.body.details[0].field, 'password');
});

test('login succeeds with the right password and fails with the wrong one', async () => {
  await register('login@example.com');
  const ok = await request(app).post('/api/auth/login').send({ email: 'login@example.com', password: 'password123' });
  assert.equal(ok.status, 200);
  assert.ok(ok.body.accessToken);

  const wrong = await request(app).post('/api/auth/login').send({ email: 'login@example.com', password: 'wrong-password' });
  const unknown = await request(app).post('/api/auth/login').send({ email: 'ghost@example.com', password: 'password123' });
  assert.equal(wrong.status, 401);
  assert.equal(unknown.status, 401);
  assert.equal(wrong.body.error, unknown.body.error); // same message: don't reveal which emails exist
});

test('/me needs a valid token', async () => {
  const { accessToken } = await register('me@example.com');
  assert.equal((await request(app).get('/api/auth/me')).status, 401);
  assert.equal((await request(app).get('/api/auth/me').set(bearer('garbage'))).status, 401);

  const res = await request(app).get('/api/auth/me').set(bearer(accessToken));
  assert.equal(res.status, 200);
  assert.equal(res.body.user.email, 'me@example.com');
});

test('refresh tokens rotate and can only be used once', async () => {
  const { refreshToken } = await register('refresh@example.com');

  const first = await request(app).post('/api/auth/refresh').send({ refreshToken });
  assert.equal(first.status, 200);
  assert.notEqual(first.body.refreshToken, refreshToken);

  const reuse = await request(app).post('/api/auth/refresh').send({ refreshToken });
  assert.equal(reuse.status, 401);

  const logout = await request(app).post('/api/auth/logout').send({ refreshToken: first.body.refreshToken });
  assert.equal(logout.status, 204);
  const afterLogout = await request(app).post('/api/auth/refresh').send({ refreshToken: first.body.refreshToken });
  assert.equal(afterLogout.status, 401);
});

test('tasks: full create / read / update / delete cycle', async () => {
  const { accessToken } = await register('tasks@example.com');
  const auth = bearer(accessToken);

  assert.equal((await request(app).get('/api/tasks')).status, 401);

  const created = await request(app).post('/api/tasks').set(auth).send({ title: '  Write tests  ' });
  assert.equal(created.status, 201);
  assert.equal(created.body.task.title, 'Write tests');
  assert.equal(created.body.task.done, false);
  const id = created.body.task.id;

  const updated = await request(app).patch(`/api/tasks/${id}`).set(auth).send({ done: true });
  assert.equal(updated.body.task.done, true);

  const empty = await request(app).patch(`/api/tasks/${id}`).set(auth).send({});
  assert.equal(empty.status, 400);

  const doneList = await request(app).get('/api/tasks?done=true').set(auth);
  assert.equal(doneList.body.pagination.total, 1);
  const openList = await request(app).get('/api/tasks?done=false').set(auth);
  assert.equal(openList.body.pagination.total, 0);

  assert.equal((await request(app).delete(`/api/tasks/${id}`).set(auth)).status, 204);
  assert.equal((await request(app).get(`/api/tasks/${id}`).set(auth)).status, 404);
});

test('tasks: pagination limits and validates its parameters', async () => {
  const { accessToken } = await register('pages@example.com');
  const auth = bearer(accessToken);
  for (let i = 1; i <= 5; i += 1) {
    await request(app).post('/api/tasks').set(auth).send({ title: `Task ${i}` });
  }
  const page = await request(app).get('/api/tasks?limit=2&page=3').set(auth);
  assert.equal(page.body.data.length, 1);
  assert.deepEqual(page.body.pagination, { page: 3, limit: 2, total: 5, pages: 3 });

  assert.equal((await request(app).get('/api/tasks?limit=1000').set(auth)).status, 400);
});

test('tasks: users cannot see or change each other\'s tasks', async () => {
  const alice = await register('alice@example.com');
  const bob = await register('bob@example.com');
  const created = await request(app).post('/api/tasks').set(bearer(alice.accessToken)).send({ title: 'Private' });
  const id = created.body.task.id;

  assert.equal((await request(app).get(`/api/tasks/${id}`).set(bearer(bob.accessToken))).status, 404);
  assert.equal((await request(app).patch(`/api/tasks/${id}`).set(bearer(bob.accessToken)).send({ done: true })).status, 404);
  assert.equal((await request(app).delete(`/api/tasks/${id}`).set(bearer(bob.accessToken))).status, 404);

  const bobList = await request(app).get('/api/tasks').set(bearer(bob.accessToken));
  assert.equal(bobList.body.pagination.total, 0);
});

test('admin route is limited to admins', async () => {
  const user = await register('plain@example.com');
  const boss = await register('boss@example.com', 'Boss');
  assert.equal(boss.user.role, 'admin');

  assert.equal((await request(app).get('/api/admin/users').set(bearer(user.accessToken))).status, 403);
  const res = await request(app).get('/api/admin/users').set(bearer(boss.accessToken));
  assert.equal(res.status, 200);
  assert.ok(res.body.data.length >= 2);
});

test('unknown routes and malformed JSON return clean JSON errors', async () => {
  const missing = await request(app).get('/nope');
  assert.equal(missing.status, 404);
  assert.match(missing.body.error, /Route not found/);

  const badJson = await request(app).post('/api/auth/login').set('Content-Type', 'application/json').send('{oops');
  assert.equal(badJson.status, 400);
});
