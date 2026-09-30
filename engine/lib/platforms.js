// Which platform a saved link belongs to, and the id we use to spot the same post saved twice.
const TIKTOK = /^https:\/\/(www\.|vm\.|vt\.|m\.)?tiktok\.com\//i;
const INSTAGRAM = /^https:\/\/(?:www\.|m\.)?instagram\.com\/(?:[\w.]+\/)?(reels?|p|tv)\/([\w-]+)/i;

export function detect(url) {
  const u = String(url || '');
  if (TIKTOK.test(u)) return { platform: 'tiktok', url: u, id: /\/video\/(\d+)/.exec(u)?.[1] || null };
  const ig = INSTAGRAM.exec(u);
  if (!ig) return null;
  // Canonical link without the share tracking (?igsh=…); /p/ and /reel/ of the same post share the id.
  const kind = ig[1].toLowerCase() === 'p' ? 'p' : 'reel';
  return { platform: 'instagram', url: `https://www.instagram.com/${kind}/${ig[2]}/`, id: `ig:${ig[2]}`, shortcode: ig[2] };
}

export const isRadarUrl = u => Boolean(detect(u));

// Instagram's own embed page for a public post (no login, no download).
export const instagramEmbed = shortcode => `https://www.instagram.com/p/${encodeURIComponent(shortcode)}/embed`;

// A count as the apps show it: "12.3K", "1,2M", "4 512", "1.234". Empty or unreadable → null.
export function parseCount(v) {
  const s = String(v ?? '').trim().replace(/\s/g, '').toUpperCase();
  if (!s) return null;
  const m = /^(\d+(?:[.,]\d+)?)([KMB])?$/.exec(s) || /^(\d{1,3}(?:[.,]\d{3})+)$/.exec(s);
  if (!m) return null;
  if (!m[2]) return Number(m[1].replace(/[.,]/g, ''));
  return Math.round(Number(m[1].replace(',', '.')) * { K: 1e3, M: 1e6, B: 1e9 }[m[2]]);
}
