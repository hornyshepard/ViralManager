import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const { createApp } = await import('../server.js');
const health = await import('../lib/health.js');
const jobs = await import('../lib/jobs.js');

let server, base;
before(async () => { server = createApp().listen(0); await new Promise(r => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}`; });
after(() => server.close());

test('/health answers without a login and is idle when nothing runs', async () => {
  const res = await fetch(base + '/health', { redirect: 'manual' });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.ok, true);
  assert.equal(body.jobs, 0);
  assert.equal(body.productions, 0);
});

test('a background job keeps the engine busy until it ends', async () => {
  let done;
  const p = jobs.spawn(new Promise(r => { done = r; }));
  assert.equal(health.status().busy, true);
  assert.equal(health.status().jobs, 1);
  done();
  await p;
  assert.equal(health.status().jobs, 0);
});

test('children counts the processes whose parent is this one, reading /proc', () => {
  const proc = fs.mkdtempSync(path.join(os.tmpdir(), 'proc-'));
  const add = (pid, stat) => { fs.mkdirSync(path.join(proc, pid)); fs.writeFileSync(path.join(proc, pid, 'stat'), stat); };
  add('10', '10 (node) S 1 10 10');
  add('11', '11 (ffmpeg -i a b) S 10 11 11');   // a name with spaces and a ")"-free tail
  add('12', '12 (hypit) S 10 12 12');
  add('13', '13 (other) S 99 13 13');
  fs.mkdirSync(path.join(proc, 'self'));
  assert.equal(health.children(10, proc), 2);
  assert.equal(health.children(10, path.join(proc, 'missing')), 0);
});
