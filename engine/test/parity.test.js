// The parity list (tools/parity.mjs): it must read the code right, or the page lies about what Claude can do.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const { appActions, mcpTools, parity, page } = await import('../../tools/parity.mjs');
const { TWINS } = await import('../lib/step-words.js');

const apiRoutes = new Set([...fs.readFileSync(new URL('../routes/api.js', import.meta.url), 'utf8')
  .matchAll(/apiRouter\.(get|post)\('([^']+)'/g)].map(m => `${m[1].toUpperCase()} ${m[2]}`.replace(/:\w+/g, ':p')));

test('every MCP tool that calls the API names a route the API has', () => {
  const tools = mcpTools();
  assert.ok(tools.length >= 39);
  for (const t of tools) for (const c of t.calls) assert.ok(apiRoutes.has(c), `${t.tool} calls ${c}, which /api/v1 does not have`);
});

test('every app ↔ API pair names a real app action and a real API route', () => {
  const app = new Set(appActions().map(a => `${a.method} ${a.route}`));
  for (const [a, api] of Object.entries(TWINS)) {
    assert.ok(app.has(a), `${a} is not an app action`);
    assert.ok(apiRoutes.has(api.replace(/:\w+/g, ':p')), `${api} is not an API route`);
  }
});

test('the list: every action has a space and a plain sentence; the pairs come out as done by a tool', () => {
  const p = parity();
  assert.equal(p.totals.actions, p.totals.tool + p.totals.api_only + p.totals.missing + p.totals.not_for_claude);
  for (const a of p.actions) {
    assert.notEqual(a.space, 'Other', `${a.route} has no space`);
    assert.doesNotMatch(a.says, /›/, `${a.route} says "${a.says}"`);
  }
  const decide = p.actions.find(a => a.route === '/core/test/:stage/decide');
  assert.deepEqual([decide.claude, decide.tools], ['tool', ['vetto_decide']]);
  assert.ok(p.actions.some(a => a.route.includes('/more-brand') && a.route.startsWith('/concepts')), 'routes made by a helper are found');
  // phases 4 and 5 (the audit of 8 Dec 2026): a checkpoint, a post, the talk and its pick are done from Claude too, in the same words
  const of = route => p.actions.find(a => a.route === route);
  assert.deepEqual([of('/to-post/checkpoints').tools, of('/to-post/checkpoints').says], [['vetto_checkpoint'], 'Entered a post\'s numbers at a checkpoint']);
  assert.deepEqual([of('/to-post/:id/posted').tools, of('/to-post/:id/posted').says], [['vetto_piece_post'], 'Recorded a post of a piece']);
  assert.deepEqual([of('/flows/talk/:id/say').tools, of('/flows/talk/:id/pick').tools], [['vetto_talk'], ['vetto_pick_way']]);
  assert.equal(of('/flows/talk/:id/pick').says, 'Picked a way, and Vetto drew its plan');
  // Start 8: a drawn plan is changed, run and answered from Claude too, in the same words as on Start (PLAN.md 3.6, C83)
  assert.deepEqual([of('/flows/api/:id/save').tools, of('/flows/api/:id/change').tools, of('/flows/api/:id/start').tools, of('/flows/api/:id/answer').tools],
    [['vetto_plan_edit'], ['vetto_plan_change'], ['vetto_plan_run'], ['vetto_plan_answer']]);
  assert.equal(of('/flows/api/:id/change').says, 'Changed a plan in words');
  assert.match(page(p), /Ce poate face Claude/);
});
