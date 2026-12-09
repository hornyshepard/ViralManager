// The intake that adapts (phase 3, PR E, plan of 7 Dec 2026, research/calls/prosus-nv-15/plan-faza-3.md): what the
// onboarding's answers turn into, for the page (lib/onboarding.js, public/onboarding.js) and the API (POST /api/v1/brands,
// the MCP's vetto_create_brand) alike.
//   market     the country, city, currency, locale and language, read from the answers (no table to keep: Intl names
//              the countries and their languages; the currencies are a short list below)
//   category   what the brand is, in a few words, from "What do you sell?"
//   proposal   what Vetto proposes, each with its reason: the number to move, where it starts (unknown is said), the
//              target and the last day, the monthly cap and the ads cap. The person confirms or changes them; they
//              become the brand's first goal (lib/goals.js, source "intake") and its two caps (lib/spend.js).
//   ways       1 to 3 ways of working for that goal, each with why; the person picks one.
// Everything here is written from the answers by these rules: no Claude call, nothing paid, the same answers give the
// same proposal. The kit is filled only where it is empty: a brand's own kit is never overwritten.
import { one, run } from './db.js';
import { getBrandContext, saveKitGroup } from './brand-kit-store.js';
import { todayIn } from './market.js';
import * as goals from './goals.js';
import * as spend from './spend.js';
import * as decisions from './decisions.js';
import * as outreach from './outreach.js';

const parse = (s, d) => { try { return s ? JSON.parse(s) : d; } catch { return d; } };
const picked = (a, k) => (a?.[k]?.pick || []);
const words = (a, k) => String(a?.[k]?.text || '').trim();

// ---------------------------------------------------------------- the market
// Every region code Intl knows by name, once: "Portugal" → PT.
const REGIONS = (() => {
  const dn = new Intl.DisplayNames(['en'], { type: 'region' }), out = new Map();
  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  for (const x of A) for (const y of A) {
    const code = x + y, name = dn.of(code);
    if (name && name !== code && !/unknown/i.test(name)) out.set(name.toLowerCase(), code);
  }
  for (const [k, v] of Object.entries({ uk: 'GB', 'great britain': 'GB', england: 'GB', usa: 'US', us: 'US', america: 'US', holland: 'NL', 'the netherlands': 'NL' })) out.set(k, v);
  return out;
})();
const regionName = code => new Intl.DisplayNames(['en'], { type: 'region' }).of(code);
// "the Netherlands", "the United States", "Portugal"
const withArticle = name => (/^(United|Netherlands|Philippines|Czech Republic|Dominican Republic|Bahamas|Gambia|Maldives)/.test(name) ? `the ${name}` : name);
const EUR = 'AT BE BG HR CY EE FI FR DE GR IE IT LV LT LU MT NL PT SK SI ES'.split(' ');
const CURRENCY = { GB: 'GBP', US: 'USD', RO: 'RON', MD: 'MDL', PL: 'PLN', CZ: 'CZK', HU: 'HUF', SE: 'SEK', DK: 'DKK', NO: 'NOK', IS: 'ISK', CH: 'CHF',
  CA: 'CAD', AU: 'AUD', NZ: 'NZD', IN: 'INR', BR: 'BRL', MX: 'MXN', JP: 'JPY', AE: 'AED', TR: 'TRY', ZA: 'ZAR', UA: 'UAH', SG: 'SGD', IL: 'ILS',
  RS: 'RSD', AR: 'ARS', CL: 'CLP', CO: 'COP', KR: 'KRW', CN: 'CNY', HK: 'HKD', SA: 'SAR', EG: 'EGP', NG: 'NGN', KE: 'KES', ID: 'IDR', TH: 'THB',
  PH: 'PHP', MY: 'MYR', VN: 'VND', ...Object.fromEntries(EUR.map(c => [c, 'EUR'])) };
