// The learning jobs' own storage: the per-brand gate (brand_settings learning_mode, off by default), the daily snapshot
// of what was learned, proposals that wait for a yes, and the ranking prompt's competing versions. Every read is the
// current brand's (B()), and settings never fall back to the global table, so brand 1 stays off unless set for it.
import { one, all, run, json, tx } from '../db.js';
import { B } from '../brand-context.js';
import * as ledger from '../ledger.js';
import * as precedents from '../precedents.js';

const PARTS = ['memory', 'items', 'rubric', 'taste', 'results', 'report', 'replay'];
const TEXT_PARTS = new Set(['memory']);

export const setting = (key) => one('SELECT value FROM brand_settings WHERE brand_id = ? AND key = ?', B(), key)?.value ?? null;
export const setSetting = (key, value) => run('INSERT INTO brand_settings (brand_id, key, value) VALUES (?, ?, ?) ON CONFLICT(brand_id, key) DO UPDATE SET value = excluded.value',
  B(), key, value == null ? null : String(value));

export const learningOn = () => setting('learning_mode') === 'on';
export const setLearning = (on) => setSetting('learning_mode', on ? 'on' : 'off');

const parseSnap = (r) => r ? { ...r, ...Object.fromEntries(PARTS.map(k => [k, TEXT_PARTS.has(k) ? r[k] : json(r[k], {})])) } : null;

export const snapshot = (day) => parseSnap(day
  ? one('SELECT * FROM learning_snapshots WHERE brand_id = ? AND day = ?', B(), day)
  : one('SELECT * FROM learning_snapshots WHERE brand_id = ? ORDER BY day DESC LIMIT 1', B()));
export const snapshotOnOrBefore = (day) => parseSnap(one('SELECT * FROM learning_snapshots WHERE brand_id = ? AND day <= ? ORDER BY day DESC LIMIT 1', B(), day));

// Upsert: only the given parts change, the rest of the day's row stays.
export function saveSnapshot(day, parts = {}) {
  const keys = PARTS.filter(k => parts[k] !== undefined);
  const vals = keys.map(k => TEXT_PARTS.has(k) ? String(parts[k] ?? '') : JSON.stringify(parts[k] ?? {}));
  tx(() => {
    run('INSERT INTO learning_snapshots (brand_id, day) VALUES (?, ?) ON CONFLICT(brand_id, day) DO NOTHING', B(), day);
    keys.forEach((k, i) => run(`UPDATE learning_snapshots SET ${k} = ? WHERE brand_id = ? AND day = ?`, vals[i], B(), day));
  });
}

const parseProp = (r) => r ? { ...r, evidence: json(r.evidence, {}) } : null;

// null when a proposal with this dedupe key already exists for the brand.
export function addProposal({ kind, title = '', body = '', evidence = {}, ref = '', dedupeKey = null }) {
  const r = run(`INSERT INTO learning_proposals (brand_id, kind, title, body, evidence, ref, dedupe_key) VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(brand_id, dedupe_key) DO NOTHING`, B(), kind, title, body, JSON.stringify(evidence ?? {}), String(ref ?? ''), dedupeKey);
  return r.changes ? Number(r.lastInsertRowid) : null;
}
export const proposal = (id) => parseProp(one('SELECT * FROM learning_proposals WHERE brand_id = ? AND id = ?', B(), Number(id)));
export const proposals = ({ status = null, kind = null } = {}) =>
  all(`SELECT * FROM learning_proposals WHERE brand_id = ?${status ? ' AND status = ?' : ''}${kind ? ' AND kind = ?' : ''} ORDER BY id`,
    B(), ...[status, kind].filter(Boolean)).map(parseProp);
export function decideProposal(id, status, userId = null) {
  run(`UPDATE learning_proposals SET status = ?, decided_by = ?, decided_at = CURRENT_TIMESTAMP WHERE brand_id = ? AND id = ? AND status = 'pending'`,
    status, userId, B(), Number(id));
  return proposal(id);
}

export const prompts = (task = 'rank') => all('SELECT * FROM learning_prompts WHERE brand_id = ? AND task = ? ORDER BY id', B(), task);
export const addPrompt = ({ task = 'rank', label = '', text = '', status = 'challenger' }) =>
  Number(run('INSERT INTO learning_prompts (brand_id, task, label, text, status) VALUES (?, ?, ?, ?, ?)', B(), task, label, text, status).lastInsertRowid);
export const setPromptStatus = (id, status) => run('UPDATE learning_prompts SET status = ? WHERE brand_id = ? AND id = ?', status, B(), Number(id));
// The version that ranks (the newest champion) and the one tried on the replay (the newest challenger), or null.
export const champion = (task = 'rank') => one(`SELECT * FROM learning_prompts WHERE brand_id = ? AND task = ? AND status = 'champion' ORDER BY id DESC LIMIT 1`, B(), task) || null;
export const challenger = (task = 'rank') => one(`SELECT * FROM learning_prompts WHERE brand_id = ? AND task = ? AND status = 'challenger' ORDER BY id DESC LIMIT 1`, B(), task) || null;

// What approving a proposal does, by kind. The route calls APPLY[kind](proposal, userId) after the yes is stored.
export const APPLY = {};
// The challenger (proposal.ref, the brand's own) becomes the champion; the champion before it is retired.
APPLY.prompt_swap = (p) => {
  const next = one(`SELECT * FROM learning_prompts WHERE brand_id = ? AND id = ? AND status = 'challenger'`, B(), Number(p.ref));
  if (!next) return;
  tx(() => {
    run(`UPDATE learning_prompts SET status = 'retired' WHERE brand_id = ? AND task = ? AND status = 'champion'`, B(), next.task);
    run(`UPDATE learning_prompts SET status = 'champion' WHERE brand_id = ? AND id = ?`, B(), next.id);
  });
};
// A lesson's yes (lessons.js; ref "<dimension>:<label>"): the precedent, with the lesson as its note, strong, or didn't
// work when the proposal says so.
APPLY.precedent = (p, userId = p.decided_by ?? null) => {
  const [kind, ...rest] = String(p.ref || '').split(':');
  const value = rest.join(':');
  if (!kind || !value) return;
  const { precedents: [id] } = precedents.record({ kind, value, source: 'result', note: p.body || '', description: p.body || '', userId });
  precedents.setStrength(id, p.evidence?.strength === 'didnt_work' ? 'didnt_work' : 'strong', userId);
};

// The autonomy level moves to proposal.ref (lib/learning/autonomy.js proposes one level up at a time).
APPLY.autonomy = (p) => { if (['L0', 'L1', 'L2'].includes(p?.ref)) setSetting('autonomy_level', p.ref); };

// Every ledger event matching the filter (lib/ledger.js events(), paged past its 1000-row limit), oldest first.
export function eventsAll(filter = {}) {
  const out = [];
  for (let afterId = 0; ;) {
    const page = ledger.events({ ...filter, afterId, limit: 1000 });
    out.push(...page);
    if (page.length < 1000) return out;
    afterId = page.at(-1).id;
  }
}
