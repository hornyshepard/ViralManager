// Ledger capture of generation cost and provenance (lib/trace.js record -> cost/generation). No network, nothing paid.
import './as-feedme.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-ledger-prov-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '' });

await import('../server.js');
const { db } = await import('../lib/db.js');
const trace = await import('../lib/trace.js');
const ledger = await import('../lib/ledger.js');
const { withBrand, runWithoutBrand } = await import('../lib/brand-context.js');
const mkBrand = (slug) => Number(db.prepare(`INSERT INTO brands (slug, name, timezone, onboarded_at) VALUES (?, ?, 'UTC', CURRENT_TIMESTAMP)`).run(slug, slug).lastInsertRowid);

test('a generation records cost with model, usd, tokens and generation_id, and no prompt or response text', () => {
  const T = mkBrand('provbrand');
  withBrand(T, () => {
    const id = trace.context({ ref_id: 7 }, () => trace.record({ task: 'judge', model: 'claude-sonnet-5-5', usage: { input_tokens: 1000, output_tokens: 500 },
      ms: 1200, stop_reason: 'end_turn', prompt: 'SECRET PROMPT', response: 'RESP' }));
    const ev = ledger.events({ kind: 'cost', action: 'generation' });
    assert.equal(ev.length, 1);
    assert.equal(ev[0].subject_type, 'generation'); assert.equal(ev[0].subject_id, String(id));
    assert.equal(ev[0].actor_type, 'vetto');
    const p = ev[0].payload;
    assert.equal(p.task, 'judge'); assert.equal(p.ref_id, 7); assert.equal(p.model, 'claude-sonnet-5-5');
    assert.equal(p.usage.input, 1000); assert.equal(p.usage.output, 500); assert.equal(p.ms, 1200); assert.equal(p.stop_reason, 'end_turn');
    assert.equal(p.generation_id, id); assert.ok(p.usd > 0);
    const json = JSON.stringify(ev[0]);
    assert.ok(!json.includes('SECRET PROMPT') && !json.includes('RESP'));
  });
});

test('a generation with no brand (brand_id null) records nothing and does not throw', () => {
  const before = db.prepare('SELECT COUNT(*) n FROM learning_events').get().n;
  let id;
  assert.doesNotThrow(() => { id = runWithoutBrand(() => trace.record({ task: 'judge', model: 'claude-sonnet-5-5', usage: {} })); });
  assert.ok(id);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM learning_events').get().n, before);
});

test('ledger.generationsFor(task, refId) returns the ids just written', () => {
  const T = mkBrand('provbrand2');
  withBrand(T, () => {
    const mk = () => trace.context({ ref_id: 42 }, () => trace.record({ task: 'remix', model: 'claude-sonnet-5-5', usage: {} }));
    const a = mk(), b = mk();
    assert.deepEqual(ledger.generationsFor('remix', 42), [b, a]);
  });
});
