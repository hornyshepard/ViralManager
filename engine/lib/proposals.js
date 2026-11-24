// Proposals for the Brand brain (5 Oct 2026: the brand is found over time, and people decide). The system proposes a
// change to one precedent (a brand brain entry), or a new one; a person uses it, edits it in the entry's form, or
// dismisses it. Nothing reaches the brand brain without that click, and a used proposal is "to confirm" (an experiment):
// only a person's own edit makes an entry a strong precedent. How each one was decided (decided_how: use, edit, dismiss)
// is the team's reaction, shown with the entry as evidence (lib/precedents.js). Proposals came from the audit of 5 Oct
// 2026 (system/BRAND-BRAIN-PROPOSAL.json, loaded on the live brand brain) and come from the team's own choices
// (lib/decisions.js, one Claude call a person starts).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { ROOT, modes } from './config.js';
import { db, one, all, run, tx, snapshotBrand, addColumn } from './db.js';
import { B } from './brand-context.js';
import * as claude from './claude.js';
import * as trace from './trace.js';
import { teamChoices } from './decisions.js';
import * as taste from './taste.js';
import * as ledger from './ledger.js';

db.exec(`CREATE TABLE IF NOT EXISTS brand_proposals (
  id INTEGER PRIMARY KEY, rule_id INTEGER, section TEXT NOT NULL DEFAULT '', text TEXT NOT NULL DEFAULT '',
  yes_example TEXT NOT NULL DEFAULT '', no_example TEXT NOT NULL DEFAULT '', why TEXT, evidence TEXT, source TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending', created_at TEXT DEFAULT CURRENT_TIMESTAMP, decided_by INTEGER, decided_at TEXT
)`);
// How a person decided it: 'use' (as proposed), 'edit' (their own words, saved in the entry's form) or 'dismiss'.
addColumn('brand_proposals', 'decided_how', 'TEXT');
// What it changes: the entry (NULL) or its short summary for the page ('summary', Option B, 8 Oct 2026). A summary is
// display only: brand_rules.summary never reaches a prompt (db.brandText reads the full text) or a version, and
// summary_of keeps a fingerprint of the text it summed up, so the page can say when the text changed after it.
addColumn('brand_proposals', 'kind', 'TEXT');
addColumn('brand_rules', 'summary', 'TEXT');
addColumn('brand_rules', 'summary_of', 'TEXT');
export const SUMMARY_MAX = 20; // words
export const SUMMARIES_FILE = path.resolve(ROOT, '..', 'system', 'BRAND-BRAIN-SUMMARIES.json');
export const textSig = s => crypto.createHash('sha1').update(String(s ?? '').replace(/\s+/g, ' ').trim()).digest('hex').slice(0, 12);
const wordCount = s => String(s ?? '').trim().split(/\s+/).filter(Boolean).length;

export const AUDIT_SOURCE = 'audit, 5 Oct 2026';
export const LEARNED_SOURCE = 'learned from your choices';
export const AUDIT_FILE = path.resolve(ROOT, '..', 'system', 'BRAND-BRAIN-PROPOSAL.json');
export const SUGGEST_MAX = claude.SUGGEST_MAX;
const MAX = 2000; // the Save route's limit for the text and each example
const clean = (v, n = MAX) => String(v ?? '').replace(/\r\n/g, '\n').trim().slice(0, n);
const log = (...a) => console.log('[proposals]', ...a);

