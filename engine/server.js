import express from 'express';
import { oldMoreAddresses } from './lib/legacy-names.js';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import { ROOT, config, modes, redirectUri, DATA_DIR } from './lib/config.js';
import { db, one } from './lib/db.js';
import { migrateBrands } from './lib/brand-migrate.js';
import { sessionMiddleware, sharedPasswordOn } from './lib/auth.js';
import { sealStoredTokens } from './lib/tiktok.js';
import { compression } from './lib/compress.js';
import { core } from './routes/core.js';
import { dashboards } from './routes/dashboards.js';
import { radar } from './routes/radar.js';
import { trendsRouter } from './routes/trends.js';
import { brandScanRouter } from './routes/brand-scan.js';
import { stepsViewRouter } from './routes/steps-view.js';
import { cleanRouter } from './routes/clean.js';
import { brand } from './routes/brand.js';
import { brandPage } from './routes/brand-page.js';
import { sprints } from './routes/sprints.js';
import { gates } from './routes/gates.js';
import { drops } from './routes/drops.js';
import { productions } from './routes/productions.js';
import { voiceRouter } from './routes/voice.js';
import { posting } from './routes/posting.js';
import { publishRouter } from './routes/publish.js';
import { carousels } from './routes/carousels.js';
import { carouselCovers } from './routes/carousel-covers.js';
import { adFormats } from './routes/statics.js';
import { brandsRouter } from './routes/brands.js';
import { skillTestsRouter } from './routes/skilltests.js';
import { units } from './routes/units.js';
import { adsLibrary } from './routes/library.js';
import { adMaking } from './routes/ad-video.js';
import { vetto } from './routes/vetto.js';
import { admin } from './routes/admin.js';
import { batchRouter } from './routes/batch.js';
import { charactersRouter } from './routes/characters.js';
import { brandFilesRouter } from './routes/brand-files.js';
import { methodRouter } from './routes/method.js';
import { paidRouter } from './routes/paid.js';
import { tasteRouter } from './routes/taste.js';
import { campaignsRouter } from './routes/campaigns.js';
import { marketingRouter } from './routes/marketing.js';
import { spendRouter } from './routes/spend.js';
import { boardRouter } from './routes/board.js';
import { onboardingRouter, onboardingGate } from './routes/onboarding.js';
import { people } from './routes/people.js';
import { linksRouter } from './routes/links.js';
import { outreachRouter } from './routes/outreach.js';
import { coverageRouter } from './routes/coverage.js';
import { experimentsRouter } from './routes/experiments.js';
import { testFileRouter } from './routes/test-file.js';
import { strategiesRouter } from './routes/strategies.js';
import { reportRouter } from './routes/report.js';
import { almanacRouter } from './routes/almanac.js';
import { tasteGameRouter } from './routes/taste-game.js';
import { teamRouter } from './routes/team.js';
import { apiRouter } from './routes/api.js';
import { flowsRouter } from './routes/flows.js';
import { connectionsRouter } from './routes/connections.js';
import { tiktokRouter } from './routes/tiktok.js';
import { instagramRouter } from './routes/instagram.js';
import { todayRouter } from './routes/today.js';
import { learningRouter } from './routes/learning.js';
import { judgeRouter } from './routes/judge.js';
import * as brands from './lib/brands.js';
import * as brandScan from './lib/brand-scan.js';
import * as skilltests from './lib/skilltests.js';
import * as judgeRun from './lib/judge-run.js';
import { notFound, appErrors } from './lib/html.js';
import { brandMiddleware } from './lib/brand-request.js';
import * as kb from './lib/knowledge.js';
import * as scheduler from './lib/scheduler.js';
import * as jobs from './lib/jobs.js';
import * as health from './lib/health.js';
import './lib/ledger.js';
import { middleware as stepsMiddleware } from './lib/steps.js';

