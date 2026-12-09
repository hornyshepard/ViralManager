// What came back this week (the measuring loop, 3 Nov 2026). Vetto can only learn from what comes back after a piece
// goes out: the post's link, its numbers, the evening numbers of each account, the downloads of the day, the clicks on
// the tracked links, App Store Connect's downloads per link, and the coverage collected (lib/coverage.js). Each is one row with a state, and the rows are read
// worst first: the first red row is where to work (the gauges table of "Vetto pe etape", 30 Oct 2026).
//   red     nothing came back           orange  some came back          green  all of it came back
//   none    nothing went out, so there was nothing to measure (no fault, no colour)
// Read-only: it counts what other modules wrote. The week is the 7 days before today; today is typed tonight.
import { one, all, today, pieceRows } from './db.js';
import { B } from './brand-context.js';
import './posted.js';
import './account-numbers.js';
import { goalDays } from './downloads.js';
import { brandCtx } from './brand-kit-store.js';
import { goalPageOf } from './goal-page.js';
import './links.js';
import { followerDays } from './followers.js';
import { weekRow as coverageRow } from './coverage.js';

const daysAgo = (n, now) => { const d = new Date(now); d.setDate(d.getDate() - n); return today(d); };
const safe = (f, d) => { try { return f(); } catch { return d; } };
const plural = (n, one1, many) => `${n} ${n === 1 ? one1 : many}`;
const ORDER = { red: 0, orange: 1, none: 2, green: 3 };
const share = (got, of) => (!of ? 'none' : got >= of ? 'green' : got === 0 ? 'red' : 'orange');