// One proposal for a rule (ruleId) or for a new section (section only). Returns its id.
// kind 'summary': a short line for the page (text only, 20 words or fewer), for an entry that exists.
export function propose({ ruleId = null, section = '', text = '', yes = '', no = '', why = '', evidence = '', source, kind = null }) {
  const rule = ruleId ? one('SELECT id, section FROM brand_rules WHERE id = ? AND brand_id = ?', Number(ruleId), B()) : null;
  if (ruleId && !rule) throw new Error('This rule does not exist.');
  const name = rule?.section || clean(section, 120);
  if (!name) throw new Error('A proposal needs a rule or a section.');
  const [t, y, n] = [clean(text), clean(yes), clean(no)];
  if (!t && !y && !n) throw new Error('A proposal needs a text or an example.');
  if (!clean(source, 80)) throw new Error('Say where the proposal comes from.');
  if (kind && kind !== 'summary') throw new Error('A proposal changes an entry or its summary.');
  if (kind === 'summary' && (!rule || !t || y || n)) throw new Error('A summary is a text for an entry that exists.');
  if (kind === 'summary' && wordCount(t) > SUMMARY_MAX) throw new Error(`A summary has ${SUMMARY_MAX} words or fewer.`);
  return Number(run(`INSERT INTO brand_proposals (brand_id, rule_id, section, text, yes_example, no_example, why, evidence, source, kind) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    B(), rule?.id ?? null, name, t, y, n, clean(why, 1000), clean(evidence, 1000), clean(source, 80), kind).lastInsertRowid);
}

export const get = id => one('SELECT * FROM brand_proposals WHERE id = ? AND brand_id = ?', Number(id), B());
export const pending = () => all(`SELECT * FROM brand_proposals WHERE brand_id = ? AND status = 'pending' ORDER BY id`, B());
// The pending proposals by rule id; a new section's proposals are under null.
export const pendingByRule = () => Map.groupBy(pending(), p => p.rule_id);
export const recent = (limit = 10) => all(`SELECT * FROM brand_proposals WHERE brand_id = ? AND status != 'pending' AND kind IS NULL ORDER BY decided_at DESC, id DESC LIMIT ?`, B(), limit);

function open(id) {
  const p = get(id);
  if (!p) throw new Error('This proposal does not exist.');
  if (p.status !== 'pending') throw new Error(`This proposal was already ${p.status === 'used' ? 'used' : 'dismissed'}.`);
  return p;
}

// "Use": the proposal goes into its entry (an empty text or example keeps the entry's own), as "to confirm" (an
// experiment), and the brand brain gets a new version, as Save does. A proposal for a new section adds it at the end.
export function use(id, userId = null) {
  const out = tx(() => {
    const p = open(id);
    if ([p.text, p.yes_example, p.no_example].some(v => v.includes('[demo]'))) throw new Error('Demo text never goes into the brand brain.');
    // A summary goes on the page only: the entry, its strength and the versions stay as they are.
    if (p.kind === 'summary') {
      const rule = one('SELECT * FROM brand_rules WHERE id = ? AND brand_id = ?', p.rule_id, B());
      if (!rule) throw new Error('Its rule was removed. Dismiss it.');
      setSummary(rule.id, p.text);
      run(`UPDATE brand_proposals SET status = 'used', decided_how = 'use', decided_by = ?, decided_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?`, userId, p.id, B());
      return { ruleId: rule.id, version: null, kind: 'summary' };
    }
    let ruleId = p.rule_id;
    const rule = ruleId ? one('SELECT * FROM brand_rules WHERE id = ? AND brand_id = ?', ruleId, B()) : null;
    if (ruleId && !rule) throw new Error('Its rule was removed. Dismiss it.');
    if (rule) {
      run(`UPDATE brand_rules SET rule = ?, yes_example = ?, no_example = ?, status = 'to confirm' WHERE id = ? AND brand_id = ?`,
        p.text || rule.rule, p.yes_example || rule.yes_example, p.no_example || rule.no_example, rule.id, B());
    } else {
      const pos = one('SELECT COALESCE(MAX(position), 0) + 1 AS p FROM brand_rules WHERE brand_id = ?', B()).p;
      ruleId = Number(run(`INSERT INTO brand_rules (brand_id, position, section, rule, yes_example, no_example, status) VALUES (?, ?, ?, ?, ?, ?, 'to confirm')`,
        B(), pos, p.section, p.text, p.yes_example, p.no_example).lastInsertRowid);
    }
    run(`UPDATE brand_proposals SET status = 'used', decided_how = 'use', rule_id = ?, decided_by = ?, decided_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?`, ruleId, userId, p.id, B());
    return { ruleId, version: snapshotBrand(userId) };
  });
  ledger.record({ userId }, { kind: 'decide', action: 'keep', subject: { type: 'proposal', id: Number(id) }, dedupeKey: `brand_proposals:${Number(id)}:use`,
    payload: { what: proposalWhat(get(id)), verdict_label: 'used', taste_kind: 'brand_proposal' } });
  return out;
}

// A dismissal is a no (lib/taste.js): it is recorded there too, so its optional why can follow. Returns that row's id.
// The ledger's veto comes from that taste row (taste.record), so it is recorded once.
export function dismiss(id, userId = null, reason = '') {
  const p = open(id);
  run(`UPDATE brand_proposals SET status = 'dismissed', decided_how = 'dismiss', decided_by = ?, decided_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?`, userId, p.id, B());
  return taste.record({ kind: 'brand_proposal', refId: p.id, reason, userId, what: proposalWhat(p) });
}
// A proposal in a few words: its section and the start of what it says.
export const proposalWhat = p => `${p.section}: ${String(p.text || p.yes_example || p.no_example || '').replace(/\s+/g, ' ').trim()}`;

// An entry's summary for the page, set by a person (Use, or their own words in the entry's form); empty removes it.
export function setSummary(ruleId, text) {
  const rule = one('SELECT rule FROM brand_rules WHERE id = ? AND brand_id = ?', Number(ruleId), B());
  if (!rule) throw new Error('This rule does not exist.');
  const t = clean(text, 400);
  if (wordCount(t) > SUMMARY_MAX) throw new Error(`A summary has ${SUMMARY_MAX} words or fewer.`);
  run('UPDATE brand_rules SET summary = ?, summary_of = ? WHERE id = ? AND brand_id = ?', t || null, t ? textSig(rule.rule) : null, Number(ruleId), B());
}
// A summary is out of date once its entry's text changed after it was set.
export const summaryStale = r => Boolean(r?.summary && r.summary_of && r.summary_of !== textSig(r.rule));

// After "Edit", a person saved the entry's form with the proposal's words in it: the proposal is used, by their edit.
// The edit goes to the taste log with before (the proposal's words) and after (what the entry says now). ruleId: the
// entry saved, when the proposal had none (a new section).
const PARTS = [['text', 'rule'], ['yes_example', 'yes_example'], ['no_example', 'no_example']];
export function editedIn(id, userId = null, ruleId = null) {
  const p = get(id);
  const done = run(`UPDATE brand_proposals SET status = 'used', decided_how = 'edit', decided_by = ?, decided_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ? AND status = 'pending'`, userId, Number(id), B()).changes > 0;
  if (!done || !p) return;
  const rule = one('SELECT * FROM brand_rules WHERE id = ? AND brand_id = ?', Number(p.rule_id || ruleId) || 0, B());
  const [from, to] = PARTS.find(([k]) => p[k]) || PARTS[0];
  taste.record({ kind: 'brand_proposal', refId: p.id, verdict: 'edit', userId, what: proposalWhat(p), before: p[from] || '', after: rule ? rule[to] ?? '' : null });
}

// ---------------------------------------------------------------- the audit of 5 Oct 2026
// Loaded once on the live brand brain (5 Oct 2026). Its button is gone (7 Oct 2026): the audit was FeedMe's, for that
// day, and a fresh database stays empty. loadAudit stays for code that needs it (the tests). A row matches its entry by
// id and section, or by section; rows that match nothing are skipped.
export const auditLoaded = () => Boolean(one('SELECT id FROM brand_proposals WHERE brand_id = ? AND source = ? LIMIT 1', B(), AUDIT_SOURCE));

export function loadAudit(file = AUDIT_FILE) {
  if (auditLoaded()) return { added: 0, skipped: 0, already: true };
  const rows = JSON.parse(fs.readFileSync(file, 'utf8')).rows || [];
  let added = 0, skipped = 0;
  tx(() => {
    for (const r of rows) {
      const rule = one('SELECT * FROM brand_rules WHERE id = ? AND brand_id = ? AND section = ?', Number(r.id), B(), String(r.section))
        || one('SELECT * FROM brand_rules WHERE brand_id = ? AND section = ? ORDER BY position LIMIT 1', B(), String(r.section));
      const text = r.rule == null || r.rule === rule?.rule ? '' : r.rule;
      const yes = r.yes && r.yes !== rule?.yes_example ? r.yes : '';
      const no = r.no && r.no !== rule?.no_example ? r.no : '';
      if (!rule || (!text && !yes && !no)) { skipped++; continue; }
      const why = [r.note, r.guess && `A guess: ${r.guess}`, r.needs && `Still open: ${r.needs}`].filter(Boolean).join(' ');
      propose({ ruleId: rule.id, text, yes, no, why, evidence: `From the Brand deck and the facts confirmed on 4 and 5 Oct 2026. Confidence: ${r.confidence || 'not given'}.`, source: AUDIT_SOURCE });
      added++;
    }
  });
  return { added, skipped, already: false };
}

// ---------------------------------------------------------------- "Suggest updates from our choices"
// One Claude call (claude.suggestBrandUpdates) on the rulebook and what the team chose (decisions.teamChoices).
// Up to five proposals, each with its evidence. A person starts it and sees the cost first: nothing runs by itself.
export const SUGGEST_COST = 'about $0.05';
// Per brand: one brand's run never blocks or shows in another's.
const jobs = new Map();  // brand id → the running call, one at a time
const lasts = new Map(); // brand id → { status, error, added, at } of the last run, until the next restart
export const suggestState = () => ({ running: jobs.has(B()), last: lasts.get(B()) ?? null });

export function startSuggest(userId = null) {
  const brand = B();
  if (jobs.has(brand)) throw new Error('Claude is already reading your choices.');
  const choices = teamChoices({ limit: 6 });
  if (!choices) throw new Error('No choices to learn from yet. Develop, post or judge a few pieces first.');
  const job = suggest(choices, userId).finally(() => { jobs.delete(brand); });
  jobs.set(brand, job);
  return job;
}

export async function suggest(choices = teamChoices({ limit: 6 }), userId = null) {
  try {
    const rules = all('SELECT id, section, rule, yes_example, no_example, status FROM brand_rules WHERE brand_id = ? ORDER BY position', B());
    // A dismissal's why (lib/taste.js), when they gave one: the evidence of what they did not want.
    const decided = recent(12).map(p => ({ section: p.section, text: p.text || p.yes_example || p.no_example, status: p.status,
      why: p.status === 'dismissed' ? taste.reasonOf('brand_proposal', p.id) : '' }));
    const out = await trace.context({ task: 'brand_suggest', ref_id: null }, () => claude.suggestBrandUpdates({ rules, teamChoices: choices, decided }));
    const ids = new Set(rules.map(r => r.id));
    let added = 0;
    for (const s of out.slice(0, SUGGEST_MAX)) {
      try {
        propose({ ruleId: ids.has(s.rule_id) ? s.rule_id : null, section: s.section, text: s.text, yes: s.yes, no: s.no, why: s.why,
          evidence: s.evidence, source: LEARNED_SOURCE });
        added++;
      } catch (e) { log('skipped a suggestion:', e.message); }
    }
    lasts.set(B(), { status: 'done', added, at: new Date().toISOString(), mode: modes.claude });
    return added;
  } catch (e) {
    log('suggest', e.message);
    lasts.set(B(), { status: 'error', error: String(e.message).slice(0, 300), at: new Date().toISOString() });
    return 0;
  }
}
