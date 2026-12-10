// Pull-through (Signal → Coverage, 10 Dec 2026; PR 4 of research/strategy-next/PLAN.md): did the coverage carry the key
// messages the outreach list wrote before anyone was written to (lib/outreach.js)? For each mention and each message of
// its list, the article's three sentences closest to the message are found by embeddings, and a small model reads them
// and says how the message came through (research/strategy-next/pr-coverage.md §3):
//   verbatim    the message's own words are there (score 3)
//   paraphrase  the same claim in other words (score 2)
//   lost        the topic at most (1), or nothing of it (0); the person checks every "lost": the model can miss it
// with the sentence it leaned on, kept as a short quote (never the article). Pull-through = the share of the scored
// mentions that carry at least one key message (verbatim or paraphrase, or found by the person).
// It is paid: Cloudflare Workers AI, the account Vetto already pays through. The estimate is said before the click, the
// person's yes runs it, the brand's monthly cap stops it (lib/spend.js guard), and what it cost counts under that cap.
import { db, one, all, run } from './db.js';
import { B, currentBrand, withBrand } from './brand-context.js';
import * as spend from './spend.js';
import { MENTION, CARRIES, pullThrough } from './coverage.js';

export { pullThrough };
import './outreach.js';

db.exec(`CREATE TABLE IF NOT EXISTS coverage_score_runs (
  id INTEGER PRIMARY KEY, brand_id INTEGER NOT NULL REFERENCES brands(id), items INTEGER NOT NULL, pairs INTEGER NOT NULL,
  estimate_usd REAL NOT NULL, usd REAL, status TEXT NOT NULL DEFAULT 'running', error TEXT, approved_by INTEGER,
  approved_at TEXT DEFAULT CURRENT_TIMESTAMP, finished_at TEXT)`);

// The two models and what they cost, per million tokens, at Cloudflare's published Workers AI rates as read for the
// plan (pr-coverage.md [P36]). Check them on the pricing page before the first real run; the estimate follows them.
export const MODELS = { embed: '@cf/baai/bge-m3', judge: '@cf/meta/llama-3.1-8b-instruct' };
export const RATES = { embed_in: 0.02, judge_in: 0.282, judge_out: 0.827 };
// Tokens a pair costs, for the estimate: the prompt, the message, three sentences and the title in; a short JSON out.
// An article's sentences are embedded once, ~1,500 tokens an article.
const PAIR_IN = 450, PAIR_OUT = 80, ARTICLE_TOKENS = 1500;
const MAX_ITEMS = 200;
export const KINDS = { verbatim: 'verbatim', paraphrase: 'paraphrase', lost: 'lost' };

const fail = (msg, status = 400) => { throw Object.assign(new Error(msg), { status }); };
const money = x => `$${(Math.round(x * 100) / 100).toFixed(2)}`;
const parse = (v, d) => { try { return JSON.parse(v) ?? d; } catch { return d; } };
const tokens = s => Math.ceil(String(s || '').length / 4);

spend.countAlso((key, brandId) => {
  const [when, at] = spend.inMonth('approved_at', key);
  const r = one(`SELECT COALESCE(SUM(CASE WHEN status = 'done' THEN usd ELSE 0 END), 0) AS made,
      COALESCE(SUM(CASE WHEN status = 'running' THEN estimate_usd WHEN status = 'error' THEN COALESCE(usd, estimate_usd) ELSE 0 END), 0) AS charged
    FROM coverage_score_runs WHERE ${when} AND (? IS NULL OR brand_id = ?) /* every brand */`, ...at, ...spend.brandSql(brandId));
  return { made: r.made, charged: r.charged };
});

// The key messages each mention is checked against: those of its outreach list.
const listMessages = (listId, brandId) => {
  const l = listId ? one('SELECT messages FROM outreach_lists WHERE id = ? AND brand_id = ?', listId, brandId) : null;
  return parse(l?.messages, []).map((text, i) => ({ text, main: i === 0 }));
};

