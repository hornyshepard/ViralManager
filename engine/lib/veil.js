// Veil, the hidden menu (24 Nov 2026, artifact "Vetto Hidden Nav", the pick: A Veil). The page keeps only the
// wordmark and where you are; a click on the wordmark blurs the page and shows the five verbs with their pages. Each page
// row carries one figure, a dot when something waits there, and a card under the pointer: one line and a small picture
// of what is inside. This file turns the live numbers (lib/r16-data.js liveData) into those figures and cards. A value
// the engine does not hold is left out, never a sample. Read by GET /veil.json (routes/dashboards.js), signed-in only.
import * as characters from './characters.js';

const n = v => (Number.isFinite(Number(v)) ? Number(v) : 0);
const plural = (k, one, many = `${one}s`) => `${k.toLocaleString('en-US')} ${k === 1 ? one : many}`;
const lastDays = (pairs, days, asOf) => {
  // [[day, value]] → the last `days` days up to asOf, a zero for a day with nothing
  const map = new Map(pairs.map(([d, v]) => [String(d).slice(0, 10), n(v)]));
  const end = new Date(`${asOf}T12:00:00Z`);
  return Array.from({ length: days }, (_, i) => {
    const d = new Date(end.getTime() - (days - 1 - i) * 86400000).toISOString().slice(0, 10);
    return map.get(d) || 0;
  });
};
const STATUS_WORD = { done: 'done', draft: 'draft', error: 'stopped', running: 'making', pictures: 'pictures' };