export function week({ now = new Date() } = {}) {
  const from = daysAgo(7, now), until = daysAgo(1, now);
  const rows = [];

  // the goal's number of each day, typed on the goal's page (lib/goal-page.js): the day's downloads from App Store Connect,
  // or another brand's own goal under its own name ("Orders a week typed"). No row for a brand with no such page (F4).
  const gp = safe(() => goalPageOf(brandCtx()), { on: false });
  if (gp.on && gp.mode === 'days') {
    const dlDays = safe(() => one('SELECT COUNT(*) AS n FROM daily_downloads WHERE brand_id = ? AND day BETWEEN ? AND ?', B(), from, until).n, 0);
    rows.push({ key: 'downloads', label: 'Downloads typed', got: dlDays, of: 7, value: `${dlDays} of 7 days`,
      state: dlDays === 7 ? 'green' : dlDays >= 4 ? 'orange' : 'red',
      line: dlDays === 7 ? 'Every day of the week has its downloads.' : 'One number a day, from App Store Connect. Without it the goal cannot be read.',
      href: '/downloads', action: 'Type a day' });
  } else if (gp.on) {
    const days = safe(() => goalDays(62).filter(r => r.day >= from && r.day <= until).length, 0);
    rows.push({ key: 'goal', label: `${gp.title} typed`, got: days, of: 7, value: `${days} of 7 days`,
      state: days === 7 ? 'green' : days >= 4 ? 'orange' : 'red',
      line: days === 7 ? `Every day of the week has its number.` : `One number a day, on ${gp.title}. Without it the goal cannot be read.`,
      href: '/downloads', action: 'Type a day' });
  }

  // the posts of the week: each with its link, then with its numbers once it is a day old
  const posts = safe(() => all('SELECT id, production_id, url, posted_at FROM hand_posts WHERE brand_id = ? AND date(posted_at) BETWEEN ? AND ?', B(), from, until), []);
  const linked = posts.filter(p => p.url).length;
  rows.push({ key: 'linked', label: 'Posts with their link', got: linked, of: posts.length,
    value: posts.length ? `${linked} of ${posts.length}` : 'Nothing posted', state: share(linked, posts.length),
    line: !posts.length ? 'No post was marked as posted this week.' : linked === posts.length ? 'Every post can be read.' : 'A post without its link cannot pull its numbers.',
    href: '/to-post/posted', action: 'Add links' });
  const old = posts.filter(p => p.posted_at && p.posted_at <= `${daysAgo(1, now)} 23:59:59`);
  const measured = old.filter(p => safe(() => one(`SELECT 1 FROM metric_snapshots WHERE production_id = ? AND brand_id = ? AND ${pieceRows()} LIMIT 1`, p.production_id, B()), null)).length;
  rows.push({ key: 'measured', label: 'Posts with numbers', got: measured, of: old.length,
    value: old.length ? `${measured} of ${old.length}` : 'Nothing to measure', state: share(measured, old.length),
    line: !old.length ? 'No post of this week is a day old yet.' : measured === old.length ? 'Every post has its views and likes.' : 'Linked TikTok posts get numbers every 6 hours; the others are typed on Numbers.',
    href: '/to-post/tonight', action: 'Type numbers' });

  // each account's evening numbers (followers, link clicks, vouchers: lib/account-numbers.js)
  const accounts = safe(() => one('SELECT COUNT(*) AS n FROM social_accounts WHERE brand_id = ? AND archived_at IS NULL', B()).n, 0);
  // an account's day counts once it has a typed row, or followers pulled from TikTok for a linked account (lib/followers.js, M4)
  const accDays = safe(() => new Set([
    ...all('SELECT account_id, day FROM account_days WHERE brand_id = ? AND day BETWEEN ? AND ?', B(), from, until).map(r => `${r.account_id}|${r.day}`),
    ...followerDays(B(), { from, to: until }).filter(r => r.source === 'pulled').map(r => `${r.account_id}|${r.day}`)]).size, 0);
  rows.push({ key: 'accounts', label: 'Account numbers', got: accDays, of: accounts * 7,
    value: accounts ? `${accDays} of ${accounts * 7} account days` : 'No account yet', state: share(accDays, accounts * 7),
    line: 'Followers and vouchers per account, each evening. A linked TikTok account brings its followers by itself.', href: '/to-post/tonight', action: 'Type tonight' });

  // the tracked links: is there one, and does anyone tap it (lib/links.js)
  const links = safe(() => one('SELECT COUNT(*) AS n FROM tracked_links WHERE brand_id = ? AND archived_at IS NULL', B()).n, 0);
  const clicks = safe(() => one('SELECT COUNT(*) AS n FROM link_clicks WHERE brand_id = ? AND day BETWEEN ? AND ?', B(), from, until).n, 0);
  rows.push({ key: 'clicks', label: 'Taps on tracked links', got: clicks, of: null,
    value: links ? plural(clicks, 'tap', 'taps') : 'No tracked link', state: !links ? 'red' : clicks ? 'green' : 'orange',
    line: !links ? 'Make a link per account and per ad, and put it in the bio.' : clicks ? `On ${plural(links, 'link', 'links')}.` : `${plural(links, 'link', 'links')}, no tap this week. Are they in the bios?`,
    href: '/links', action: links ? 'Open links' : 'Make links' });

  // App Store Connect's downloads per code, for a period that ended in the last 14 days
  const asc = safe(() => one('SELECT MAX(until_day) AS d FROM ct_downloads WHERE brand_id = ?', B()).d, null);
  const recentAsc = asc && asc >= daysAgo(14, now);
  rows.push({ key: 'asc', label: 'Downloads per link', got: recentAsc ? 1 : 0, of: 1,
    value: asc ? `Up to ${asc}` : 'Never typed', state: recentAsc ? 'green' : asc ? 'orange' : 'red',
    line: recentAsc ? 'App Store Connect says which link brought downloads.' : 'From App Store Connect, Sources → Campaigns, once a week.',
    href: '/links#downloads', action: 'Type them' });

  // coverage (lib/coverage.js): only for a brand that collects (an open outreach list, or turned on); red when nothing
  // was collected this week, orange while found items wait for the person's yes or no
  const cov = safe(() => coverageRow({ now }), null);
  if (cov) rows.push(cov);

  rows.sort((a, b) => ORDER[a.state] - ORDER[b.state]);
  const red = rows.filter(r => r.state === 'red').length;
  return { from, until, rows, red, first: rows.find(r => r.state === 'red' || r.state === 'orange') || null };
}