// What a run would check now: the mentions with key messages that are not all scored yet.
export function pending(brandId = B()) {
  const items = all(`SELECT * FROM coverage_items WHERE brand_id = ? AND ${MENTION} ORDER BY id DESC LIMIT ?`, brandId, MAX_ITEMS);
  const out = [];
  let noMessages = 0;
  for (const it of items) {
    const msgs = listMessages(it.list_id, brandId);
    if (!msgs.length) { noMessages += 1; continue; }
    const done = new Set(all('SELECT message FROM coverage_scores WHERE brand_id = ? AND item_id = ?', brandId, it.id).map(r => r.message));
    const todo = msgs.filter(m => !done.has(m.text));
    if (todo.length) out.push({ item: it, messages: todo });
  }
  return { todo: out, noMessages };
}

// The estimate, said before the click: "12 articles × 3 messages = 36 checks ≈ $0.01".
export function estimate(brandId = B()) {
  const { todo, noMessages } = pending(brandId);
  const pairs = todo.reduce((s, t) => s + t.messages.length, 0);
  const usd = (pairs * (PAIR_IN * RATES.judge_in + PAIR_OUT * RATES.judge_out) + todo.length * ARTICLE_TOKENS * RATES.embed_in) / 1e6;
  const rounded = Math.max(0.01, Math.ceil(usd * 100) / 100);
  return { items: todo.length, pairs, usd: pairs ? rounded : 0, no_messages: noMessages, models: MODELS,
    text: pairs ? `${todo.length} ${todo.length === 1 ? 'article' : 'articles'}, ${pairs} ${pairs === 1 ? 'check' : 'checks'} against the key messages ≈ ${money(rounded)} on Cloudflare Workers AI` : 'Nothing to check: every mention with key messages is scored.' };
}

// ---- the work ----

