// The goal's page (A2 of the phase 6 cleanup, 9 Dec 2026): every brand's daily goal number lives on one page, at
// /downloads, the address the Downloads page always had. It is the one place to type that number (M11): Numbers and
// the Signal dashboard link to it. A brand whose goal is downloads (or that counts downloads with no goal) keeps the
// page called "Downloads" with its day-by-day form (downloads, store visits, sign-ups, vouchers). A brand whose goal is another number typed by hand
// (a goal of its own, such as Café Bica's "Orders a week", or sign-ups, store visits, vouchers) sees the page under
// that goal's own name, with one number to type. A brand that counts no downloads and whose goal is read by Vetto
// (followers, taps, views) has no such page. Read from the kit alone (no tables), so lib/html.js can ask it for the tabs.
import { METRICS, isDaily } from './goal-metrics.js';

export const HREF = '/downloads';
const cap = s => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

// { on, mode: 'days' | 'goal', title, metric }. 'days' is the Downloads page (downloads per day); 'goal' types the
// goal's number.
export function goalPageOf(ctx) {
  const t = ctx?.goal?.target || {};
  const downloads = Boolean(ctx?.capabilities?.downloads);
  const set = Boolean(t.metric && t.value && t.from && t.until);
  const typed = set && (t.metric === 'custom' || (isDaily(t.metric) && downloads));
  if (typed && t.metric !== 'downloads') return { on: true, mode: 'goal', title: cap(String(t.label || METRICS[t.metric]?.label || 'The goal')), metric: t.metric };
  return { on: downloads, mode: 'days', title: 'Downloads', metric: set ? t.metric : null };
}
// Whether the brand counts downloads at all (F4): the reads that speak of downloads ask this first.
export const countsDownloads = ctx => goalPageOf(ctx).on && goalPageOf(ctx).mode === 'days';