// The country's main language: Intl's likely subtags (und-PT → pt).
const mainLanguage = cc => { try { return new Intl.Locale(`und-${cc}`).maximize().language; } catch { return 'en'; } };
// A language named in words ("Portuguese", "Dutch") → its code; a code as it is.
const LANGS = (() => {
  const dn = new Intl.DisplayNames(['en'], { type: 'language' }), out = new Map();
  for (const c of 'ar bg ca cs da de el en es et fi fr ga he hi hr hu id is it ja ko lt lv ms mt nb nl no pl pt ro ru sk sl sq sr sv th tr uk vi zh'.split(' ')) out.set(dn.of(c).toLowerCase(), c);
  return out;
})();
function languageCode(s) {
  const w = String(s || '').trim().toLowerCase();
  if (!w) return '';
  if (/^[a-z]{2,3}(-[a-z0-9]{2,8})*$/i.test(w)) { try { return new Intl.Locale(w).language; } catch { /* not a tag */ } }
  return LANGS.get(w) || '';
}
// The country named in a text ("Lisbon, Portugal", "Portugal"): the longest name found wins. '' when none is.
function countryIn(text) {
  const t = ` ${String(text || '').toLowerCase().replace(/[^\p{L}\s]/gu, ' ').replace(/\s+/g, ' ')} `;
  let best = '';
  for (const [name, code] of REGIONS) if (name.length > best.length && t.includes(` ${name} `)) best = name;
  return best ? REGIONS.get(best) : '';
}