// The article's text: its paragraphs, from its own page (free). A page Vetto cannot read (Google News hides the
// article behind its own address) falls back to the title and snippet.
export async function articleText(item, fetchFn) {
  const head = [item.title].filter(Boolean).join('. ');
  if (/^https:\/\/news\.google\.com\//.test(item.url)) return head;
  try {
    const r = await fetchFn(item.url, { headers: { 'user-agent': 'Vetto coverage (+https://vetto.world)', accept: 'text/html' }, signal: AbortSignal.timeout(15000), redirect: 'follow' });
    if (!r.ok) return head;
    const html = (await r.text()).slice(0, 2_000_000);
    const ps = [...html.matchAll(/<p[\s>][\s\S]*?<\/p>/gi)].map(m => m[0].replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&rsquo;/g, "'").replace(/&quot;|&ldquo;|&rdquo;/g, '"').replace(/\s+/g, ' ').trim()).filter(p => p.split(' ').length >= 6);
    return [head, ...ps].join(' ').slice(0, 20000);
  } catch { return head; }
}
export const sentences = text => String(text).split(/(?<=[.!?])\s+(?=[A-Z0-9"“'‘À-Ž])/).map(s => s.trim()).filter(s => s.split(' ').length >= 4).slice(0, 300);
const cos = (a, b) => { let d = 0, x = 0, y = 0; for (let i = 0; i < a.length; i++) { d += a[i] * b[i]; x += a[i] * a[i]; y += b[i] * b[i]; } return d / (Math.sqrt(x * y) || 1); };

// One Workers AI call. ai(model, input) is the tests' stand-in; the real one needs the Cloudflare keys.
export function workersAi(fetchFn = globalThis.fetch) {
  const token = process.env.CLOUDFLARE_API_TOKEN, account = process.env.CLOUDFLARE_ACCOUNT_ID;
  if (!token || !account) return null;
  return async (model, input) => {
    const r = await fetchFn(`https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/${model}`, {
      method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify(input), signal: AbortSignal.timeout(60000) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.success === false) throw new Error(`Workers AI ${model}: ${j.errors?.[0]?.message || r.status}`);
    return j.result;
  };
}

const JUDGE = `You check whether a news article carries a brand's key message. You get the message, the article's title and the article's sentences closest to it.
Answer with JSON only: {"score": 0-3, "kind": "verbatim" | "paraphrase" | "lost", "quote": "one sentence copied exactly from the sentences given, or empty"}.
3 verbatim: the message's own words are there. 2 paraphrase: the same claim in other words. 1 lost: the topic, not the claim. 0 lost: nothing of it.`;
// The model's answer, held to the rules: a known kind matching the score, and a quote that is really in the sentences.
export function readVerdict(raw, given) {
  const txt = typeof raw === 'string' ? raw : raw?.response ?? JSON.stringify(raw ?? '');
  const j = typeof txt === 'object' ? txt : parse(String(txt).match(/\{[\s\S]*\}/)?.[0], null);
  if (!j) return { score: 0, kind: 'lost', quote: null, unread: true };
  const score = Math.max(0, Math.min(3, Math.round(Number(j.score) || 0)));
  const kind = score === 3 ? 'verbatim' : score === 2 ? 'paraphrase' : 'lost';
  const q = String(j.quote || '').trim();
  const quote = q && given.some(s => s.includes(q) || q.includes(s)) ? q.slice(0, 300) : null;
  return { score, kind, quote };
}

// Score what is pending, after the person's yes (confirm: true) on the estimate. Returns the run; the work goes on in
// the background (deps.onRun gets its promise). deps: { ai, fetchFn } are the tests' stand-ins.
export function start({ confirm, userId = null, brandId = B(), deps = {} } = {}) {
  const est = estimate(brandId);
  if (!est.pairs) fail(est.text, 409);
  if (confirm !== true && confirm !== 'true' && confirm !== '1') fail(`This is paid: ${est.text}. Say yes to run it (confirm: true).`, 402);
  const ai = deps.ai || workersAi(deps.fetchFn);
  if (!ai) fail('Scoring needs the Cloudflare keys (CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID) on this server.', 503);
  if (one('SELECT 1 FROM coverage_score_runs WHERE brand_id = ? AND status = \'running\' AND approved_at > datetime(\'now\', \'-1 hour\')', brandId)) fail('A scoring run is already going for this brand.', 409);
  spend.guard('media', est.usd, brandId);
  const id = Number(run('INSERT INTO coverage_score_runs (brand_id, items, pairs, estimate_usd, approved_by) VALUES (?, ?, ?, ?, ?)', brandId, est.items, est.pairs, est.usd, userId).lastInsertRowid);
  const brand = currentBrand() || one('SELECT id, slug, name FROM brands WHERE id = ?', brandId);
  const job = withBrand(brand, () => work(id, brandId, ai, deps.fetchFn || globalThis.fetch));
  deps.onRun?.(job);
  job.catch(() => {});
  return runOut(one('SELECT * FROM coverage_score_runs WHERE id = ? AND brand_id = ?', id, brandId));
}

async function work(runId, brandId, ai, fetchFn) {
  let tin = 0, tout = 0, tembed = 0;
  try {
    for (const { item, messages } of pending(brandId).todo) {
      const sents = sentences(await articleText(item, fetchFn));
      if (!sents.length) sents.push(item.title || item.url);
      const texts = [...messages.map(m => m.text), ...sents];
      tembed += texts.reduce((s, t) => s + tokens(t), 0);
      const vecs = [];
      for (let i = 0; i < texts.length; i += 100) vecs.push(...((await ai(MODELS.embed, { text: texts.slice(i, i + 100) }))?.data || []));
      if (vecs.length !== texts.length) throw new Error('Workers AI gave back fewer embeddings than texts sent.');
      for (const [mi, m] of messages.entries()) {
        const near = sents.map((s, si) => [cos(vecs[mi], vecs[messages.length + si]), s]).sort((a, b) => b[0] - a[0]).slice(0, 3).map(x => x[1]);
        const prompt = `Key message: ${m.text}\nTitle: ${item.title || ''}\nSentences:\n${near.map(s => `- ${s}`).join('\n')}`;
        tin += tokens(JUDGE) + tokens(prompt);
        const raw = await ai(MODELS.judge, { messages: [{ role: 'system', content: JUDGE }, { role: 'user', content: prompt }], max_tokens: 200, temperature: 0 });
        tout += tokens(typeof raw?.response === 'string' ? raw.response : JSON.stringify(raw?.response ?? ''));
        const v = readVerdict(raw, near);
        run(`INSERT INTO coverage_scores (brand_id, item_id, run_id, message, main, score, kind, quote) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(brand_id, item_id, message) DO UPDATE SET run_id = excluded.run_id, score = excluded.score, kind = excluded.kind, quote = excluded.quote, found = NULL`,
        brandId, item.id, runId, m.text, m.main ? 1 : 0, v.score, v.kind, v.quote);
      }
    }
    run('UPDATE coverage_score_runs SET status = \'done\', usd = ?, finished_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?', cost(tin, tout, tembed), runId, brandId);
  } catch (e) {
    run('UPDATE coverage_score_runs SET status = \'error\', error = ?, usd = ?, finished_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?', String(e.message).slice(0, 300), cost(tin, tout, tembed), runId, brandId);
  }
}
const cost = (tin, tout, tembed) => Math.round(((tin * RATES.judge_in + tout * RATES.judge_out + tembed * RATES.embed_in) / 1e6) * 10000) / 10000;

// The person's check on a verdict: found (the message is there after all) or lost (the model was right).
export function check(id, { found } = {}, userId = null, brandId = B()) {
  const s = one('SELECT * FROM coverage_scores WHERE id = ? AND brand_id = ?', Number(id), brandId);
  if (!s) fail('That score is not in Vetto for this brand.', 404);
  const v = found === true || found === 'yes' || found === 'true' || found === '1' ? 'yes' : found === false || found === 'no' || found === 'false' || found === '0' ? 'no' : null;
  if (!v) fail('found: yes (the message is there) or no (it is lost).');
  run('UPDATE coverage_scores SET found = ?, checked_by = ? WHERE id = ? AND brand_id = ?', v, userId, s.id, brandId);
  return scoreOut(one('SELECT * FROM coverage_scores WHERE id = ? AND brand_id = ?', s.id, brandId));
}

// ---- reading it ----

const scoreOut = s => ({ id: s.id, item_id: s.item_id, message: s.message, main: Boolean(s.main), score: s.score, kind: s.kind, quote: s.quote,
  found: s.found, carried: s.found === 'yes' || (!s.found && s.kind !== 'lost'), to_check: s.kind === 'lost' && !s.found });
const runOut = r => r && ({ id: r.id, status: r.status, items: r.items, pairs: r.pairs, estimate_usd: r.estimate_usd, usd: r.usd, error: r.error, approved_at: r.approved_at, finished_at: r.finished_at });

// Per message: how many scored mentions carried it.
export function byMessage(brandId = B()) {
  return all(`SELECT message, MAX(main) AS main, COUNT(*) AS scored, SUM(${CARRIES}) AS carried, SUM(kind = 'lost' AND found IS NULL) AS to_check
    FROM coverage_scores WHERE brand_id = ? GROUP BY message ORDER BY MAX(main) DESC, message`, brandId)
    .map(r => ({ message: r.message, main: Boolean(r.main), scored: r.scored, carried: r.carried, to_check: r.to_check, pct: Math.round((r.carried / r.scored) * 100) }));
}
export const scoresOf = (itemIds, brandId = B()) => (itemIds.length
  ? all(`SELECT * FROM coverage_scores WHERE brand_id = ? AND item_id IN (${itemIds.map(() => '?').join(',')}) ORDER BY main DESC, id`, brandId, ...itemIds).map(scoreOut) : []);
export const lastRun = (brandId = B()) => runOut(one('SELECT * FROM coverage_score_runs WHERE brand_id = ? ORDER BY id DESC LIMIT 1', brandId));

// For the page and the API: the estimate, the last run, the pull-through, per message, and the "lost" to check.
export function summary(brandId = B()) {
  const toCheck = all(`SELECT s.*, i.title, i.url, i.outlet FROM coverage_scores s JOIN coverage_items i ON i.id = s.item_id AND i.brand_id = s.brand_id
    WHERE s.brand_id = ? AND s.kind = 'lost' AND s.found IS NULL ORDER BY s.main DESC, s.id DESC LIMIT 50`, brandId)
    .map(s => ({ ...scoreOut(s), title: s.title, url: s.url, outlet: s.outlet }));
  return { estimate: estimate(brandId), last_run: lastRun(brandId), pull_through: pullThrough({ brandId }), by_message: byMessage(brandId), to_check: toCheck,
    keys: Boolean(process.env.CLOUDFLARE_API_TOKEN && process.env.CLOUDFLARE_ACCOUNT_ID), models: MODELS, rates_per_million: RATES };
}
