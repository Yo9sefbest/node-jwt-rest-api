const jwt = require('jsonwebtoken');
const config = require('../config');
const { HttpError } = require('./errors');

// Reads "Authorization: Bearer <access token>" and puts { id, role } on req.user.
function requireAuth(req, res, next) {
  const [scheme, token] = (req.headers.authorization || '').split(' ');
  if (scheme !== 'Bearer' || !token) {
    return next(new HttpError(401, 'Missing bearer token'));
  }
  try {
    const payload = jwt.verify(token, config.jwtAccessSecret, { algorithms: ['HS256'] });
    req.user = { id: Number(payload.sub), role: payload.role };
    return next();
  } catch {
    return next(new HttpError(401, 'Invalid or expired token'));
  }
}

const requireRole = (role) => (req, res, next) =>
  req.user?.role === role ? next() : next(new HttpError(403, 'You do not have permission to do this'));

module.exports = { requireAuth, requireRole };
