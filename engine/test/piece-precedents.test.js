// The precedents a finished piece records (lib/production.js recordPrecedents, through vetto-brand's lib/precedents.js
// recordPiece): its text look and font, branding, recipe and format, next to the voice read from its words. Recording
// again replaces, so a new render never counts twice. Hypit is a fake that hands back a small MP4; nothing is paid.
import './as-feedme.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-piece-precedents-'));
const hypitDir = path.join(dir, 'hypit');
fs.mkdirSync(hypitDir, { recursive: true });
fs.writeFileSync(path.join(hypitDir, 'hypit.runtime.json'), 'x');
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: hypitDir });

const clip = path.join(dir, 'clip.mp4');
execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=360x640:rate=30', '-t', '2', '-pix_fmt', 'yuv420p', clip]);

const production = await import('../lib/production.js');
await import('../lib/carousel.js'); // its columns (slides, frame)
const { run, all } = await import('../lib/db.js');
const UPLOADS = (await import('../lib/brand-files.js')).uploadDir(1);   // brand 1's uploads (lib/brand-files.js)
production.setRunner({
  available: () => true,
  build: async ({ onBuild }) => { onBuild('bld_p'); return 'bld_p'; },
  get: async ({ to }) => { fs.copyFileSync(clip, to); return to; },
  status: async () => ({ done: true, outcome: 'complete' }),
});

const evidence = id => Object.fromEntries(all(`SELECT p.kind, p.value, e.source FROM precedent_evidence e JOIN precedents p ON p.id = e.precedent_id
  WHERE e.production_id = ? ORDER BY p.kind`, id).map(r => [r.kind, `${r.value} (${r.source})`]));

test('a finished video records its look, font, branding, recipe and format with its voice; a new render replaces them', async () => {
  fs.copyFileSync(clip, path.join(UPLOADS, 'orig.mp4'));
  const overlay = { title: 'O', duration: 2, beats: [{ start: 0.2, end: 1.8, text: 'pov: the group chat says anything' }], cta: '', caption: '' };
  const id = Number(run(`INSERT INTO productions (brand_id, kind, status, upload, upload_kind, upload_source, upload_meta, overlay, duration, branding, outputs)
    VALUES (1, 'upload', 'done', 'orig.mp4', 'video', 'original', ?, ?, 2, 'human', '[]')`, JSON.stringify({ width: 360, height: 640, duration: 2, audio: false }), JSON.stringify(overlay)).lastInsertRowid);
  await production.restyle(id);
  assert.equal(production.get(id).status, 'done');
  assert.deepEqual(evidence(id), {
    branding: 'human (team choice)', casing: 'lowercase (pieces)', font: 'TikTok Sans (pieces)', format: 'video 9:16 (team choice)',
    hook_length: '5-8 words (pieces)', look: 'tiktok-classic (pieces)', recipe: 'meme-on-original (team choice)',
  }, 'the default look is what Vetto read; the route and the branding are the team\'s');

  // The team picks a look: the next render records it as their choice, in place of the default, once.
  run(`UPDATE productions SET look = 'grwm-serif-shadow' WHERE id = ?`, id);
  await production.restyle(id);
  const after = evidence(id);
  assert.equal(after.look, 'grwm-serif-shadow (team choice)');
  assert.match(after.font, /\(team choice\)$/);
  assert.equal(all(`SELECT COUNT(*) n FROM precedent_evidence e JOIN precedents p ON p.id = e.precedent_id WHERE e.production_id = ? AND p.kind = 'look'`, id)[0].n, 1, 'one look per piece');
});

test('carousels, statics, AI videos and variants have their own recipe and format; an unfinished piece records nothing', () => {
  const carousel = Number(run(`INSERT INTO productions (brand_id, kind, status, title, slides, frame, outputs) VALUES (1, 'carousel', 'done', 'C', ?, '9:16', '[]')`, JSON.stringify([{ text: 'one' }])).lastInsertRowid);
  production.recordPrecedents(carousel);
  assert.equal(evidence(carousel).recipe, 'carousel (team choice)');
  assert.equal(evidence(carousel).format, 'carousel 9:16 (team choice)');
  assert.equal(evidence(carousel).branding, 'light (pieces)', 'no level set: light, the default, read by Vetto');

  const ai = { kind: 'generate' };
  assert.equal(production.recipeOf(ai), 'ai-video');
  assert.equal(production.recipeOf({ kind: 'generate', ad_set_id: 3 }), 'ad-video');
  assert.equal(production.recipeOf({ kind: 'static', design: JSON.stringify({ words: { voucher: 10 } }) }), 'voucher');
  assert.equal(production.recipeOf({ kind: 'upload', upload_kind: 'photo' }), 'team-footage');
  const parent = Number(run(`INSERT INTO productions (brand_id, kind, status, upload_source, outputs) VALUES (1, 'upload', 'done', 'original', '[]')`).lastInsertRowid);
  assert.equal(production.recipeOf({ kind: 'variant', parent_id: parent }), 'meme-on-original', 'a variant keeps its parent\'s recipe');

  const draft = Number(run(`INSERT INTO productions (brand_id, kind, status, outputs) VALUES (1, 'generate', 'draft', '[]')`).lastInsertRowid);
  assert.equal(production.recordPrecedents(draft), null);
  assert.deepEqual(evidence(draft), {});

  // The pieces finished before this: recorded once by hand; a dry run only counts.
  const dry = production.recordAllPrecedents({ dryRun: true });
  assert.deepEqual(dry, { pieces: 3, recipes: { 'meme-on-original': 2, carousel: 1 } });
  assert.deepEqual(evidence(parent), {}, 'a dry run records nothing');
  production.recordAllPrecedents();
  assert.equal(evidence(parent).recipe, 'meme-on-original (team choice)');
});
