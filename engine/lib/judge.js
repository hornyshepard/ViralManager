// Judge maths: how well does a model's score order past posts the way their real numbers did?
// One run is one brand and one group, so there is no per-group average.

// Ranks 1..n; ties get the average of the ranks they span.
export function ranks(xs) {
  const idx = xs.map((x, i) => [x, i]).sort((a, b) => a[0] - b[0]);
  const out = new Array(xs.length);
  for (let i = 0; i < idx.length; ) {
    let j = i;
    while (j + 1 < idx.length && idx[j + 1][0] === idx[i][0]) j++;
    const avg = (i + j) / 2 + 1;
    for (let k = i; k <= j; k++) out[idx[k][1]] = avg;
    i = j + 1;
  }
  return out;
}

// Spearman's rho = Pearson correlation of the ranks (right with ties). Null with fewer than 3 pairs or a constant side.
export function spearman(a, b) {
  if (a.length !== b.length) throw new Error('spearman: lengths differ');
  if (a.length < 3) return null;
  const ra = ranks(a);
  const rb = ranks(b);
  const n = a.length;
  const ma = ra.reduce((s, x) => s + x, 0) / n;
  const mb = rb.reduce((s, x) => s + x, 0) / n;
  let num = 0, da = 0, db = 0;
  for (let i = 0; i < n; i++) {
    num += (ra[i] - ma) * (rb[i] - mb);
    da += (ra[i] - ma) ** 2;
    db += (rb[i] - mb) ** 2;
  }
  if (da === 0 || db === 0) return null;
  return num / Math.sqrt(da * db);
}

// (likes + comments + shares) / views; null without views.
export function engagement({ views, likes, comments, shares }) {
  if (!views) return null;
  return ((likes ?? 0) + (comments ?? 0) + (shares ?? 0)) / views;
}

// Highest rho with views wins; within 0.05 of the best the cheapest wins, on equal cost the higher rho. Returns the model name.
export function pickWinner(models, tie = 0.05) {
  const ok = models.filter((m) => m.rho_views !== null && m.rho_views !== undefined);
  if (!ok.length) return null;
  const best = Math.max(...ok.map((m) => m.rho_views));
  const near = ok.filter((m) => m.rho_views >= best - tie);
  return near.sort((a, b) => a.cost_usd - b.cost_usd || b.rho_views - a.rho_views)[0].model;
}
