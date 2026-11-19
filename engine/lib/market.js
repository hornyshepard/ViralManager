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
