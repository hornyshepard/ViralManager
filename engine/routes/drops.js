// Merch fake-door: a public "reserve for the party" page. No payment is taken; it measures intent before printing.
import { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { config } from '../lib/config.js';
import { brandFileForRead } from '../lib/brand-files.js';
import { one, all, run, token, addColumn } from '../lib/db.js';
import { B } from '../lib/brand-context.js';
import * as book from '../lib/brandbook.js';
import { brandCtx, getBrandContext } from '../lib/brand-kit-store.js';
import { html, page, flash, options, logoUrl, pageHead, tabs, stageTabs, notFound, copyField } from '../lib/html.js';
import { requireUser, requireApprover } from '../lib/auth.js';
import { upload } from './sprints.js';
import { limit } from '../lib/ratelimit.js';
import * as dropsLib from '../lib/drops.js';
import { canApprove } from '../lib/brand-request.js';

export const drops = Router();
// The logo at the top of the public page, only when a person ticks it (the team, 5 Oct 2026: the logo is never required).
addColumn('drops', 'logo', 'INTEGER NOT NULL DEFAULT 0');
const PRODUCTS = dropsLib.PRODUCTS;

// A brand without merch drops (capabilities.drops) has no Drops page; the public /d/ pages of drops that exist stay.
const dropsOn = (req, res, next) => (brandCtx().capabilities.drops ? next() : res.status(404).send(notFound(req)));

drops.get('/drops', requireUser, dropsOn, (req, res) => {
  const NAME = brandCtx().core.name;
  // A drop comes from a sprint's concept, or from a campaign's merch slot (lib/drops.js).
  const list = all(`SELECT d.*, c.hook, g.name AS campaign, (SELECT COUNT(*) FROM reservations r WHERE r.drop_id = d.id AND r.brand_id = d.brand_id) AS n FROM drops d
                    LEFT JOIN concepts c ON c.id = d.concept_id AND c.brand_id = d.brand_id LEFT JOIN campaigns g ON g.id = d.campaign_id AND g.brand_id = d.brand_id
                    WHERE d.brand_id = ? ORDER BY d.id DESC`, B());
  res.send(page(req, 'Drops', html`
    ${flash(req)}
    ${pageHead({ title: 'Drops', lead: 'Reservation pages for merch with the winning lines. No money is taken; the reservations show whether printing is worth it.' })}
    ${tabs(stageTabs(), req.path)}
    ${list.map(d => {
      const byUtm = all(`SELECT COALESCE(utm, 'direct') AS utm, COUNT(*) n FROM reservations WHERE drop_id = ? AND brand_id = ? GROUP BY utm`, d.id, B());
      return html`<section class="card"><div class="card-head"><h2>${d.product}: "${d.headline}"</h2><span class="pill ${d.status === 'live' ? 'warn' : 'muted'}">${d.status}</span></div>
        ${d.campaign_id ? html`<p class="small">From the campaign <a href="/campaigns/${d.campaign_id}">${d.campaign || `#${d.campaign_id}`}</a>${d.unlock_code ? ` · unlocked with the code ${d.unlock_code} from the ${NAME} app` : ''}</p>` : ''}
        <p><b>${d.n}</b> reservations · ${byUtm.map(u => `${u.utm}: ${u.n}`).join(' · ')}</p>
        <p class="small">Public link: ${copyField(html`<input class="copy" readonly value="${config.baseUrl}/d/${d.slug}">`)}</p>
        <p class="small muted">For an ad, append <code>?utm=v&lt;variant id&gt;</code>; reservations then count as results in the Lab.</p>
        ${canApprove(req) ? html`<form method="post" action="/drops/${d.id}/toggle"><button>${d.status === 'live' ? 'Stop the page' : 'Restart the page'}</button></form>` : ''}</section>`;
    })}
    ${list.length ? '' : html`<div class="empty"><p><b>No drops yet.</b></p><p>A drop is made from the Lab, when a winner gets the "Graduate → merch" decision, or from a campaign's merch.</p></div>`}`));
});

drops.get('/drops/new', requireUser, dropsOn, requireApprover, (req, res) => {
  const c = one('SELECT * FROM concepts WHERE id = ? AND brand_id = ?', Number(req.query.concept), B());
  if (!c) return res.status(404).send('Concept not found');
  const ctx = brandCtx();
  res.send(page(req, 'New drop', html`
    <section class="card"><h1>New drop</h1>
      <form method="post" action="/drops" enctype="multipart/form-data" class="stack">
        <input type="hidden" name="concept_id" value="${c.id}">
        <input type="hidden" name="variant_id" value="${req.query.variant || ''}">
        <label>Product <select name="product">${options(PRODUCTS)}</select></label>
        <label>The line on the product <input name="headline" required maxlength="140" value="${c.hook}"></label>
        <label>Sizes (comma-separated) <input name="sizes" value="S,M,L,XL"></label>
        <label>Mockup (image, optional) <input type="file" name="image" accept="image/jpeg,image/png,image/webp"></label>
        ${logoUrl(ctx) ? html`<label class="check"><input type="checkbox" name="logo" value="1"> <span>Show the ${ctx.core.name} logo (the ${book.lookOf(ctx).logo?.noun || 'logo'}) at the top of the page</span></label>` : ''}
        <button class="primary">Publish the reservation page</button>
      </form></section>`));
});

drops.post('/drops', requireUser, dropsOn, requireApprover, upload.single('image'), (req, res) => {
  const c = one('SELECT * FROM concepts WHERE id = ? AND brand_id = ?', Number(req.body.concept_id), B());
  if (!c) return res.status(400).send('Concept not found');
  const slug = token(6).toLowerCase();
  run('INSERT INTO drops (brand_id, concept_id, slug, product, headline, image, sizes, logo) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', B(), c.id, slug,
    PRODUCTS.includes(req.body.product) ? req.body.product : PRODUCTS[0], String(req.body.headline || c.hook).slice(0, 140),
    req.file?.mimetype?.startsWith('image/') ? req.file.filename : null,
    String(req.body.sizes || 'S,M,L,XL').split(',').map(s => s.trim()).filter(Boolean).slice(0, 8).join(','), req.body.logo === '1' ? 1 : 0);
  const v = Number(req.body.variant_id) || null;
  const msg = v ? `The page is live. In the variant's ad, the link ends with ?utm=v${v}` : 'The page is live.';
  res.redirect(`/drops?ok=${encodeURIComponent(msg)}`);
});

drops.post('/drops/:id/toggle', requireUser, dropsOn, requireApprover, (req, res) => {
  run(`UPDATE drops SET status = CASE status WHEN 'live' THEN 'stopped' ELSE 'live' END WHERE id = ? AND brand_id = ?`, Number(req.params.id), B());
  res.redirect('/drops');
});

// ---------------------------------------------------------------- public page
drops.get('/d/:slug', (req, res) => {
  const d = one('SELECT * FROM drops WHERE slug = ? AND brand_id = ?', String(req.params.slug), B());
  if (!d) return res.status(404).send(notFound(req));
  const utm = String(req.query.utm || '').replace(/[^a-z0-9_-]/gi, '').slice(0, 40);
  const done = req.query.ok;
  const wrong = req.query.code === 'wrong';
  const ctx = getBrandContext(d.brand_id), NAME = ctx.core.name, LOGO = logoUrl(ctx);
  res.send(page(req, d.headline, html`
    <section class="drop">
      ${d.logo && LOGO ? html`<img src="${LOGO}" alt="${NAME}" class="mascot">` : ''}
      ${d.image ? html`<img src="/d/${d.slug}/image" alt="${d.product}" class="mock">` : html`<div class="mock placeholder"><span>${d.headline}</span></div>`}
      <h1>${NAME} ${d.product}: "${d.headline}"</h1>
      ${d.status !== 'live' ? html`<p>This drop is closed.</p>`
      : done ? html`<p class="ok-text">Reserved. We'll email you before the party with the pick-up details.</p>`
      : html`<p>We only print it if enough of you want it. Reserve it now and pick it up at the party. You pay nothing now.</p>
        ${d.unlock_code ? html`<p><b>Unlocked with a code from the ${NAME} app.</b> Open the app to find it.</p>` : ''}
        ${wrong ? html`<p class="bad-text" role="alert">That code does not match. Find it in the ${NAME} app.</p>` : ''}
        <form method="post" action="/d/${d.slug}" class="stack">
          <input type="hidden" name="utm" value="${utm}">
          ${d.unlock_code ? html`<label>Code from the ${NAME} app <input name="code" required maxlength="24" autocomplete="off" autocapitalize="characters"></label>` : ''}
          <label>Email <input name="email" type="email" required maxlength="120"></label>
          <label>Size <select name="size">${options(d.sizes.split(','))}</select></label>
          <label class="hp">Leave this empty <input name="website" tabindex="-1" autocomplete="off"></label>
          <label class="check"><input type="checkbox" name="consent" value="1" required> I agree to be contacted about this drop. The email is used only for that.</label>
          <button class="primary">Reserve</button>
        </form>`}
      <p class="small muted"><a href="/legal/privacy">Privacy</a></p>
    </section>`, { bare: true }));
});

drops.get('/d/:slug/image', (req, res) => {
  const d = one('SELECT * FROM drops WHERE slug = ? AND brand_id = ?', String(req.params.slug), B());
  if (!d?.image) return res.status(404).end();
  // The drop's own brand folder (the row's brand_id): a public page has no signed-in brand.
  const file = brandFileForRead('uploads', path.basename(d.image), d.brand_id);
  if (!fs.existsSync(file)) return res.status(404).end();
  res.sendFile(path.basename(file), { root: path.dirname(file) });
});

drops.post('/d/:slug', limit({ name: 'reserve', max: 20, windowMs: 60 * 60 * 1000 }), (req, res) => {
  const d = one(`SELECT * FROM drops WHERE slug = ? AND brand_id = ? AND status = 'live'`, String(req.params.slug), B());
  if (!d) return res.status(404).send(notFound(req));
  const email = String(req.body.email || '').trim().toLowerCase().slice(0, 120);
  if (req.body.website || !req.body.consent || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return res.redirect(`/d/${d.slug}`);
  const size = d.sizes.split(',').includes(req.body.size) ? req.body.size : null;
  const utm = String(req.body.utm || '').replace(/[^a-z0-9_-]/gi, '').slice(0, 40) || null;
  if (!dropsLib.codeMatches(d, req.body.code)) return res.redirect(`/d/${d.slug}?code=wrong${utm ? `&utm=${utm}` : ''}`);
  run(`INSERT OR IGNORE INTO reservations (brand_id, drop_id, email, size, utm, consent_at) VALUES (?, ?, ?, ?, ?, datetime('now'))`, B(), d.id, email, size, utm);
  res.redirect(`/d/${d.slug}?ok=1`);
});
