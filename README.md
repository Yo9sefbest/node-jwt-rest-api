# node-jwt-rest-api

I built this as a small tasks API I could reuse in my own projects. It gives me a place to start with the parts I usually need first: accounts, JWT authentication, private tasks, input validation, and a SQLite database.

The project also serves a simple landing page at `/`. The API is built with Node.js and Express, and the tests use an in-memory database so they don't touch the local data file.

## What it includes

- Account registration, login, logout, and a `/me` endpoint
- Short-lived access tokens and one-time refresh-token rotation
- Password hashing with bcrypt; passwords are limited to bcrypt's 72-byte maximum
- Refresh tokens stored as SHA-256 hashes
- User and admin roles; the email configured in `ADMIN_EMAIL` gets the admin role when registering
- Task creation, listing, editing, and deletion, with pagination and a `done` filter
- Ownership checks so users can only access their own tasks
- Request validation with Zod and JSON error responses
- Helmet security headers, configurable CORS, a 100 KB request-body limit, and rate limiting on registration, login, and refresh
- A small browser landing page and a health endpoint

## Run it locally

You need Node.js 22 or newer. Clone the repository, install the dependencies, and create a local `.env` file:

```sh
git clone https://github.com/<your-username>/node-jwt-rest-api.git
cd node-jwt-rest-api
npm install
cp .env.example .env
```

On Windows PowerShell, use `Copy-Item .env.example .env` for the copy step.

Open `.env` and replace both JWT secret placeholders with different, long random values. One way to generate a value is:

```sh
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Then start the API:

```sh
npm start
```

By default, the landing page is at [http://localhost:4000](http://localhost:4000) and the health endpoint is at [http://localhost:4000/health](http://localhost:4000/health). The SQLite database is created at `./data/api.db` the first time the server starts.

To run the test suite:

```sh
npm test
```

## Configuration

| Variable | Default | What it does |
| --- | --- | --- |
| `PORT` | `4000` | Port for the HTTP server |
| `JWT_ACCESS_SECRET` | Required | Secret used to sign access tokens |
| `JWT_REFRESH_SECRET` | Required | Different secret used to sign refresh tokens |
| `ACCESS_TTL` | `15m` | Access-token lifetime |
| `REFRESH_TTL` | `7d` | Refresh-token lifetime |
| `ADMIN_EMAIL` | Empty | Registrations using this email receive the `admin` role |
| `CORS_ORIGIN` | `*` in code; `.env.example` sets `http://localhost:3000` | Allowed browser origin(s), comma-separated |
| `DB_PATH` | `./data/api.db` | SQLite database path; set to `:memory:` for an in-memory database |
| `BCRYPT_ROUNDS` | `12` | bcrypt cost factor |

Keep `.env` private. It is ignored by Git; `.env.example` is safe to commit and documents the available settings.

## API routes

Protected routes expect an access token in the `Authorization` header:

```http
Authorization: Bearer <access-token>
```

| Method | Route | Access | Description |
| --- | --- | --- | --- |
| GET | `/health` | Public | Health check |
| POST | `/api/auth/register` | Public | Register with `{ "email", "name", "password" }` |
| POST | `/api/auth/login` | Public | Log in with `{ "email", "password" }` |
| POST | `/api/auth/refresh` | Public | Exchange `{ "refreshToken" }` for a new token pair |
| POST | `/api/auth/logout` | Public | Revoke `{ "refreshToken" }` |
| GET | `/api/auth/me` | Signed in | Get the current user |
| GET | `/api/tasks?page=1&limit=20&done=false` | Signed in | List your tasks; `done` is optional |
| POST | `/api/tasks` | Signed in | Create a task with `{ "title", "description?", "done?" }` |
| GET | `/api/tasks/:id` | Signed in | Get one of your tasks |
| PATCH | `/api/tasks/:id` | Signed in | Update `title`, `description`, or `done` |
| DELETE | `/api/tasks/:id` | Signed in | Delete one of your tasks |
| GET | `/api/admin/users` | Admin | List users and their task counts |

The access and refresh token lifetimes can be changed with `ACCESS_TTL` and `REFRESH_TTL`. A refresh token is single-use: after a successful refresh, the old token is revoked. Logging out revokes the supplied refresh token.

## Try a request

After starting the server, register an account:

```sh
curl -X POST http://localhost:4000/api/auth/register \
  -H 'Content-Type: application/json' \
  -d '{"email":"me@example.com","name":"Me","password":"password123"}'
```

Copy the `accessToken` from the response and use it to create a task:

```sh
curl -X POST http://localhost:4000/api/tasks \
  -H 'Authorization: Bearer <access-token>' \
  -H 'Content-Type: application/json' \
  -d '{"title":"Ship the demo"}'
```

Then list your tasks:

```sh
curl http://localhost:4000/api/tasks \
  -H 'Authorization: Bearer <access-token>'
```

## Project layout

```text
src/
  app.js                 Express app and middleware
  server.js              Starts the HTTP server
  config.js              Environment configuration
  db.js                  SQLite connection and schema
  middleware/            Authentication, validation, and errors
  routes/                Auth, task, and admin endpoints
public/                  Landing page and static assets
test/api.test.js         API integration tests
```

I chose SQLite to keep local setup simple. If I need PostgreSQL or MongoDB later, the database queries in `src/db.js` and the route files are the parts to replace; the API's validation and authentication structure can stay.

## License

MIT