// A file linked as /static/x.css?v=<version> is kept by the browser for a year, with no check at all. That is safe only if
// the version changes with the file. html.js builds it from the newest asset's mtime. units.css and library.* use the
// server's start time instead, so a file edited after the start (no restart for CSS) keeps the short cache until the
// next restart, and a design edit still shows on the next reload. Files without ?v= keep the 1 h of before.
const STARTED = Date.now() - process.uptime() * 1000;
export function immutableWhenVersioned(res, file, stat) {
  const v = res.req?.query?.v;
  if (typeof v === 'string' && v && stat.mtimeMs <= STARTED) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
}

export function createApp() {
  // Brands, stage S1 (lib/brand-migrate.js). Here because every module above has made its tables by now (the imports
  // run first), and before the app answers anything. A second call finds nothing to do.
  migrateBrands(db, { backupDir: path.join(DATA_DIR, 'backups') });
  const app = express();
  app.disable('x-powered-by');
  // Behind Caddy (or ngrok on the Mac) the client's address comes from X-Forwarded-For, which only a trusted proxy may set.
  app.set('trust proxy', config.trustProxy);
  app.use(oldMoreAddresses); // a POST to an old "more" address (before the rename) reaches the /…/more-brand handler (lib/legacy-names.js)
  app.use((req, res, next) => {
    res.set({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin', 'X-Frame-Options': 'DENY' });
    next();
  });
  // First, so every answer below it (pages, JSON, CSS, JS) is compressed when the browser can read it. See lib/compress.js.
  if (config.compression) app.use(compression());
  // Paper Shaders (Apache-2.0) is plain ESM with relative imports: the browser loads it straight from node_modules.
  app.use('/static/vendor/shaders', express.static(path.join(ROOT, 'node_modules', '@paper-design', 'shaders', 'dist'), { maxAge: '1d' }));
  app.use('/static', express.static(path.join(ROOT, 'public'), { maxAge: '1h', setHeaders: immutableWhenVersioned }));
  // Domain verification files for the TikTok developer portal ("Verify URL properties"), served from the site root.
  app.get(/^\/(tiktok[\w-]+\.txt)$/, (req, res) => {
    res.sendFile(path.basename(req.params[0]), { root: path.join(ROOT, 'verify') }, err => { if (err) res.status(404).send('Page not found.'); });
  });
  // Before the login: the Cloudflare Worker asks it whether the container may sleep (lib/health.js).
  app.get('/health', (req, res) => res.json(health.status()));
  // The Vetto plugin for Figma calls the brand API from its panel, whose origin is "null" (research/figma-plugin/PLAN.md
  // §1.3). /api/v1 answers any origin: a call carries its brand key as Authorization, never a cookie, so no browser's
  // own sign-in can be used from another site (no Allow-Credentials). The preflight answers before the session and
  // the brand, with no key needed; the call itself is checked in routes/api.js.
  app.use('/api/v1', (req, res, next) => {
    res.set({ 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Allow-Methods': 'GET, POST',
      'Access-Control-Max-Age': '600', 'Access-Control-Expose-Headers': 'X-Vetto-Request' });
    if (req.method === 'OPTIONS') return res.status(204).end();
    next();
  });
  app.use(express.urlencoded({ extended: false, limit: '1mb' }));
  // The Design MCP's calls are bigger than the rest of the API: a review carries up to 12 screenshots of 2 MB (base64), a
  // check one HTML file. Only a call with a key in it gets the room; the key itself is checked in routes/api.js.
  const bigJson = (limit) => { const parse = express.json({ limit }); return (req, res, next) => (/^Bearer\s+\S/i.test(req.headers.authorization || '') ? parse(req, res, next) : next()); };
  app.post('/api/v1/design/review', bigJson('40mb'));
  app.post('/api/v1/design/check', bigJson('2mb'));
  // a picture or a clip from references: up to 5 pictures of 8 MB, as base64 (lib/media-gen.js)
  app.post('/api/v1/generate', bigJson('60mb'));
  app.use(express.json({ limit: '256kb' }));
  app.use(sessionMiddleware);
  // the brand of the request: /b/<slug>/… checked against the person, old addresses sent there (lib/brand-request.js)
  app.use(brandMiddleware(notFound));
  // the onboarding first: a person who has not set up their account (or an owner, their new brand) goes there first
  app.use(onboardingGate);
  app.use(stepsMiddleware); // the step log: one row per request that changes something or calls the brand API (lib/steps.js)
  app.use(apiRouter); // the brand API (routes/api.js): JSON only, before the pages
  app.use(appErrors); // a plain-text 403, 404 or 500 reaches a browser page in the app's frame (lib/html.js)
  app.use(dashboards, core, cleanRouter, trendsRouter, brandScanRouter, strategiesRouter, testFileRouter, almanacRouter, tasteGameRouter, stepsViewRouter, radar, brandFilesRouter, brandPage, brand, sprints, gates, drops, carousels, carouselCovers, batchRouter, adFormats, productions, voiceRouter, posting, publishRouter, brandsRouter, skillTestsRouter, units, adMaking, adsLibrary, paidRouter, vetto, admin, people, charactersRouter, methodRouter, tasteRouter, campaignsRouter, boardRouter, onboardingRouter, marketingRouter, spendRouter, linksRouter, outreachRouter, coverageRouter, reportRouter, experimentsRouter, connectionsRouter, instagramRouter, tiktokRouter, todayRouter, learningRouter, judgeRouter, flowsRouter, teamRouter);
  // A missing page keeps the app around it, so there is always a way back.
  app.use((req, res) => res.status(404).send(notFound(req)));
  app.use((err, req, res, next) => {
    console.error(err);
    if (res.headersSent) return next(err);
    // A brand file name with a path in it, or another brand's file (lib/brand-files.js): not found.
    if (err?.name === 'BrandFileError') return res.status(404).send('Not found.');
    res.status(err.code === 'LIMIT_FILE_SIZE' ? 413 : 500).send(err.code === 'LIMIT_FILE_SIZE' ? 'File too large (max 500 MB).' : 'Internal error. Details are in the terminal.');
  });
  return app;
}

// Started directly (not imported by the tests). Compare paths, not URLs: a folder with spaces is %20 in a URL.
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const app = createApp();
  // Express 5 hands a listen error (such as a busy port) to this callback: say so instead of claiming to run.
  app.listen(config.port, config.host, err => {
    if (err) {
      console.error(`\nVetto engine could not start: ${err.code === 'EADDRINUSE' ? `port ${config.port} is already in use. Another Engine is probably running; stop it first (Ctrl-C in its terminal tab).` : err.message}\n`);
      process.exit(1);
    }
    const lan = Object.values(os.networkInterfaces()).flat().find(i => i?.family === 'IPv4' && !i.internal)?.address;
    console.log(`\nVetto engine is running:`);
    console.log(`  local:        http://localhost:${config.port}`);
    if (lan && !config.host) console.log(`  on Wi-Fi:     http://${lan}:${config.port}`);
    console.log(`  public URL:   ${config.baseUrl}`);
    console.log(`  TikTok: ${modes.tiktok} · Claude: ${modes.claude}`);
    if (modes.tiktok === 'real') console.log(`  Redirect URI to register in TikTok: ${redirectUri()}`);
    if (!sharedPasswordOn() && !one('SELECT id FROM users WHERE password_hash IS NOT NULL LIMIT 1')) console.log('  WARNING: nobody can log in: set APP_PASSWORD in .env, or run npm run password -- <name>');
    try { const m = sealStoredTokens(); if (m) console.log(`  ${m}`); } catch (e) { console.log(`  TikTok tokens: ${e.message}`); }
    console.log('');
    jobs.recoverInterrupted();
    brands.recover();
    if (brandScan.recover()) console.log('[brand scan] a scan interrupted by the restart was marked as stopped');
    if (skilltests.recover()) console.log('[skills test] a test interrupted by the restart was marked as failed');
    if (judgeRun.recover()) console.log('[judge test] a test interrupted by the restart was marked as failed');
    try {
      const k = kb.status(), n = kb.index();
      console.log(`[knowledge] ${n} notes indexed from ${k.repo}${k.lastSync ? `, last sync ${k.lastSync}` : ', not synced yet'}`);
    } catch (e) { console.log('[knowledge] index failed:', e.message); }
    scheduler.start();
  });
}
