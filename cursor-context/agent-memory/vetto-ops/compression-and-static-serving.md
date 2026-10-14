---
name: compression-and-static-serving
description: How the engine's response compression and /static caching work (PR #90, 8 Oct 2026) and the traps met building and testing it; tooling traps on macOS and in the shared browser pane
metadata:
  type: project
---

**Design (PR #90, `engine/lib/compress.js`, first middleware in `createApp()`):** wraps `res.write`/`res.end`; the first call decides. Qualifies = compressible type, no Range/206/304/HEAD, 1 KB to 8 MB with a known length, not already encoded. Collects the body, compresses off-thread, sets Content-Length/Encoding/Vary. Anything written in pieces with no length passes through (no SSE or streaming exists in the app today). `/static` copies are cached by path+ETag+encoding (br 11 / gzip 9); pages use br 5 / gzip 6. `ENGINE_COMPRESSION=off` + restart is the way back.

Traps that are not obvious from the code:
- Inside `app.use('/static', ...)` Express cuts the mount off `req.url`, so a later `req.path` is `/style.css`. Use `req.originalUrl` (my first cache key silently never matched).
- Brotli quality 4 is *bigger* than gzip 6 on CSS/JS; use 5+. Quality 11 costs 136 ms for a 100 KB CSS but 1.5-1.9 s for a 200-600 KB TTF; q9 for big bodies (20 ms).
- `ETag` from `send` and `res.send` is weak (`W/...`), so it is valid for every encoding and 304 works across encodings. A strong one must be made weak when compressed.
- Node's `fetch` adds `Cache-Control: no-cache` when you pass `If-None-Match`, so the server correctly answers 200. Test 304 with a raw `http.request`.
- `?v=` versions are not all the same kind: `ASSET_V` (lib/html.js) follows the newest asset mtime; `CSS_V` in routes/units.js and routes/library.js is `Date.now()` at start. `immutable` on the second would hide a CSS edit made without a restart, so `immutableWhenVersioned` in server.js only sets it when the file's mtime is not after the server start.
- A raw-bytes client (`http.request`, `agent:false`, own `Accept-Encoding`) is needed to measure wire size; `fetch` decodes. In a real browser, `performance.getEntriesByName(url)` gives `encodedBodySize` vs `decodedBodySize`.

Tooling traps (this machine):
- macOS has no `timeout`: use `perl -e 'alarm N; exec @ARGV' cmd`. `run_in_background` with a command that itself backgrounds `( ... &)` "completes" at once; run the real command in the background tool instead.
- The browser pane is shared by all agents: my tab was navigated to another agent's port (8820) between two calls and `fetch` failed. Open my own tab (`tabs_create`), navigate explicitly, check `location.href` first. localhost cookies are shared across ports (hence `ENGINE_SESSION_COOKIE`).
- A scratch login: `printf 'pw\npw\n' | ENGINE_DATA_DIR=<copy> node scripts/password.js Dumitru` on the DB copy (never on live).
- Real production videos for a Range test live in `engine/data/uploads/` (`/productions/:id/file/0`); copy one file into the scratch `data/uploads`.

**Why:** the compression touches every response, so the proofs (same bytes, Range 206, 304, streams untouched) and the way back matter more than the size win.
**How to apply:** before touching `server.js` middleware order, adding a streaming route, or adding a `?v=` file. See [[release-checks]] for the live restart and [[frontend-architecture]] for the phase plan.
