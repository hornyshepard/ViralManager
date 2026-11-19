import { test } from "node:test";
import assert from "node:assert/strict";
import { ranks, spearman, engagement, pickWinner } from "../lib/judge.js";

const close = (a, b, d = 6) => assert.ok(Math.abs(a - b) < 10 ** -d, `${a} vs ${b}`);

test("judge maths: averages tied ranks", () => {
  assert.deepEqual(ranks([10, 20, 20, 30]), [1, 2.5, 2.5, 4]);
});

test("judge maths: spearman: perfect, reversed, tied, and too few", () => {
  close(spearman([1, 2, 3, 4], [10, 20, 30, 40]), 1);
  close(spearman([1, 2, 3, 4], [40, 30, 20, 10]), -1);
  // Pearson of the average ranks [1,2.5,2.5,4,5] vs [2,1,3,4,5] = 0.82078
  close(spearman([1, 2, 2, 3, 4], [2, 1, 3, 4, 5]), 0.82078, 4);
  assert.equal(spearman([1, 2], [1, 2]), null);
  assert.equal(spearman([5, 5, 5], [1, 2, 3]), null);
});

test("judge maths: engagement needs views", () => {
  close(engagement({ views: 100, likes: 5, comments: 3, shares: 2 }), 0.1);
  assert.equal(engagement({ views: 0, likes: 5, comments: 3, shares: 2 }), null);
});

test("judge maths: price breaks near-ties, a clear winner stays", () => {
  const m = (model, rho, cost) => ({ model, rho_views: rho, cost_usd: cost });
  assert.equal(pickWinner([m("a", 0.5, 1), m("b", 0.47, 0.2), m("c", null, 0)]), "b");
  assert.equal(pickWinner([m("a", 0.5, 1), m("b", 0.3, 0.2)]), "a");
  assert.equal(pickWinner([m("c", null, 0)]), null);
});
