import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseSearch, outperformance, cleanTerms, searchTrend, TregError, TREND_TOOL, enabled } from '../lib/trends.js';

const item = (id, extra = {}) => ({
  aweme_info: {
    aweme_id: id, create_time: 1700000000, desc: `desk setup ${id}`, share_url: `https://example.test/v/${id}`, region: 'NL',
    author: { unique_id: `maker${id}`, follower_count: 5000 },
    text_extra: [{ hashtag_name: 'desksetup' }, { hashtag_name: '' }, {}],
    music: { title: 'original sound' }, video: { duration: 15000 },
    statistics: { play_count: 12000, digg_count: 900, comment_count: 40, share_count: 30, collect_count: 70 },
    ...extra,
  },
});

test('parseSearch keeps videos and skips ads', () => {
  const body = { data: { search_item_list: [item('1'), item('2', { is_ads: true }), item('1')] } };
  assert.deepEqual(parseSearch(body).map(x => x.id), ['1']);
  const v = parseSearch({ data: { search_item_list: [item('1'), item('2', { is_ads: true }), item('1'), item('3')] } });
  assert.deepEqual(v.map(x => x.id), ['1', '3']);
  assert.deepEqual(v[0], {
    id: '1', author: 'maker1', followers: 5000, desc: 'desk setup 1', hashtags: ['desksetup'], music: 'original sound', duration: 15000,
    created_at: 1700000000, share_url: 'https://example.test/v/1', region: 'NL', plays: 12000, likes: 900, comments: 40, shares: 30, saves: 70,
  });
  assert.deepEqual(parseSearch({}), []);
});

test('outperformance', () => {
  const now = 1700000000;
  assert.equal(outperformance({ plays: 0, followers: 10, created_at: now }, now), 0);
  assert.equal(outperformance({ plays: 10000, followers: 10, created_at: now }, now), 10);
  assert.equal(outperformance({ plays: 10000, followers: 10, created_at: now - 7 * 86400 }, now), 5);
});

test('cleanTerms', () => {
  const more = Array.from({ length: 12 }, (_, i) => `term ${i}`);
  const out = cleanTerms([' Desk Setup ', 'desk setup', 'x', 'a'.repeat(61), ...more]);
  assert.equal(out[0], 'Desk Setup');
  assert.ok(out.length <= 10);
  assert.ok(!out.includes('x'));
  assert.equal(out.filter(t => t.toLowerCase() === 'desk setup').length, 1);
});

const res = (status, body, headers = {}) => new Response(JSON.stringify(body), { status, headers });

test('searchTrend sends the token header and reads cost', async () => {
  const calls = [];
  const fetcher = async (url, opts) => { calls.push({ url, opts }); return res(200, { data: { search_item_list: [item('1')] } }, { 'X-Treg-Cost-Micro': '4000', 'X-Treg-Call-Id': 'c1' }); };
  const r = await searchTrend({ token: 'tok-secret', term: 'desk setup', region: 'NL', idempotencyKey: 'k1' }, fetcher);
  assert.equal(r.costUsd, 0.004);
  assert.equal(r.callId, 'c1');
  assert.equal(r.videos.length, 1);
  assert.ok(calls[0].url.includes(`/call/${TREND_TOOL}?`));
  assert.ok(calls[0].url.includes('region=NL&count=20'));
  assert.equal(calls[0].opts.headers['X-Treg-Token'], 'tok-secret');
  assert.equal(calls[0].opts.headers['Idempotency-Key'], 'k1');
  assert.equal(calls[0].opts.headers['X-Treg-Route-Max-Cost'], '0.01');
});

test('searchTrend without a cost header costs 0', async () => {
  const r = await searchTrend({ token: 't', term: 'desk setup', region: 'NL', idempotencyKey: 'k' }, async () => res(200, {}));
  assert.equal(r.costUsd, 0);
});

test('searchTrend error carries cost and hides the token', async () => {
  const fetcher = async () => res(402, { error: 'no credit' }, { 'X-Treg-Cost-Micro': '2000', 'X-Treg-Call-Id': 'c2' });
  await assert.rejects(searchTrend({ token: 'tok-secret', term: 'desk setup', region: 'NL', idempotencyKey: 'k2' }, fetcher), err => {
    assert.ok(err instanceof TregError);
    assert.equal(err.status, 402);
    assert.ok(err.costUsd > 0);
    assert.equal(err.callId, 'c2');
    assert.ok(!String(err).includes('tok-secret'));
    return true;
  });
});

test('enabled follows TREG_TOKEN', () => {
  const was = process.env.TREG_TOKEN;
  process.env.TREG_TOKEN = 'tok-secret';
  assert.equal(enabled(), true);
  delete process.env.TREG_TOKEN;
  assert.equal(enabled(), false);
  if (was !== undefined) process.env.TREG_TOKEN = was;
});
