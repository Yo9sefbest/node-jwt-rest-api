# node-jwt-rest-api

I regulary use this api a lot, so I decided to upload it

It's a clean, production-style REST API starter in **Node.js + Express** with secure JWT authentication (access + rotating refresh tokens), role-based access control, validated CRUD endpoints and an automated test suite.

It's a small "tasks" app on purpose: the interesting part is the structure and security, which you can reuse for any backend.

## Features

- **Auth**: register, login, `/me`, logout, refresh-token rotation (each refresh token works once)
- **Password safety**: bcrypt hashing, UTF-8 password size limited to bcrypt's 72-byte maximum, identical error for unknown email vs wrong password
- **Refresh tokens stored hashed** (SHA-256), so a leaked database cannot be used to log in
- **Roles**: `user` and `admin` (the email set in `ADMIN_EMAIL` becomes admin on registration)
- **Tasks CRUD** with pagination and a `done` filter; users can only access their own tasks
- **Validation** with Zod: clear `400` responses that list every invalid field
- **Hardening**: Helmet headers, CORS allow-list, request size limit, rate limiting on auth routes
- **Consistent JSON errors** for validation, auth, 404 and malformed JSON
- **11 automated tests** (`npm test`), using an in-memory database

## Quick start

```bash
git clone https://github.com/<your-username>/node-jwt-rest-api.git
cd node-jwt-rest-api
npm install
cp .env.example .env      # set the two JWT secrets (command inside the file)
npm start
```

The API runs on `http://localhost:4000`. The SQLite database is created automatically in `./data/`.

## Endpoints

| Method | Route | Auth | Description |
| --- | --- | --- | --- |
| GET | `/health` | no | Health check |
| POST | `/api/auth/register` | no | `{ email, name, password }` returns user + tokens |
| POST | `/api/auth/login` | no | `{ email, password }` returns user + tokens |
| POST | `/api/auth/refresh` | no | `{ refreshToken }` returns a new token pair |
| POST | `/api/auth/logout` | no | `{ refreshToken }` revokes it |
| GET | `/api/auth/me` | Bearer | Current user |
| GET | `/api/tasks?page=1&limit=20&done=false` | Bearer | List your tasks |
| POST | `/api/tasks` | Bearer | `{ title, description?, done? }` |
| GET | `/api/tasks/:id` | Bearer | One task |
| PATCH | `/api/tasks/:id` | Bearer | Update any of `title`, `description`, `done` |
| DELETE | `/api/tasks/:id` | Bearer | Delete a task |
| GET | `/api/admin/users` | Bearer (admin) | All users with task counts |

## Try it with curl

```bash
# Register
curl -s -X POST localhost:4000/api/auth/register \
  -H 'Content-Type: application/json' \
  -d '{"email":"me@example.com","name":"Me","password":"password123"}'

# Use the accessToken from the response
TOKEN="paste-access-token-here"

curl -s -X POST localhost:4000/api/tasks \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"title":"Ship the demo"}'

curl -s localhost:4000/api/tasks -H "Authorization: Bearer $TOKEN"
```

## How the tokens work

1. Login returns a short-lived **access token** (15 minutes by default) and a long-lived **refresh token** (7 days).
2. Send the access token as `Authorization: Bearer <token>` on every request.
3. When it expires, call `/api/auth/refresh` with the refresh token. You get a new pair, and the old refresh token stops working.
4. Call `/api/auth/logout` to revoke a refresh token.

## Project structure

```
src/
  server.js            starts the HTTP server
  app.js               Express app: security middleware + routes
  config.js            environment variables (fails fast if secrets are missing)
  db.js                SQLite connection and schema
  middleware/
    auth.js            requireAuth, requireRole
    validate.js        Zod validation
    errors.js          HttpError, 404 and error handler
  routes/
    auth.js            register, login, refresh, logout, me
    tasks.js           tasks CRUD
    admin.js           admin-only example
test/api.test.js       end-to-end tests
```

## Using PostgreSQL or MongoDB instead

SQLite keeps this demo zero-setup. All database access lives in `src/db.js` and the `routes/` files, so switching to PostgreSQL (`pg`) or MongoDB (`mongoose`) means replacing those queries; the auth, validation and error-handling layers stay the same.

## License

MIT
