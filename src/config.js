require('dotenv').config();

function required(name) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required environment variable: ${name} (see .env.example)`);
  return value;
}

module.exports = {
  env: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT) || 4000,
  dbPath: process.env.DB_PATH || './data/api.db',
  jwtAccessSecret: required('JWT_ACCESS_SECRET'),
  jwtRefreshSecret: required('JWT_REFRESH_SECRET'),
  accessTtl: process.env.ACCESS_TTL || '15m',
  refreshTtl: process.env.REFRESH_TTL || '7d',
  bcryptRounds: Number(process.env.BCRYPT_ROUNDS) || 12,
  adminEmail: (process.env.ADMIN_EMAIL || '').trim().toLowerCase(),
  corsOrigin: (process.env.CORS_ORIGIN || '*').split(',').map((o) => o.trim()),
};