export function veilData(d) {
  const asOf = d.asOf;
  const savesDays = lastDays(d.savesByDay || [], 14, asOf);
  const savesToday = savesDays[savesDays.length - 1];
  const prodDays = lastDays(d.prodByDay || [], 14, asOf);
  const postedDays = lastDays([...(d.postedOn || []).reduce((m, day) => m.set(day, (m.get(day) || 0) + 1), new Map())], 14, asOf);
  const posted7 = postedDays.slice(-7).reduce((a, b) => a + b, 0);
  const dlDays = (d.downloadDays || []).map(([, v]) => n(v));
  const dlToday = d.tonight?.downloads;
  // the goal's page (lib/goal-page.js): a brand whose goal is not downloads reads its own goal here, never downloads (F4)
  const gp = d.goalPage || { on: true, mode: 'days', title: 'Downloads' }, own = gp.mode === 'goal';
  const goalLine = () => (d.metrics?.progress === null || d.metrics?.progress === undefined ? `Nothing typed yet toward ${n(d.metrics.goal).toLocaleString('en-US')} ${d.metrics.goalUnit || ''}, by ${d.metrics.goalDay}.`
    : `${n(d.metrics.progress).toLocaleString('en-US')} of ${n(d.metrics.goal).toLocaleString('en-US')} ${d.metrics.goalUnit || ''}, by ${d.metrics.goalDay}.`).replace(/ {2,}/g, ' ').replace(' ,', ',');
  const st = d.productions?.status || {};
  const making = n(st.running) + n(st.pictures);
  const units = d.units || {};
  const boardAll = n(units.idea) + n(units.scripted) + n(units.made) + n(units.posted);
  const pct = k => (boardAll ? Math.round((n(units[k]) / boardAll) * 100) : 0);
  const topics = (d.radar?.topics || []).slice(0, 6);
  const pending = d.proposals || [];
  const red = n(d.measure?.red);
  let chars = [];
  try { chars = characters.list(); } catch { chars = []; }

  // per page: m = the figure on its row, f = something waits there, s = the card's line, v = the card's picture
  const cards = {
    '/light': { s: 'Say what you want to make; Vetto writes the plan, step by step.' },
    '/': { s: 'What waits for you today, in one place.' },
    '/lens': { m: d.radar?.saves ? String(d.radar.saves) : '', s: savesToday ? `${plural(savesToday, 'new save')} today, ${plural(n(d.radar?.saves), 'save')} in all.` : `${plural(n(d.radar?.saves), 'save')}, the latest on ${d.radar?.last || '—'}.`,
      v: ['kpi', String(n(d.radar?.saves)), 'saves', savesDays] },
    '/radar': { m: savesToday ? `${savesToday} new` : String(n(d.radar?.saves) || ''), s: `What the team saved from TikTok and Instagram. ${plural(n(d.radar?.saves), 'save')}.`,
      v: d.thumbs?.length ? ['thumbs', d.thumbs.slice(0, 6)] : null },
    '/radar/trends': { s: 'What is rising across the saves this week.' },
    '/radar/patterns': { m: topics.length ? String(topics.length) : '', s: topics.length ? `The saves, grouped by what they do. “${topics[0][0]}” leads with ${topics[0][1]}.` : 'Our saves, grouped by what they do.',
      v: topics.length ? ['chips', topics.map(([t, k]) => `${t} · ${k}`)] : null },
    '/radar/tensions': { s: 'The lived problems that keep coming back under the saves.' },
    '/radar/brands': { s: 'Brands and creators: how they win, what we can remake.' },
    '/library': { s: 'Winning ads to learn from, by pattern.' },
    '/core': { m: pending.length ? String(pending.length) : '', f: pending.length > 0, s: pending.length ? `${plural(pending.length, 'proposal')} for the brand wait for a yes or a no.` : 'Who we are: the brain and our characters.',
      v: ['kpi', String(pending.length), 'waiting for a decision', null] },
    '/brand': { m: pending.length ? `${pending.length} to decide` : '', f: pending.length > 0, s: 'The voice, the people and the precedents. Working ideas, not rules.',
      v: pending.length ? ['text', pending.slice(0, 3).map(p => String(p.text || '').replace(/\s+/g, ' ').slice(0, 80))] : null },
    '/core/test': { s: 'The test in eight stages, research to content, each with the team\'s yes or veto.' },
    '/characters': { m: chars.length ? String(chars.length) : '', s: chars.length ? `Our AI people: ${chars.map(c => c.name).join(' and ')}.` : 'Our AI people.',
      v: chars.length ? ['people', chars.slice(0, 3).map(c => [`/characters/${c.id}/face?w=96`, c.name, c.look === 'ps2' ? 'PS2 look' : 'Real look'])] : null },
    '/studio': { m: n(units.made) ? `${units.made} ready` : '', s: `${plural(n(units.made), 'piece')} made and not posted yet; ${plural(n(d.productions?.all), 'production')} in all.`,
      v: ['kpi', String(n(units.made)), 'ready to post', prodDays] },
    '/ideas': { m: n(units.idea) ? String(units.idea) : '', s: 'Every save and what we made from it, by stage.',
      v: boardAll ? ['prog', [['Ideas', pct('idea')], ['Scripted', pct('scripted')], ['Made', pct('made')], ['Posted', pct('posted')]]] : null },
    '/batches': { m: d.batches?.length ? String(d.batches.length) : '', s: `${plural(n(d.batches?.length), 'batch', 'batches')} on the board, by stage or by day of the week.`,
      v: d.batches?.length ? ['list', d.batches.slice(-4).reverse().map(b => [`${b.level || 'Batch'}`, String(b.name || b.subject || '').slice(0, 28)])] : null },
    '/productions': { m: making ? `${making} making` : '', f: n(st.error) > 0, s: `The videos and statics, with what they cost. ${n(st.done)} done${n(st.error) ? `, ${st.error} stopped` : ''}.`,
      v: d.productions?.recent?.length ? ['list', d.productions.recent.slice(0, 4).map(p => [String(p.title).slice(0, 30), STATUS_WORD[p.status] || p.status])] : null },
    '/to-post': { m: n(units.made) ? `${units.made} ready` : '', f: n(units.made) > 0, s: 'Ready pieces, in posting order.' },
    '/studio/hooks': { s: 'The first lines, and which ones held.' },
    '/signal': { m: dlToday != null ? `+${dlToday}` : '', s: own && d.metrics?.goal ? goalLine() : d.metrics?.goal ? `${n(d.metrics.downloads).toLocaleString('en-US')} of ${n(d.metrics.goal).toLocaleString('en-US')} downloads, by ${d.metrics.goalDay}.` : 'Did it work: posts, numbers and downloads.',
      v: dlDays.length > 1 ? ['line', dlDays] : null },
    '/to-post/posted': { m: posted7 ? `${posted7} this week` : '', s: `${plural(posted7, 'post')} in the last 7 days, with their numbers.`, v: ['bars', postedDays] },
    '/to-post/tonight': { m: dlToday != null ? 'typed' : '', s: dlToday != null ? `Tonight’s numbers are in: ${dlToday} downloads.` : 'Tonight’s numbers, in one go, at 21:00. Not typed yet.' },
    '/downloads': { m: dlToday != null ? `+${dlToday} today` : '', s: own && d.metrics?.goal ? goalLine() : d.metrics?.goal ? `${n(d.metrics.downloads).toLocaleString('en-US')} of ${n(d.metrics.goal).toLocaleString('en-US')}, by ${d.metrics.goalDay}.` : 'The downloads, one number a day.',
      v: dlDays.length > 1 ? ['line', dlDays] : null },
    '/links': { m: d.links?.count ? String(d.links.count) : '', s: `${plural(n(d.links?.count), 'tracked link')}, ${plural(n(d.links?.clicks7), 'click')} this week.`,
      v: d.links?.rows?.length ? ['list', d.links.rows.slice(0, 4).map(l => [l.account || l.code, plural(n(l.clicks7), 'click')])] : null },
    '/tiktok': { s: 'Views, followers and posts on TikTok, organic and paid, against this month’s target.' },
    '/experiments': { s: 'Each test on one number, revenue per ad dollar, and the A/B call of every round.' },
    '/signal/diagnosis': { m: red ? `${red} to look at` : '', f: red > 0, s: red ? `${plural(red, 'row')} came back red this week${d.measure?.first ? `, first: ${d.measure.first}` : ''}.` : 'What worked this week and why, row by row.' },
    '/stage': { m: n(d.campaigns) ? String(d.campaigns) : '', s: `${plural(n(d.campaigns), 'campaign')}: posts that worked, grown into several channels.`, v: ['kpi', String(n(d.campaigns)), 'campaigns', null] },
    '/campaigns': { m: n(d.campaigns) ? String(d.campaigns) : '', s: 'A post that worked, grown into several channels.' },
    '/drops': { s: 'Merch reservations for the winners.' },
    '/stage/store': { s: 'The App Store page and what we test on it.' },
    '/stage/spend': { s: 'What the boosts cost, day by day, against the limit.' },
  };
  // the line under each verb in the map
  const lines = {
    start: 'What do you want to make?',
    understand: savesToday ? `${plural(savesToday, 'new save')} today` : `${plural(n(d.radar?.saves), 'save')}`,
    make: making ? `${plural(making, 'video')} in the making` : `${n(units.made)} ready to post`,
    measure: dlToday != null ? `+${dlToday} downloads today` : posted7 ? `${plural(posted7, 'post')} this week` : 'Tonight’s numbers at 21:00',
    grow: `${plural(n(d.campaigns), 'campaign')}`,
  };
  return { asOf, lines, cards, making: making > 0 };
}
