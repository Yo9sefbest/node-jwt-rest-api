const { HttpError } = require('./errors');

// validate(schema, 'body' | 'query') parses the input, replaces it with the cleaned
// result (trimmed, lower-cased, coerced) and returns a 400 listing every problem.
function validate(schema, source = 'body') {
  return (req, res, next) => {
    const result = schema.safeParse(req[source]);
    if (!result.success) {
      const details = result.error.issues.map((issue) => ({
        field: issue.path.join('.') || source,
        message: issue.message,
      }));
      return next(new HttpError(400, 'Validation failed', details));
    }
    // Express 5 makes req.query read-only, so keep parsed values on a separate property.
    req.valid = { ...req.valid, [source]: result.data };
    return next();
  };
}

module.exports = { validate };
