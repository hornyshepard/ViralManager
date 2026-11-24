// Old addresses, for one release: a page opened before the rename still posts "Make it more <brand>" and its "Undo" to
// the old address. A 307 sends that request to …/more-brand with its method and body kept, so the action runs once, there.
// Remove this file (and its mount in server.js) in the release after the rename.
const OLD = /\/more-feedme(\/undo)?$/;

export function oldRoutes(req, res, next) {
  if (!OLD.test(req.path)) return next();
  const q = req.originalUrl.indexOf('?');
  const [pathPart, query] = q < 0 ? [req.originalUrl, ''] : [req.originalUrl.slice(0, q), req.originalUrl.slice(q)];
  res.redirect(307, pathPart.replace(OLD, (m, undo) => `/more-brand${undo || ''}`) + query);
}
