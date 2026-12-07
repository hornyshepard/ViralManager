// The brand's almanac in the app (lib/almanac.js, phase 3, PR G): the brand brain as short cards in six chapters, in
// Core next to the Brain. Read only: every card is made from what Vetto already holds and says where it comes from, so
// a person reads one card without reading the whole file. Claude reads the same cards (GET /api/v1/almanac, vetto_almanac).
//   GET /core/almanac           the chapters, each opening to its cards; an empty chapter says what would fill it
//   GET /core/almanac?q=words   the cards that answer the words, first
import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import { requireUser } from '../lib/auth.js';
import { html, raw, page, pageHead, tabs, BRAND_TABS } from '../lib/html.js';
import * as almanac from '../lib/almanac.js';

export const almanacRouter = Router();

// The test file's reading pieces (rows, folds, lists) serve here too: no new style.
const CSS_FILE = path.join(import.meta.dirname, '..', 'public', 'test-file.css');
const cssVersion = () => { try { return Math.round(fs.statSync(CSS_FILE).mtimeMs).toString(36); } catch { return '0'; } };
const css = () => raw(`<link rel="stylesheet" href="/static/test-file.css?v=${cssVersion()}">`);

const LINK = /^https?:\/\/[^\s]+$/i;
const host = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return u; } };
const lineOf = t => (LINK.test(t) ? html`<a href="${t}" target="_blank" rel="noopener noreferrer">${host(t)} ↗</a>` : t);

function cardView(c, open = false) {
  return html`<details class="tf-part" id="${c.id}" ${open ? raw('open') : ''}><summary><b>${c.title}</b></summary>
    <div class="tf-part-body">
      ${c.text ? html`<p>${c.text}</p>` : ''}
      ${c.items?.length ? html`<ul class="tf-list">${c.items.map(i => html`<li>${lineOf(i)}</li>`)}</ul>` : ''}
      <p class="tf-src">From: ${c.source?.label || 'unknown'}${c.source?.at ? ` · ${c.source.at}` : ''}</p>
    </div></details>`;
}

almanacRouter.get('/core/almanac', requireUser, (req, res) => {
  const q = String(req.query.q || '').trim().slice(0, 200);
  const chapters = almanac.chapters();
  const total = chapters.reduce((t, c) => t + c.cards.length, 0);
  const found = q ? almanac.search(q, { limit: 8 }) : [];
  const body = html`${css()}${tabs(BRAND_TABS, req.path)}
    ${pageHead({ title: 'Almanac', lead: 'What Vetto knows about the brand, as short cards in six chapters. Each card is made from what the team and Vetto already saved, and says where it comes from. Vetto reads it before it asks you anything.' })}
    <form method="get" action="/core/almanac" class="tf-veto">
      <label class="tf-why"><span>Find a card</span><input name="q" value="${q}" maxlength="200" placeholder="e.g. price, reviews, humour" autocomplete="off"></label>
      <button type="submit" class="small">Find</button>
    </form>
    ${q ? html`<div class="card tf-rows"><h3>${found.length ? `${found.length} ${found.length === 1 ? 'card answers' : 'cards answer'} “${q}”` : `No card answers “${q}” yet`}</h3>
      ${found.map(c => cardView(c, true))}</div>` : ''}
    <p class="small muted">${total} ${total === 1 ? 'card' : 'cards'}.</p>
    <ol class="card tf-rows">${chapters.map((c, i) => html`<li class="tf-row ${c.cards.length ? '' : 'is-empty'}" id="ch-${c.key}">
      <details ${c.cards.length && i === 0 && !q ? raw('open') : ''}><summary class="tf-line"><span class="tf-n">${i + 1}</span>
        <span class="tf-h"><b>${c.label}</b><span class="meta">${c.cards.length} ${c.cards.length === 1 ? 'card' : 'cards'}</span></span>
        <span class="tf-sum">${c.about}</span></summary>
        <div class="tf-open">${c.cards.length ? c.cards.map(x => cardView(x)) : html`<p class="small muted">Nothing here yet. ${c.fill}</p>`}</div>
      </details></li>`)}</ol>`;
  res.send(page(req, 'Almanac', body));
});
