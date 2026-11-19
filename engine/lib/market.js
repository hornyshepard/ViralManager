// Per-brand market helpers: money, dates in the brand's time zone, language names. Pure, no I/O.
const fmt = (m, extra = {}) => new Intl.NumberFormat(m.locale, { style: 'currency', currency: m.currency, ...extra });

// grouping: false prints 1500, not 1,500 (copy that never had a thousands separator).
export const money = (amount, m, { grouping = true } = {}) => fmt(m, { minimumFractionDigits: 0, maximumFractionDigits: 2, useGrouping: grouping }).format(amount);

export const currencySymbol = (m) => fmt(m).formatToParts(0).find(p => p.type === 'currency').value;

export const currencyName = (m) => new Intl.NumberFormat('en', { style: 'currency', currency: m.currency, currencyDisplay: 'name' })
  .formatToParts(2).filter(p => p.type === 'currency').pop().value;

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Global, case-insensitive: the symbol or ISO code before or after a number ("€ 5", "5€", "EUR 5", "10 $").
export function moneyPattern(m) {
  const cur = `(?:${esc(currencySymbol(m))}|${esc(m.currency)})`;
  const num = '\\d+(?:[.,]\\d+)?';
  return new RegExp(`${cur}\\s?${num}|${num}\\s?${cur}`, 'gi');
}

export const todayIn = (tz, d = new Date()) => d.toLocaleDateString('sv-SE', { timeZone: tz || 'UTC' });

export const longDateIn = (tz, d = new Date()) =>
  d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: tz || 'UTC' });

export const languageName = (tag) => new Intl.DisplayNames(['en'], { type: 'language' }).of(new Intl.Locale(tag).language);

// Money in a row's own currency, for the brand's market m (callers pass brandCtx().market; this file stays pure):
// amount(-1234.5, 'USD', {locale: 'en-US'}) → "−$1,234.50". The minus is U+2212. No value → "–". No currency → the
// plain number, with the separators the brand's own currency uses in its locale (some locales write a currency amount
// and a plain number differently). A code Intl rejects → the number plus " CODE".
const NUM_PARTS = new Set(['minusSign', 'integer', 'group', 'decimal', 'fraction']);
const parts = (locale, cur, v) => new Intl.NumberFormat(locale, {
  style: 'currency', currency: cur, currencyDisplay: 'narrowSymbol', minimumFractionDigits: 2, maximumFractionDigits: 2,
}).formatToParts(v);
const join = (ps, keep) => ps.filter(keep).map(p => (p.type === 'minusSign' ? '−' : p.type === 'literal' ? p.value.replace(/\s/g, ' ') : p.value)).join('').trim();
export function amount(v, cur, m) {
  if (v === null || v === undefined) return '–';
  if (cur) {
    try { return join(parts(m.locale, cur, v), () => true); }
    catch { /* not an ISO code Intl knows: the plain number and the code */ }
  }
  let ps;
  try { ps = parts(m.locale, m.currency || 'USD', v); } catch { ps = parts(m.locale, 'USD', v); }
  const n = join(ps, p => NUM_PARTS.has(p.type));
  return cur ? `${n} ${cur}` : n;
}