// { country, country_name, place, currency, locale, language, missing: [...] }: what the market question says, and what
// it leaves unknown (said, never guessed).
export function marketOf(a = {}) {
  const pick = picked(a, 'market')[0], text = words(a, 'market');
  const country = pick && pick !== 'other' ? pick : countryIn(text);
  const out = { country: '', country_name: '', place: '', currency: '', locale: '', language: '', missing: [] };
  if (country) {
    out.country = country;
    out.country_name = withArticle(regionName(country));
    out.currency = CURRENCY[country] || '';
    out.locale = `${mainLanguage(country)}-${country}`;
    // the city is the text without the country's name
    out.place = text.replace(new RegExp(regionName(country).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'), '').replace(/^[\s,;-]+|[\s,;-]+$/g, '').slice(0, 60);
  }
  const lang = picked(a, 'lang')[0];
  out.language = lang === 'en' ? 'en' : lang === 'other' ? languageCode(words(a, 'lang')) : country ? mainLanguage(country) : '';
  if (!out.country) out.missing.push('country');
  if (!out.currency) out.missing.push('currency');
  if (!out.language) out.missing.push('language');
  return out;
}

// What the brand is, in a few words: their sentence's first part, or the kind of thing it is.
const KIND = { product: 'product brand', service: 'service', software: 'app', other: 'brand' };
export function categoryOf(a = {}) {
  const t = words(a, 'sell').split(/[.;:!?\n]|, | - | – /)[0].trim();
  if (t) return t.length > 60 ? `${t.slice(0, 57).replace(/\s+\S*$/, '')}…` : t;
  return KIND[picked(a, 'sell')[0]] || '';
}

// ---------------------------------------------------------------- what Vetto proposes
const DAYS_90 = 90 * 864e5;
const addDays = (day, ms) => new Date(Date.parse(`${day}T12:00:00Z`) + ms).toISOString().slice(0, 10);
// the number to move, from what they want and where they are; each with a first target when the start is unknown
function metricOf(a) {
  const g = picked(a, 'goals'), have = picked(a, 'have'), sell = picked(a, 'sell')[0], payer = picked(a, 'payer')[0], deal = picked(a, 'deal')[0];
  const business = payer === 'business' || payer === 'both';
  if (g.includes('downloads') || (have.includes('app') && (g.includes('customers') || g.includes('launch'))))
    return { metric: 'downloads', target: 1000, why: 'You want people to get your app: downloads are the number that shows it.' };
  if (g.includes('leads') || (business && g.includes('customers') && deal !== 'online'))
    return { metric: 'custom', label: 'leads a month', unit: 'leads a month', target: 20, why: 'Businesses start with you by talking first: new leads a month show it.' };
  if (g.includes('customers') && sell === 'software')
    return { metric: 'signups', target: 300, why: 'You want more customers for software: sign-ups are where they start.' };
  if (g.includes('customers'))
    return { metric: 'custom', label: 'orders a week', unit: 'orders a week', target: 30,
      why: have.includes('shop') ? 'You want more customers at your place: orders a week show it, counted by you.' : 'You want more customers: orders a week show it, counted by you.' };
  if (g.includes('launch'))
    return { metric: 'signups', target: 300, why: 'You want to launch something: people who sign up before it opens show the interest.' };
  return { metric: 'followers', target: 500, why: g.includes('aware') ? 'You want more people to know you: new followers show it.'
    : 'Nothing to count yet: new followers are a first number that moves with posting.' };
}
// The monthly cap from the time a week (the pieces it makes), the ads cap from the answer about ads.
const MONTHLY = { '15m': 50, hour: 100, hours: 200 };
function capsOf(a) {
  const t = picked(a, 'time')[0], ads = picked(a, 'ads')[0];
  const monthly = MONTHLY[t] || 100;
  const typed = Number(String(words(a, 'ads')).replace(/[^\d.]/g, ''));
  const adsUsd = ads === 'small' ? 150 : ads === 'running' ? (Number.isFinite(typed) && typed > 0 ? Math.round(typed) : 300) : 0;
  return {
    monthly_usd: monthly,
    ads_usd: adsUsd,
    why: {
      monthly: t ? `For ${t === '15m' ? 'about 15 minutes' : t === 'hour' ? 'about an hour' : 'a few hours'} a week: the pieces you have time for. You can change it on Stage → Spend.`
        : 'A first sum for making the pieces. You can change it on Stage → Spend.',
      ads: ads === 'small' ? 'A small test: about 5 USD a day.' : ads === 'running' ? (typed > 0 ? 'What you said you spend now.' : 'Change it to what you spend now.')
        : 'No ads for now: nothing is spent on ads until you raise it.',
    },
  };
}

// The ways of working for a goal (the plan's examples): 1 to 3, the best fit first, each with why.
export const WAYS = {
  format_test: { label: '2 weeks testing formats, organic', line: 'A few formats posted side by side for two weeks, no ads; the one that works goes on.' },
  local: { label: '4 weeks local', line: 'Posts for the people near you, and a tracked link or code at the counter to count who came from them.' },
  campaign_90: { label: '90 days, a campaign with small ads', line: 'The posts that work get a small daily budget, inside the ads cap.' },
  outreach: { label: 'Outreach to 15 people who matter', line: 'Journalists, partners or buyers, written to one by one, with a link we can count.' },
};
function waysOf(a, caps) {
  const g = picked(a, 'goals'), have = picked(a, 'have'), payer = picked(a, 'payer')[0];
  const out = [];
  if (have.includes('shop')) out.push({ key: 'local', why: 'You have a place people come to: what is near counts most.' });
  if (caps.ads_usd > 0) out.push({ key: 'campaign_90', why: 'You said yes to ads: a small daily budget, inside the ads cap you confirm, makes what works bigger.' });
  out.push({ key: 'format_test', why: 'Cheapest way to learn what your audience stops for, before any money goes on ads.' });
  if (g.includes('launch') || payer === 'business' || payer === 'both') out.push({ key: 'outreach', why: g.includes('launch') ? 'A launch travels further when a few people tell it for you.' : 'Businesses buy from people they talked to.' });
  return out.slice(0, 3).map(w => ({ ...w, ...WAYS[w.key] }));
}

// { goal, caps, ways, why }: what Vetto proposes from the answers, for the person to confirm or change.
export function proposal(a = {}, { today } = {}) {
  const day = today || todayIn('UTC');
  const m = metricOf(a), caps = capsOf(a);
  const kind = goals.KINDS[m.metric];
  const label = m.label || kind.label;
  const goal = { name: `More ${label.toLowerCase().replace(/ (a week|a month)$/, '')}`, metric: m.metric === 'custom' ? label : m.metric, label, unit: m.unit || kind.unit,
    baseline: null, baseline_note: 'unknown', target: m.target, from: day, until: addDays(day, DAYS_90) };
  return {
    goal,
    caps: { monthly_usd: caps.monthly_usd, ads_usd: caps.ads_usd },
    ways: waysOf(a, caps),
    why: { metric: m.why, baseline: 'Not known yet: type where it is today, or Vetto counts from the first day.',
      target: 'A first target to learn from, not a promise. Change it.', until: '90 days: long enough to learn, short enough to change course.',
      monthly: caps.why.monthly, ads: caps.why.ads },
  };
}

// ---------------------------------------------------------------- writing it
// The kit's market, the category and the site, only where empty: a brand made by the intake can produce at once.
export function fillKit(brandId, a = {}) {
  const ctx = getBrandContext(brandId), m = marketOf(a), filled = [];
  const market = { ...ctx.market };
  delete market.timezone;
  for (const f of ['country', 'country_name', 'place', 'currency', 'locale', 'language']) if (!market[f] && m[f]) { market[f] = m[f]; filled.push(`market.${f}`); }
  if (filled.length) saveKitGroup(brandId, 'market', market);
  const category = categoryOf(a);
  if (!String(ctx.words?.category || '').trim() && category) { saveKitGroup(brandId, 'words', { ...ctx.words, category }); filled.push('words.category'); }
  const have = a.have || {}, site = (have.pick || []).includes('website') ? String(have.text || '').replace(/^https?:\/\//i, '').replace(/\/$/, '') : '';
  if (!String(ctx.identity?.site || '').trim() && site && !/(apps\.apple|play\.google)\.com/i.test(site)) { saveKitGroup(brandId, 'identity', { ...ctx.identity, site }); filled.push('identity.site'); }
  return { filled, missing: m.missing };
}

// The goal, the caps and the way the person confirmed (or changed), written. goal: the proposal's goal as sent back;
// caps: { monthly_usd, ads_usd }; way: a key of the ways proposed. Each is optional: what is not sent is not written.
// words: what the person said when they confirmed, quoted (one line for all three, or { goal, caps, way }); each of the
// three decisions keeps its words in the one decision log, as a piece's approval does. said_in: page, chat or api.
// said_by: whose words they are, when an agent writes them (the API, the MCP): 'person' when the agent passes on the
// person's own words, 'agent' when they are its own (lib/decisions.js words_by). On the page the person writes nothing:
// their click on the button is their yes (the team's decision of 9 Dec 2026). yes: { goal, caps, way }, each { button, at }: the
// button's text and when it was clicked; the words kept are the button's text and what it confirmed, as saved ("Yes,
// confirm: orders a week 20 → 30 by 7 Mar 2027"), and they are the person's. The request id comes from the step log (a
// brand made through the API logs its step in the new brand: lib/api-keys.js).
// Returns what was written, with what could not be (a goal without a target is said, not invented).
export const wordsFor = (words, part) => {
  const w = words && typeof words === 'object' ? words[part] : words;
  const t = String(w ?? '').replace(/\s+/g, ' ').trim();
  return t ? t.slice(0, 500) : null;
};
// The buttons whose click is a person's yes to the intake's proposal (public/onboarding.js).
export const YES_BUTTONS = ['Yes, confirm'];
const longDay = d => (d ? new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '');
const usd = v => (v === null || v === undefined ? 'no cap' : `${Number(v)} USD`);
// What a click confirmed, in words, from what was saved.
export const confirmedLine = {
  goal: g => `${String(g.label || g.name).toLowerCase()} ${g.baseline ?? 'not known yet'} → ${g.target} by ${longDay(g.until_day)}`,
  caps: c => `${usd(c.monthly_usd)} a month for content, ${usd(c.ads_usd)} for ads`,
  way: w => w.label || w.key,
};
// A click as sent by the page: { button, at }; null when it is not one of YES_BUTTONS. A time that is not in the last
// day, or is ahead of now, is now.
export function clickOf(c) {
  if (!c || typeof c !== 'object') return null;
  const button = String(c.button ?? '').trim();
  if (!YES_BUTTONS.includes(button)) return null;
  const t = Date.parse(c.at ?? ''), now = Date.now();
  return { button, at: Number.isFinite(t) && t <= now && now - t < 864e5 ? new Date(t).toISOString() : new Date(now).toISOString() };
}
export function confirm(brandId, a, { goal, caps, way, words = null, said_in = null, said_by = null, yes = null, userId = null } = {}) {
  const out = { goal: null, caps: null, way: null, skipped: [] };
  if (said_by !== undefined && said_by !== null && !['person', 'agent'].includes(said_by)) throw Object.assign(new Error('said_by: person or agent.'), { status: 400 });
  // the person's words, or their click: the button's text and what it confirmed
  const said = (part, line) => {
    const click = clickOf(yes?.[part]), quoted = wordsFor(words, part);
    const base = said_in ? { said_in } : {};
    if (!quoted && click) return { ...base, words: `${click.button}: ${line()}`, wordsBy: 'person', at: click.at };
    return { ...base, words: quoted, ...(quoted && said_by ? { wordsBy: said_by } : {}) };
  };
  if (goal && typeof goal === 'object') {
    try {
      const hasMain = Boolean(goals.main(brandId));
      out.goal = goals.add({ ...goal, by: goal.until ?? goal.by }, { brandId, source: 'intake', userId, isMain: !hasMain });
      const g = out.goal?.id ? one('SELECT * FROM goals WHERE id = ? AND brand_id = ?', out.goal.id, brandId) : null;
      if (g) decisions.record({ ...decisions.goalRow(g), at: null, ...said('goal', () => confirmedLine.goal(g)), brandId });   // the one decision log (lib/decisions.js)
    } catch (e) { out.skipped.push(`goal: ${e.message}`); }
  }
  if (caps && typeof caps === 'object') {
    const n = v => (v === null || v === undefined || v === '' ? undefined : Number(v));
    const monthly = n(caps.monthly_usd), ads = n(caps.ads_usd);
    try {
      spend.setLimits(brandId, { ...(monthly !== undefined ? { cap: monthly } : {}), ...(ads !== undefined ? { adsCap: ads } : {}) });
      out.caps = { monthly_usd: spend.limits(brandId).cap, ads_usd: spend.adsCap(brandId) };
      decisions.record({ ...decisions.capsRow({ brandId, ...out.caps, userId }), ...said('caps', () => confirmedLine.caps(out.caps)) });
    } catch (e) { out.skipped.push(`caps: ${e.message}`); }
  }
  if (way) {
    const p = proposal(a), w = p.ways.find(x => x.key === way);
    if (!w) out.skipped.push(`way: not one of ${p.ways.map(x => x.key).join(', ')}`);
    else {
      const s = said('way', () => confirmedLine.way(w));
      const chosen = { key: w.key, label: w.label, why: w.why, by: userId, at: s.at || new Date().toISOString() }, value = JSON.stringify(chosen);
      decisions.record({ ...decisions.wayRow(chosen), ...s, brandId });   // the one decision log (lib/decisions.js)
      run(`INSERT INTO brand_settings (brand_id, key, value) VALUES (?, 'way', ?) ON CONFLICT(brand_id, key) DO UPDATE SET value = excluded.value`, brandId, value);
      out.way = { key: w.key, label: w.label };
      // outreach: the brand's first list on Stage → Outreach, waiting for its key messages and its people (lib/outreach.js)
      if (w.key === 'outreach') out.way.outreach_list = outreach.ensureFor(brandId, { userId });
    }
  }
  return out;
}
// A yes, in the person's words, to what a brand already has: its current main goal, its caps or its way (confirm above does
// it only when they are set, at creation). It changes no value: it records one yes in the one decision log, with the
// values as they stand now, the quoted words, and who wrote it (a person on the page; an agent with a key from the API or
// the chat, whose words are a person's only when said_by is 'person'). about: goal, caps or way.
export function confirmCurrent(brandId, { about, words = null, said_in = null, said_by = null, userId = null } = {}) {
  const fail = (m, status = 400) => { throw Object.assign(new Error(m), { status }); };
  if (!['goal', 'caps', 'way'].includes(about)) fail('about: goal, caps or way.');
  const quoted = wordsFor(words, about);
  if (!quoted) fail('words: what the person said when they confirmed it, quoted. A yes needs their words.');
  if (said_by !== undefined && said_by !== null && !['person', 'agent'].includes(said_by)) fail('said_by: person or agent.');
  const base = { words: quoted, userId, brandId, ...(said_in ? { said_in } : {}), ...(said_by ? { wordsBy: said_by } : {}), origin: null, at: null };
  let row, value;
  if (about === 'goal') {
    const g = goals.main(brandId);
    if (!g) fail('This brand has no main goal to confirm.', 404);
    const r = one('SELECT * FROM goals WHERE id = ? AND brand_id = ?', g.id, brandId);
    row = { ...decisions.goalRow(r), kind: 'confirmed', ...base };
    value = { goal: g.name, target: g.target, until: g.until };
  } else if (about === 'caps') {
    value = { monthly_usd: spend.limits(brandId).cap, ads_usd: spend.adsCap(brandId) };
    row = { ...decisions.capsRow({ brandId, ...value, how: 'confirmed' }), ...base };
  } else {
    const w = wayOf(brandId);
    if (!w?.key) fail('This brand has no way of working picked yet.', 404);
    row = { ...decisions.wayRow(w), kind: 'way_confirmed', ...base };
    value = { key: w.key, label: w.label };
  }
  const id = decisions.record(row);
  return { about, confirmed: value, decision_id: id, words: quoted };
}
// The way of working the brand picked, or null.
export const wayOf = brandId => parse(one(`SELECT value FROM brand_settings WHERE brand_id = ? AND key = 'way'`, brandId)?.value, null);
