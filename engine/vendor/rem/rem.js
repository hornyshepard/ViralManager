// REM (reverse-engineer-marketing) 0.1.0 at 5b78198 + engine/vendor-src/rem/vetto-patch.diff, bundled with node-html-parser 9.0.4. MIT. Do not edit: rebuild (engine/vendor-src/rem/README.md).

// src/evidence.ts
var CHANNELS = [
  "paid_meta",
  "paid_google",
  "paid_linkedin",
  "paid_reddit",
  "paid_tiktok",
  "paid_apple",
  "organic_tiktok",
  "organic_instagram",
  "organic_youtube",
  "organic_x",
  "organic_linkedin",
  "seo",
  "geo",
  "founder_led",
  "reddit_marketing",
  "community",
  "launches",
  "app_store",
  "lifecycle",
  "affiliate",
  "sales_led"
];
var EvidenceStore = class {
  items = [];
  unknowns = [];
  runs = [];
  seq = 0;
  add(e) {
    const item = { id: `E${++this.seq}`, observedAt: (/* @__PURE__ */ new Date()).toISOString(), ...e };
    this.items.push(item);
    return item;
  }
  unknown(u) {
    if (!this.unknowns.some((x2) => x2.channel === u.channel && x2.reason === u.reason)) this.unknowns.push(u);
  }
  bySource(source) {
    return this.items.filter((e) => e.source === source);
  }
  find(source, titlePrefix) {
    return this.items.find((e) => e.source === source && e.title.startsWith(titlePrefix));
  }
};

// src/analyze/scorecard.ts
var d = (e) => e?.data ?? {};
function scorecard(store) {
  const tracking = store.find("tracking", "Ad/attribution pixels") ?? store.find("tracking", "No ad pixels");
  const stack = store.find("tracking", "Marketing stack");
  const pixels = d(tracking).pixels ?? [];
  const tags = d(stack).tags ?? [];
  const has = (id) => pixels.some((p) => p.id === id) || tags.some((t) => t.id === id);
  const unknown = (c) => store.unknowns.find((u) => u.channel === c);
  const out = /* @__PURE__ */ new Map();
  const set = (channel, status, strength, signal, ev) => out.set(channel, { channel, status, strength: Math.max(0, Math.min(3, strength)), signal, evidence: ev.filter(Boolean).map((e) => e.id) });
  const meta = store.bySource("meta_ads")[0];
  if (meta) {
    const m = d(meta);
    const a = Number(m.activeNow ?? m.activeInSample ?? 0);
    const total = Number(m.totalInLibrary ?? 0);
    const longest = m.longestRunning?.[0]?.runningDays ?? m.longestRunningActive?.[0]?.runningDays ?? 0;
    if (a > 0) set("paid_meta", "active", a >= 30 ? 3 : a >= 8 ? 2 : 1, `${a} active now, ${total} in library, ${m.launchedLast30d} new in 30d; longest ran ${longest}d`, [meta]);
    else if (total > 0) set("paid_meta", "dormant", total >= 30 ? 2 : 1, `${total} ads in library, all paused (last ran ${m.lastRan ?? "?"}); longest ran ${longest}d`, [meta]);
    else set("paid_meta", "none", 0, "Meta page found, no ads in library", [meta]);
  } else pixelOnly("paid_meta", "meta_pixel", "Meta Pixel installed");
  const google = store.bySource("google_ads")[0];
  if (google) {
    const g = d(google);
    set("paid_google", g.shownLast30d > 0 ? "active" : g.estimate > 0 ? "dormant" : "none", g.estimate >= 50 ? 3 : g.estimate >= 10 ? 2 : g.estimate > 0 ? 1 : 0, `~${g.estimate} ads, ${g.shownLast30d} shown in last 30d`, [google]);
  } else pixelOnly("paid_google", "google_ads", "Google Ads conversion tag installed");
  const li = store.bySource("linkedin_ads")[0];
  const liSample = d(li).sample?.length ?? 0;
  if (li && liSample) set("paid_linkedin", "active", liSample >= 10 ? 2 : 1, `${liSample} ads by them in library sample`, [li]);
  else pixelOnly("paid_linkedin", "linkedin_insight", "LinkedIn Insight Tag installed", li);
  const apple = store.bySource("apple_ads").filter((e) => e.title.includes("App Store ads for") || e.title.includes("no ads for app"));
  if (apple.length) {
    const total = apple.reduce((n, e) => n + Number(d(e).totalAdsLastYear ?? 0), 0);
    const live = apple.reduce((n, e) => n + Number(d(e).liveInSample ?? 0), 0);
    if (total) set("paid_apple", live ? "active" : "dormant", total >= 200 ? 3 : total >= 30 ? 2 : 1, `${total.toLocaleString("en-US")} App Store ads in the EU last year, ${live} live in sample`, apple);
    else set("paid_apple", "none", 0, "No App Store ads in Apple's EU Ad Repository (other regions unknown)", apple);
  } else pixelOnly("paid_apple", "apple_search_ads", "Apple Search Ads attribution on site");
  pixelOnly("paid_tiktok", "tiktok_pixel", "TikTok Pixel installed");
  pixelOnly("paid_reddit", "reddit_pixel", "Reddit Pixel installed");
  function pixelOnly(channel, pixel, label, ev) {
    if (has(pixel)) set(channel, "likely", 1, `${label} (no ad-library confirmation)`, [tracking, ev]);
    else if (ev) set(channel, "none", 0, "No ads found and no pixel", [ev, tracking]);
    else set(channel, "unknown", 0, unknown(channel)?.reason ?? "Not checked", [tracking]);
  }
  const social = (channel, source, reachKey) => {
    const e = store.bySource(source)[0];
    if (!e) return set(channel, "unknown", 0, unknown(channel)?.reason ?? "No account found", []);
    const x2 = d(e);
    const followers = Number(x2.followers ?? 0);
    const reach = Number(x2[reachKey] ?? 0);
    const cadence = Number(x2.postsPerWeek ?? 0);
    const dormant = x2.lastPostDaysAgo != null && x2.lastPostDaysAgo > 45;
    const strength = dormant ? 0 : followers >= 1e5 || reach >= 5e4 ? 3 : followers >= 1e4 || reach >= 5e3 ? 2 : cadence >= 1 ? 1 : 0;
    set(channel, dormant ? "dormant" : cadence > 0 ? "active" : "none", strength, e.title.replace(/^[^:]+:\s*/, ""), [e]);
  };
  social("organic_tiktok", "tiktok", "medianViewsRecent");
  social("organic_instagram", "instagram", "medianLikes");
  social("organic_x", "x", "medianViews");
  const yt = store.bySource("youtube")[0];
  if (yt) {
    const subs = Number(d(yt).subscribers ?? 0);
    set("organic_youtube", subs > 0 ? "active" : "none", subs >= 1e5 ? 3 : subs >= 1e4 ? 2 : subs > 500 ? 1 : 0, yt.title.replace(/^[^:]+:\s*/, ""), [yt]);
  } else set("organic_youtube", "unknown", 0, unknown("organic_youtube")?.reason ?? "No channel found", []);
  const lic = store.bySource("linkedin")[0];
  if (lic) {
    const x2 = d(lic);
    const recent = (x2.recentPosts ?? []).filter((p) => p.date && Date.now() - Date.parse(p.date) < 30 * 864e5).length;
    set("organic_linkedin", recent ? "active" : "dormant", x2.followers >= 1e5 ? 3 : x2.followers >= 1e4 ? 2 : recent ? 1 : 0, `${x2.followers?.toLocaleString?.("en-US") ?? "?"} followers, ${recent} posts in last 30d (sample)`, [lic]);
  } else set("organic_linkedin", "unknown", 0, unknown("organic_linkedin")?.reason ?? "No company page found", []);
  const sm = store.find("seo", "Sitemap") ?? store.find("seo", "No readable sitemap");
  const top = store.find("seo", "Top Google results");
  if (sm) {
    const s = d(sm);
    const fams = (s.sections ?? []).filter((x2) => x2.programmatic).length;
    const total = s.totalUrls ?? 0;
    const strength = fams && total >= 1e3 ? 3 : (s.blogPostsLast90d ?? 0) >= 6 || total >= 300 ? 2 : total >= 30 ? 1 : 0;
    set("seo", strength ? "active" : "none", strength, `${total} indexed URLs, ${fams} programmatic families, ${s.blogPostsLast90d ?? 0} content updates/90d`, [sm, top]);
  } else set("seo", "unknown", 0, "SEO source failed", []);
  const geo = store.find("seo", "AI-search stance");
  if (geo) {
    const g = d(geo);
    const blocked = Object.entries(g.robots?.aiBots ?? {}).filter(([, v]) => v === "blocked").map(([k]) => k);
    set("geo", g.llmsTxt ? "active" : "none", g.llmsTxt ? 1 : 0, `${g.llmsTxt ? "llms.txt published" : "no llms.txt"}${blocked.length ? `; blocks ${blocked.join(", ")}` : ""}`, [geo]);
  }
  const fo = store.bySource("founders")[0];
  if (fo) {
    const list = Array.isArray(fo.data) ? fo.data : [];
    const checked = list.some((f) => f.linkedinFollowers != null || f.x?.followers != null);
    const best2 = Math.max(0, ...list.map((f) => Math.max(Number(f.linkedinFollowers ?? 0), Number(f.x?.followers ?? 0))));
    const posting = list.some((f) => f.postsRecently);
    const names = list.slice(0, 3).map((f) => f.name).join(", ");
    if (!list.length) set("founder_led", "unknown", 0, "No founder names found", [fo]);
    else if (!checked) set("founder_led", "unknown", 0, `Founders: ${names} (audience not checked)`, [fo]);
    else set("founder_led", posting ? "active" : best2 ? "dormant" : "none", best2 >= 25e3 && posting ? 3 : best2 >= 5e3 && posting ? 2 : posting ? 1 : 0, fo.title.replace(/^[^:]+:\s*/, ""), [fo]);
  } else set("founder_led", "unknown", 0, unknown("founder_led")?.reason ?? "Not checked", []);
  const rm = store.find("reddit", "Reddit marketing");
  const rmen = store.find("reddit", "Reddit mentions");
  const rseo = store.find("reddit", "Reddit threads ranking");
  if (rm) {
    const x2 = d(rm);
    const affiliated2 = (x2.affiliatedPosts?.length ?? 0) + (x2.affiliatedComments?.length ?? 0);
    const wau = Number(x2.ownSubreddit?.weeklyActive ?? 0);
    const owned = Boolean(x2.ownSubreddit?.linkedFromSite) || /brand-named/.test(x2.ownSubreddit?.note ?? "");
    const strength = affiliated2 >= 5 || owned && wau >= 5e3 ? 3 : affiliated2 >= 2 || owned && wau >= 500 ? 2 : affiliated2 || owned ? 1 : 0;
    set("reddit_marketing", strength ? "active" : has("reddit_pixel") ? "likely" : "none", strength || (has("reddit_pixel") ? 1 : 0), `${affiliated2} brand/founder posts+replies${owned ? `, r/${x2.ownSubreddit.name} ${wau.toLocaleString("en-US")} weekly active` : ""}${has("reddit_pixel") ? ", Reddit pixel" : ""}`, [rm, rseo, tracking]);
  } else set("reddit_marketing", has("reddit_pixel") ? "likely" : "unknown", has("reddit_pixel") ? 1 : 0, unknown("reddit_marketing")?.reason ?? "Not checked", [tracking]);
  if (rmen) {
    const x2 = d(rmen);
    const threads = x2.topThreads ?? [];
    const hot = threads.filter((t) => t.score >= 50).length;
    const ranking = d(rseo).length ?? 0;
    set("community", threads.length ? "active" : "none", hot >= 3 || ranking >= 5 ? 2 : threads.length >= 3 ? 1 : 0, `${rmen.title.replace(/^Reddit mentions:\s*/, "")}${ranking ? `; ${ranking} Reddit threads rank on Google` : ""}`, [rmen, rseo]);
  } else set("community", "unknown", 0, unknown("community")?.reason ?? "Not checked", []);
  const hn = store.bySource("hackernews")[0];
  const ph = store.bySource("producthunt")[0];
  const best = Math.max(0, ...d(hn).map?.((x2) => x2.points ?? 0) ?? [0]);
  const launched = best > 0 || ph || has("producthunt_badge");
  set("launches", launched ? "active" : "none", best >= 300 ? 3 : best >= 100 || ph ? 2 : launched ? 1 : 0, [hn?.title, ph?.title].filter(Boolean).join("; ") || "No HN/PH footprint", [hn, ph]);
  const app = store.bySource("appstore");
  if (app.length) {
    const ratings = Math.max(0, ...app.map((a) => Number(d(a).ratingCount ?? 0)));
    set("app_store", "active", ratings >= 1e4 ? 3 : ratings >= 1e3 ? 2 : 1, app.map((a) => a.title).join("; "), app);
  } else set("app_store", "none", 0, "No App Store / Play app found", []);
  const email = tags.filter((t) => t.category === "email");
  set("lifecycle", email.length ? "active" : "unknown", email.length ? 1 : 0, email.length ? `Email/lifecycle tools: ${email.map((t) => t.name).join(", ")}` : "No email tool visible client-side (most run server-side)", [stack]);
  const affPage = store.find("website", "Affiliate / partner program");
  const affTags = tags.filter((t) => t.category === "affiliate");
  set("affiliate", affPage || affTags.length ? "active" : "none", affPage && affTags.length ? 2 : affPage || affTags.length ? 1 : 0, [affPage && `program page${d(affPage).commission ? ` (${d(affPage).commission})` : ""}`, affTags.length && `tracked via ${affTags.map((t) => t.name).join(", ")}`].filter(Boolean).join("; ") || "No affiliate program found", [affPage, stack]);
  const demo = store.find("website", "Demo / contact-sales");
  const money = store.find("website", "Monetization");
  const salesTags = tags.filter((t) => t.implies === "sales_led");
  const contact = Boolean(d(money).contactSales);
  const salesScore = (demo ? 1 : 0) + (salesTags.length ? 1 : 0) + (contact ? 1 : 0);
  set("sales_led", salesScore ? "active" : "none", salesScore, [demo && "demo page", contact && "contact-sales tier", salesTags.length && `${salesTags.map((t) => t.name).join(", ")}`].filter(Boolean).join("; ") || "Self-serve only", [demo, money, stack]);
  return CHANNELS.map((c) => out.get(c) ?? { channel: c, status: "unknown", strength: 0, signal: "Not checked", evidence: [] });
}
function engines(card) {
  return card.filter((c) => c.strength >= 2 && (c.status === "active" || c.status === "likely")).sort((a, b) => b.strength - a.strength).slice(0, 4);
}

// src/context.ts
function addContent(ctx, items, evidenceId) {
  for (const it of items) {
    if (!it.url || ctx.content.some((c) => c.id === it.id)) continue;
    ctx.content.push({ ...it, evidence: evidenceId });
  }
}
async function runSource(ctx, source, fn) {
  const t0 = Date.now();
  try {
    await fn(ctx);
    ctx.store.runs.push({ source, status: "ok", ms: Date.now() - t0 });
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    ctx.store.runs.push({ source, status: "error", reason, ms: Date.now() - t0 });
    ctx.log(`  ! ${source}: ${reason}`);
  }
}
function skip(ctx, source, reason) {
  ctx.store.runs.push({ source, status: "skipped", reason, ms: 0 });
}

// src/harness.ts
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
function harnessDir() {
  if (process.env.REM_HARNESS_DIR) return process.env.REM_HARNESS_DIR;
  return join(dirname(fileURLToPath(import.meta.url)), "..", "harness");
}
function loadHarness(dir = harnessDir()) {
  const manifestPath = join(dir, "manifest.json");
  if (!existsSync(manifestPath)) throw new Error(`Harness manifest not found at ${manifestPath}`);
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  const files = {};
  const missing = [];
  const hash = createHash("sha256");
  for (const f of [...manifest.files].sort()) {
    const p = join(dir, f);
    if (!existsSync(p)) {
      missing.push(f);
      continue;
    }
    files[f] = readFileSync(p, "utf8");
    hash.update(`${f}\0${files[f]}\0`);
  }
  if (missing.length) throw new Error(`Harness is missing files: ${missing.join(", ")}`);
  return { version: manifest.version, sha: hash.digest("hex").slice(0, 12), dir, files };
}

// src/http.ts
import { createHash as createHash2 } from "node:crypto";
import { isIP } from "node:net";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join as join2 } from "node:path";
var UA = process.env.REM_USER_AGENT || "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0 Safari/537.36";
function assertPublicUrl(raw) {
  const u = new URL(raw);
  if (u.protocol !== "https:" && u.protocol !== "http:") throw new Error(`Blocked non-http URL: ${u.protocol}`);
  const host = u.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal") || !host.includes(".") && !isIP(host)) throw new Error(`Blocked private host: ${host}`);
  const v = isIP(host);
  if (v === 4) {
    const [a, b] = host.split(".").map(Number);
    if (a === 0 || a === 10 || a === 127 || a === 169 && b === 254 || a === 172 && b >= 16 && b <= 31 || a === 192 && b === 168 || a === 100 && b >= 64 && b <= 127 || a >= 224)
      throw new Error(`Blocked private address: ${host}`);
  } else if (v === 6) {
    if (host === "::" || host === "::1" || /^f[cd]/.test(host) || /^fe[89ab]/.test(host) || host.startsWith("::ffff:")) throw new Error(`Blocked private address: ${host}`);
  }
  return u;
}
async function safeFetch(url, init) {
  let current = url;
  for (let hop = 0; hop < 6; hop++) {
    assertPublicUrl(current);
    const res = await fetch(current, { ...init, redirect: "manual" });
    const loc = res.status >= 300 && res.status < 400 ? res.headers.get("location") : null;
    if (!loc) {
      Object.defineProperty(res, "url", { value: current });
      return res;
    }
    current = new URL(loc, current).toString();
  }
  throw new Error(`Too many redirects: ${url}`);
}
async function fetchText(url, opts = {}) {
  const res = await safeFetch(url, {
    headers: { "user-agent": UA, accept: "text/html,application/xhtml+xml,application/xml,*/*;q=0.8", ...opts.headers },
    signal: AbortSignal.timeout(opts.timeoutMs ?? 15e3)
  });
  let body = await res.text();
  const max = opts.maxBytes ?? 3e6;
  if (body.length > max) body = body.slice(0, max);
  return { url, finalUrl: res.url || url, status: res.status, contentType: res.headers.get("content-type") ?? "", body };
}
async function fetchJson(url, opts = {}) {
  const res = await safeFetch(url, {
    headers: { "user-agent": UA, accept: "application/json", ...opts.headers },
    signal: AbortSignal.timeout(opts.timeoutMs ?? 2e4)
  });
  const json = await res.json().catch(() => null);
  return { status: res.status, json };
}
var CACHE_DIR = process.env.REM_CACHE_DIR || join2(homedir(), ".cache", "reverse-engineer-marketing");
var TTL_MS = Number(process.env.REM_CACHE_TTL_HOURS ?? 24) * 36e5;
async function cached(key2, fn) {
  if (process.env.REM_NO_CACHE) return fn();
  const file = join2(CACHE_DIR, `${createHash2("sha256").update(key2).digest("hex").slice(0, 32)}.json`);
  try {
    const raw = JSON.parse(await readFile(file, "utf8"));
    if (Date.now() - raw.at < TTL_MS) return raw.value;
  } catch {
  }
  const value = await fn();
  try {
    await mkdir(CACHE_DIR, { recursive: true });
    await writeFile(file, JSON.stringify({ at: Date.now(), value }));
  } catch {
  }
  return value;
}
function clip(s, n = 400) {
  const t = typeof s === "string" ? s : s == null ? "" : String(s);
  const flat = t.replace(/\s+/g, " ").trim();
  return flat.length > n ? `${flat.slice(0, n - 1)}\u2026` : flat;
}
function median(xs) {
  const v = xs.filter((n) => Number.isFinite(n)).sort((a, b) => a - b);
  if (!v.length) return null;
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : Math.round((v[m - 1] + v[m]) / 2);
}
function perWeek(unixSeconds) {
  const t = unixSeconds.filter((n) => Number.isFinite(n) && n > 0).sort((a, b) => a - b);
  if (t.length < 2) return null;
  const spanDays = Math.max(1, (t[t.length - 1] - t[0]) / 86400);
  return Math.round(t.length / spanDays * 7 * 10) / 10;
}
function daysAgo(unixSeconds) {
  return Math.round((Date.now() / 1e3 - unixSeconds) / 86400);
}

// src/sources/paid.ts
function adLibraryLinks(brand, domain) {
  const q = encodeURIComponent(brand);
  return {
    meta: `https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=ALL&q=${q}&search_type=keyword_unordered`,
    google: domain ? `https://adstransparency.google.com/?region=anywhere&domain=${domain}` : `https://adstransparency.google.com/?region=anywhere`,
    linkedin: `https://www.linkedin.com/ad-library/search?accountOwner=${q}`,
    tiktok: `https://library.tiktok.com/ads?region=all&adv_name=${q}`,
    tiktokTopAds: `https://ads.tiktok.com/business/creativecenter/inspiration/topads/pc/en`,
    reddit: `https://www.reddit.com/search/?q=${q}`,
    x: `https://ads.x.com/ads-repository`
  };
}
async function collectPaid(ctx) {
  const { store, target, found } = ctx;
  const brand = found.brandName ?? target.brand ?? target.domain ?? "";
  const links = adLibraryLinks(brand, target.domain);
  store.unknown({ channel: "paid_tiktok", reason: "TikTok has no global ad library API; check the EU library / Creative Center by hand (TikTok pixel presence is reported under tracking)", manualCheck: links.tiktok });
  store.unknown({ channel: "paid_reddit", reason: "Reddit's ad library was shut down; Reddit pixel presence (tracking) is the only signal", manualCheck: links.reddit });
  if (!ctx.sc) {
    store.unknown({ channel: "paid_meta", reason: "SCRAPECREATORS_API_KEY not set", manualCheck: links.meta });
    store.unknown({ channel: "paid_google", reason: "SCRAPECREATORS_API_KEY not set", manualCheck: links.google });
    store.unknown({ channel: "paid_linkedin", reason: "SCRAPECREATORS_API_KEY not set", manualCheck: links.linkedin });
    return;
  }
  await Promise.allSettled([metaAds(ctx, brand, links.meta), googleAds(ctx, links.google), linkedinAds(ctx, brand, links.linkedin)]);
}
function metaMedia(snap) {
  const cards = [snap ?? {}, ...snap?.cards ?? []];
  let thumb;
  let video;
  for (const c of cards) {
    const v = (c.videos ?? [])[0] ?? c;
    video ??= v?.video_hd_url ?? v?.video_sd_url ?? void 0;
    thumb ??= v?.video_preview_image_url ?? c.images?.[0]?.resized_image_url ?? c.images?.[0]?.original_image_url ?? c.resized_image_url ?? c.original_image_url ?? void 0;
  }
  return { thumb: thumb || void 0, video: video || void 0 };
}
async function metaAds(ctx, brand, manual) {
  const sc = ctx.sc;
  const { store, found } = ctx;
  try {
    const norm2 = (s) => String(s ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
    const ig = found.socials.instagram?.toLowerCase();
    const fb = found.socials.facebook?.toLowerCase();
    const queries = [...new Set([brand, found.socials.instagram, ctx.target.domain?.split(".")[0]].filter(Boolean))];
    let page = null;
    let candidates = [];
    for (const q of queries.slice(0, 2)) {
      const search = await sc.get("/v1/facebook/adLibrary/search/companies", { query: q });
      candidates = search?.searchResults ?? [];
      page = candidates.find((p) => ig && p.ig_username?.toLowerCase() === ig) ?? candidates.find((p) => fb && (p.page_alias?.toLowerCase() === fb || norm2(p.page_alias) === norm2(fb))) ?? candidates.find((p) => norm2(p.name) === norm2(brand)) ?? null;
      if (page) break;
    }
    if (!page) {
      store.unknown({ channel: "paid_meta", reason: `No Meta page matched "${brand}" with confidence (candidates: ${candidates.slice(0, 4).map((p) => p.name).join(", ") || "none"})`, manualCheck: manual });
      return;
    }
    const [winners, all, activeOnly] = await Promise.all([
      sc.get("/v1/facebook/adLibrary/company/ads", { pageId: page.page_id, status: "ALL", sort_by: "total_impressions" }).catch(() => null),
      sc.get("/v1/facebook/adLibrary/company/ads", { pageId: page.page_id, status: "ALL" }),
      sc.get("/v1/facebook/adLibrary/company/ads", { pageId: page.page_id, status: "ACTIVE" }).catch(() => null)
    ]);
    const page2 = all?.cursor && sc.can(4) ? await sc.get("/v1/facebook/adLibrary/company/ads", { pageId: page.page_id, status: "ALL", cursor: all.cursor }).catch(() => null) : null;
    const topIds = new Set((winners?.results ?? []).slice(0, 10).map((a) => a.ad_archive_id));
    const seen = /* @__PURE__ */ new Set();
    const ads = [...winners?.results ?? [], ...all?.results ?? [], ...page2?.results ?? [], ...activeOnly?.results ?? []].filter((a) => a?.ad_archive_id && !seen.has(a.ad_archive_id) && seen.add(a.ad_archive_id));
    const total = Number(all?.searchResultsCount ?? ads.length);
    const activeTotal = Number(activeOnly?.searchResultsCount ?? ads.filter((a) => a.is_active).length);
    const now = Date.now() / 1e3;
    const ranDays = (a) => a.start_date ? Math.max(1, Math.round(((a.is_active || !a.end_date ? now : a.end_date) - a.start_date) / 86400)) : 0;
    const links = (a) => [a.snapshot?.link_url, ...a.snapshot?.extra_links ?? []];
    const view = (a) => ({
      runningDays: ranDays(a),
      active: Boolean(a.is_active),
      started: a.start_date_string?.slice(0, 10),
      ended: a.is_active ? void 0 : a.end_date_string?.slice(0, 10),
      format: a.snapshot?.display_format,
      variants: a.collation_count ?? 1,
      title: clip(a.snapshot?.title ?? a.snapshot?.cards?.[0]?.title, 140),
      body: clip(a.snapshot?.body?.text ?? a.snapshot?.cards?.[0]?.body, 400),
      cta: a.snapshot?.cta_text,
      landing: a.snapshot?.link_url,
      hasVideo: Boolean(metaMedia(a.snapshot).video),
      url: a.url
    });
    const lastRan = ads.map((a) => a.is_active ? now : a.end_date ?? 0).reduce((m, x2) => Math.max(m, x2), 0);
    const e = store.add({
      source: "meta_ads",
      kind: "observation",
      title: `Meta ads: ${total} ads in library, ${activeTotal} active now${activeTotal === 0 && total ? ` (paused \u2014 last ran ${new Date(lastRan * 1e3).toISOString().slice(0, 10)})` : ""}, ${ads.filter((a) => a.start_date && daysAgo(a.start_date) <= 30).length} launched in last 30d (sample of ${ads.length})`,
      url: `https://www.facebook.com/ads/library/?active_status=all&ad_type=all&country=ALL&view_all_page_id=${page.page_id}`,
      data: {
        page: { id: page.page_id, name: page.name, likes: page.likes, igUsername: page.ig_username, igFollowers: page.ig_followers },
        totalInLibrary: total,
        activeNow: activeTotal,
        sampled: ads.length,
        activeInSample: ads.filter((a) => a.is_active).length,
        lastRan: lastRan ? new Date(lastRan * 1e3).toISOString().slice(0, 10) : null,
        launchedLast30d: ads.filter((a) => a.start_date && daysAgo(a.start_date) <= 30).length,
        formats: tally(ads.map((a) => a.snapshot?.display_format)),
        ctas: tally(ads.map((a) => a.snapshot?.cta_text)),
        platforms: tally(ads.flatMap((a) => a.publisher_platform ?? [])),
        landingPages: tally(ads.flatMap(links).map(landingKey).filter(Boolean)),
        utmCampaigns: tally(ads.flatMap(links).map((u) => utm(u, "utm_campaign")).filter(Boolean)),
        appStoreLinks: appStoreLinkStats(ads.flatMap(links)),
        // Ads that ran longest (active or paused) are the proven winners.
        longestRunning: [...ads].sort((x2, y) => ranDays(y) - ranDays(x2)).slice(0, 8).map(view),
        longestRunningActive: ads.filter((a) => a.is_active).sort((x2, y) => ranDays(y) - ranDays(x2)).slice(0, 5).map(view),
        mostShown: (winners?.results ?? []).slice(0, 8).map(view),
        newest: [...ads].sort((x2, y) => (y.start_date ?? 0) - (x2.start_date ?? 0)).slice(0, 5).map(view)
      }
    });
    addContent(
      ctx,
      ads.map((a) => {
        const v = view(a);
        const m = metaMedia(a.snapshot);
        return {
          id: `meta:${a.ad_archive_id}`,
          platform: "meta_ads",
          kind: "ad",
          url: a.url ?? `https://www.facebook.com/ads/library/?id=${a.ad_archive_id}`,
          title: v.title || void 0,
          text: v.body || void 0,
          thumb: m.thumb,
          video: m.video,
          author: a.page_name,
          date: v.started,
          status: a.is_active ? "active" : "inactive",
          metrics: { runningDays: v.runningDays, variants: v.variants },
          tags: [topIds.has(a.ad_archive_id) ? "top by impressions" : "", v.runningDays >= 60 ? "proven (60d+)" : "", v.format, v.cta].filter(Boolean)
        };
      }),
      e.id
    );
  } catch (err) {
    store.unknown({ channel: "paid_meta", reason: errMsg(err), manualCheck: manual });
  }
}
async function googleAds(ctx, manual) {
  const { store, target } = ctx;
  if (!target.domain) return;
  try {
    let domain = target.domain;
    let res = await ctx.sc.get("/v1/google/company/ads", { domain });
    for (const alias of target.aliases ?? []) {
      if ((res?.ads ?? []).length || !ctx.sc.can(4)) break;
      domain = alias;
      res = await ctx.sc.get("/v1/google/company/ads", { domain });
    }
    const ads = res?.ads ?? [];
    const advertisers = tally(ads.map((a) => a.advertiserName));
    const lastShown = ads.map((a) => Date.parse(a.lastShown)).filter(Number.isFinite);
    const recent = lastShown.filter((t) => Date.now() - t < 30 * 864e5).length;
    const ge = store.add({
      source: "google_ads",
      kind: "observation",
      title: `Google ads: ~${res?.number_of_ads_estimate ?? ads.length} ads pointing at ${domain} (${recent} shown in last 30d), formats ${Object.keys(tally(ads.map((a) => a.format))).join("/") || "n/a"}`,
      url: `https://adstransparency.google.com/?region=anywhere&domain=${domain}`,
      data: {
        domain,
        estimate: res?.number_of_ads_estimate ?? ads.length,
        formats: tally(ads.map((a) => a.format)),
        advertisers,
        note: Object.keys(advertisers).length > 1 ? "Multiple advertiser names bid on this domain \u2014 check for resellers, affiliates or agencies." : void 0,
        shownLast30d: recent,
        sample: ads.slice(0, 8).map((a) => ({ advertiser: a.advertiserName, format: a.format, firstShown: a.firstShown?.slice(0, 10), lastShown: a.lastShown?.slice(0, 10), url: a.adUrl, image: a.imageUrl }))
      }
    });
    addContent(ctx, ads.map((a) => ({ id: `google:${a.creativeId}`, platform: "google_ads", kind: "ad", url: a.adUrl, title: `${a.format ?? "ad"} by ${a.advertiserName ?? "?"}`, thumb: a.imageUrl, author: a.advertiserName, date: a.firstShown?.slice(0, 10), status: Date.now() - Date.parse(a.lastShown) < 30 * 864e5 ? "active" : "inactive", tags: [a.format].filter(Boolean) })), ge.id);
  } catch (err) {
    store.unknown({ channel: "paid_google", reason: errMsg(err), manualCheck: manual });
  }
}
async function linkedinAds(ctx, brand, manual) {
  const { store, found } = ctx;
  try {
    const res = await ctx.sc.get("/v1/linkedin/ads/search", { company: brand });
    const all = res?.ads ?? [];
    const norm2 = (s) => (s ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
    const slug = found.socials.linkedin?.toLowerCase();
    const ads = all.filter((a) => norm2(a.advertiser) === norm2(brand) || slug && String(a.advertiserLinkedinPage ?? "").toLowerCase().includes(slug));
    if (!ads.length) {
      store.add({ source: "linkedin_ads", kind: "observation", title: `LinkedIn ads: none found for advertiser "${brand}"`, url: manual, data: { otherAdvertisersMatched: Object.keys(tally(all.map((a) => a.advertiser))).slice(0, 8) } });
      return;
    }
    const le = store.add({
      source: "linkedin_ads",
      kind: "observation",
      title: `LinkedIn ads: ${ads.length} ads by ${ads[0].advertiser} in first page (${res?.totalAds ?? "?"} fuzzy matches)`,
      url: manual,
      data: {
        adTypes: tally(ads.map((a) => a.adType)),
        ctas: tally(ads.map((a) => a.cta)),
        sample: ads.slice(0, 8).map((a) => ({ headline: clip(a.headline, 140), body: clip(a.description, 300), type: a.adType, cta: a.cta, url: a.url, impressions: a.totalImpressions, targeting: a.targeting }))
      }
    });
    addContent(ctx, ads.map((a) => ({ id: `liad:${a.id}`, platform: "linkedin_ads", kind: "ad", url: a.url, title: clip(a.headline, 140) || void 0, text: clip(a.description, 500) || void 0, thumb: a.image ?? a.imageSources?.[0] ?? a.thumbnailSources?.[0], video: a.videoSources?.[0], author: a.advertiser, date: a.startDate ?? void 0, tags: [a.adType, a.cta].filter(Boolean) })), le.id);
  } catch (err) {
    store.unknown({ channel: "paid_linkedin", reason: errMsg(err), manualCheck: manual });
  }
}
function appStoreLinkStats(urls) {
  const store = urls.filter((u) => typeof u === "string" && /(apps|itunes)\.apple\.com/.test(u));
  const param = (k) => store.map((u) => {
    try {
      return new URL(u).searchParams.get(k);
    } catch {
      return null;
    }
  }).filter(Boolean);
  const otherParams = [];
  for (const u of store) {
    try {
      for (const k of new URL(u).searchParams.keys()) if (!["ppid", "ct", "pt", "mt", "l", "ls"].includes(k)) otherParams.push(k);
    } catch {
    }
  }
  return {
    linksToAppStore: store.length,
    customProductPages: tally(param("ppid")),
    campaignTokens: tally(param("ct")),
    providerTokens: tally(param("pt")),
    otherParams: tally(otherParams)
  };
}
function tally(xs) {
  const out = {};
  for (const x2 of xs) if (typeof x2 === "string" && x2) out[x2] = (out[x2] ?? 0) + 1;
  return Object.fromEntries(Object.entries(out).sort((a, b) => b[1] - a[1]).slice(0, 12));
}
function landingKey(u) {
  if (typeof u !== "string") return null;
  try {
    const x2 = new URL(u);
    if (/^(fb\.me|l\.facebook\.com)$/.test(x2.hostname)) return null;
    return `${x2.hostname.replace(/^www\./, "")}${x2.pathname.replace(/\/$/, "")}`;
  } catch {
    return null;
  }
}
function utm(u, key2) {
  if (typeof u !== "string") return null;
  try {
    return new URL(u).searchParams.get(key2);
  } catch {
    return null;
  }
}
function errMsg(err) {
  return err instanceof Error ? err.message : String(err);
}

// src/sources/apple-ads.ts
var API = "https://adrepository.apple.com/api/v1";
var PAGE = 50;
var MAX_PAGES = 3;
var day = (s) => s ? s.slice(0, 10) : void 0;
var truthy = (v) => v === true || v === "true";
async function adsFor(appId) {
  const ql = encodeURIComponent(`type==APP;id==${appId};datePreset==LAST_YEAR`);
  const page = async (n) => (await fetchJson(`${API}/ad-repository-ads?ql=${ql}&offset=${n}&limit=${PAGE}`, { timeoutMs: 25e3 })).json;
  const first = await page(0);
  if (!first) return { ads: [], total: 0 };
  const total = first.pagination?.totalResults ?? (first.data ?? []).length;
  const lastPage = Math.max(0, Math.ceil(total / PAGE) - 1);
  const extra = [.../* @__PURE__ */ new Set([Math.floor(lastPage / 2), lastPage])].filter((n) => n > 0).slice(0, MAX_PAGES - 1);
  const rest = [];
  for (const n of extra) rest.push(await page(n).catch(() => null) ?? await page(n).catch(() => null));
  const seen = /* @__PURE__ */ new Set();
  const ads = [first, ...rest].flatMap((j) => j?.data ?? []).filter((a) => !seen.has(a.adId) && seen.add(a.adId));
  return { ads, total, start: day(first.dataStartDate), end: day(first.dataEndDate) };
}
async function collectAppleAds(ctx) {
  const { store, found, target } = ctx;
  const appIds = [...new Set([target.appleId, ...found.appStoreIds, ...store.bySource("appstore").map((e) => String(e.data?.appId ?? ""))].filter(Boolean))].slice(0, 2);
  const manual = "https://adrepository.apple.com/";
  if (!appIds.length) {
    store.unknown({ channel: "paid_apple", reason: "No iOS app found for this company, so Apple Search Ads were not checked", manualCheck: manual });
    return;
  }
  const brand = found.brandName ?? target.brand ?? "";
  for (const appId of appIds) {
    const { ads, total, start, end } = await adsFor(appId);
    if (!total) {
      store.add({ source: "apple_ads", kind: "observation", title: `Apple Search Ads: no ads for app ${appId} in Apple's EU Ad Repository (last year)`, url: manual, data: { appId, note: "The repository covers EU countries only; ads elsewhere are not visible." } });
      continue;
    }
    const endMs = end ? Date.parse(end) : Date.now();
    const live = ads.filter((a) => a.lastImpressionDate && endMs - Date.parse(a.lastImpressionDate) <= 7 * 864e5);
    const firsts = ads.map((a) => day(a.firstImpressionDate)).filter(Boolean).sort();
    const targeting = (k) => ads.filter((a) => truthy(a.audienceRefinement?.[k])).length;
    const name = ads[0]?.appName ?? appId;
    const e = store.add({
      source: "apple_ads",
      kind: "observation",
      title: `Apple Search Ads: ${total.toLocaleString("en-US")} App Store ads for ${name} in the EU over the last year (${live.length} of ${ads.length} sampled still serving)`,
      url: manual,
      data: {
        appId,
        appName: name,
        developer: ads[0]?.developerName,
        totalAdsLastYear: total,
        sampled: ads.length,
        liveInSample: live.length,
        window: { start, end },
        // Oldest sampled ad ≈ when they started buying App Store search in the EU (within the 1-year window).
        firstImpressionInSample: firsts[0],
        startedByMonth: tally(firsts.map((f) => f.slice(0, 7))),
        countries: tally(ads.map((a) => a.countryOrRegion)),
        placements: tally(ads.map((a) => a.placement)),
        formats: tally(ads.map((a) => a.format)),
        // Each subtitle is the message that ad shows under the app name — App Store copy testing in the open.
        messages: tally(ads.map((a) => clip(a.adBanner?.subtitle ?? "", 80)).filter(Boolean)),
        promotionalTexts: tally(ads.map((a) => clip(a.adBanner?.promotionalText ?? "", 120)).filter(Boolean)),
        languages: tally(ads.map((a) => a.defaultLanguageTag ?? "")),
        targeting: { age: targeting("ageTarget"), gender: targeting("genderTarget"), location: targeting("locationTarget"), customerType: targeting("customerTypeTarget"), of: ads.length },
        withVideo: ads.filter((a) => (a.adAssets ?? []).some((x2) => x2.videoUrl)).length,
        note: "Apple's Ad Repository covers App Store ads served in EU countries only (DSA). Counts outside the EU are unknown."
      }
    });
    const seen = /* @__PURE__ */ new Set();
    const cards = [...ads].sort((a, b) => String(b.lastImpressionDate).localeCompare(String(a.lastImpressionDate))).filter((a) => {
      const k = `${a.format}|${a.adBanner?.subtitle}|${a.adAssets?.[0]?.pictureUrl ?? a.adAssets?.[0]?.videoUrl ?? ""}`;
      return !seen.has(k) && seen.add(k);
    }).slice(0, 16);
    addContent(
      ctx,
      cards.map((a) => {
        const asset = (a.adAssets ?? []).find((x2) => x2.pictureUrl && x2.pictureUrl !== "null") ?? a.adAssets?.[0];
        const days = a.firstImpressionDate && a.lastImpressionDate ? Math.max(1, Math.round((Date.parse(a.lastImpressionDate) - Date.parse(a.firstImpressionDate)) / 864e5)) : void 0;
        return {
          id: `apple:${a.adId}`,
          platform: "apple_ads",
          kind: "ad",
          url: `https://adrepository.apple.com/`,
          title: `${a.appName} \u2014 ${a.adBanner?.subtitle ?? ""}`.replace(/ — $/, ""),
          text: `${a.format} \xB7 ${a.placement.replace("APPSTORE_", "").replace(/_/g, " ").toLowerCase()} \xB7 ${a.countryOrRegion}`,
          thumb: asset?.pictureUrl && asset.pictureUrl !== "null" ? asset.pictureUrl : a.adBanner?.iconPictureUrl ?? void 0,
          video: asset?.videoUrl ?? void 0,
          author: a.developerName,
          date: day(a.firstImpressionDate),
          status: live.includes(a) ? "active" : "inactive",
          metrics: { runningDays: days },
          tags: [a.countryOrRegion, a.format]
        };
      }),
      e.id
    );
  }
  if (brand.length >= 3) {
    const { json } = await fetchJson(`${API}/ad-repository-entities?name=${encodeURIComponent(brand)}&types=APP&limit=20`, { timeoutMs: 2e4 }).catch(() => ({ json: null }));
    const others = (json?.data ?? []).filter((x2) => !appIds.includes(String(x2.id)));
    if (others.length)
      store.add({
        source: "apple_ads",
        kind: "observation",
        title: `Apple Search Ads: ${others.length} other apps advertise under names like "${brand}" (copycats or brand bidders)`,
        url: manual,
        data: { apps: others.slice(0, 12).map((x2) => ({ appId: x2.id, name: x2.name, appStore: `https://apps.apple.com/app/id${x2.id}` })), note: "Same-name apps running App Store ads. Whether they bid on the brand keyword is not public." }
      });
  }
}

// src/target.ts
function parseTarget(input) {
  const raw = input.trim();
  const withScheme = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  let u;
  try {
    u = new URL(withScheme);
  } catch {
    throw new Error(`Not a URL or domain: ${input}`);
  }
  const host = u.hostname.replace(/^www\./, "").toLowerCase();
  if (host === "apps.apple.com" || host === "itunes.apple.com") {
    const id = u.pathname.match(/id(\d{6,})/)?.[1];
    if (!id) throw new Error(`Could not find an App Store id in ${input}`);
    return { input: raw, kind: "app_store", appleId: id };
  }
  if (host === "play.google.com") {
    const id = u.searchParams.get("id");
    if (!id) throw new Error(`Could not find a Play Store package id in ${input}`);
    return { input: raw, kind: "play_store", playId: id };
  }
  if (!host.includes(".")) throw new Error(`Not a URL or domain: ${input}`);
  assertPublicUrl(`https://${u.hostname}`);
  return { input: raw, kind: "website", url: `https://${u.hostname}`, domain: host, brand: brandFromDomain(host) };
}
function brandFromDomain(domain) {
  const parts = domain.replace(/^www\./, "").split(".");
  const secondLevel = parts.length > 2 && /^(co|com|org|net|ac|gov)$/.test(parts[parts.length - 2]);
  const label = parts[parts.length - (secondLevel ? 3 : 2)] ?? parts[0];
  const name = label.replace(/^(get|try|use|join)(?=[a-z]{3,})/, "").replace(/(?<=[a-z]{3,})(app|hq)$/, "") || label;
  return name.charAt(0).toUpperCase() + name.slice(1);
}
function sameSite(a, b) {
  const h = (s) => {
    try {
      return new URL(/^https?:/.test(s) ? s : `https://${s}`).hostname.replace(/^www\./, "").toLowerCase();
    } catch {
      return s.toLowerCase();
    }
  };
  const x2 = h(a);
  const y = h(b);
  return x2 === y || x2.endsWith(`.${y}`) || y.endsWith(`.${x2}`);
}

// node_modules/node-html-parser/dist/index.mjs
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __commonJSMin = (cb, mod) => () => (mod || (cb((mod = { exports: {} }).exports, mod), cb = null), mod.exports);
var __exportAll = (all, no_symbols) => {
  let target = {};
  for (var name in all) __defProp(target, name, {
    get: all[name],
    enumerable: true
  });
  if (!no_symbols) __defProp(target, Symbol.toStringTag, { value: "Module" });
  return target;
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") for (var keys = __getOwnPropNames(from), i = 0, n = keys.length, key2; i < n; i++) {
    key2 = keys[i];
    if (!__hasOwnProp.call(to, key2) && key2 !== except) __defProp(to, key2, {
      get: ((k) => from[k]).bind(null, key2),
      enumerable: !(desc = __getOwnPropDesc(from, key2)) || desc.enumerable
    });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(isNodeMode || !mod || !mod.__esModule || !__hasOwnProp.call(mod, "default") ? __defProp(target, "default", {
  value: mod,
  enumerable: true
}) : target, mod));
var decodeMap = /* @__PURE__ */ new Map([
  [0, 65533],
  [128, 8364],
  [130, 8218],
  [131, 402],
  [132, 8222],
  [133, 8230],
  [134, 8224],
  [135, 8225],
  [136, 710],
  [137, 8240],
  [138, 352],
  [139, 8249],
  [140, 338],
  [142, 381],
  [145, 8216],
  [146, 8217],
  [147, 8220],
  [148, 8221],
  [149, 8226],
  [150, 8211],
  [151, 8212],
  [152, 732],
  [153, 8482],
  [154, 353],
  [155, 8250],
  [156, 339],
  [158, 382],
  [159, 376]
]);
function replaceCodePoint(codePoint) {
  var _decodeMap$get;
  if (codePoint >= 55296 && codePoint <= 57343 || codePoint > 1114111) return 65533;
  return (_decodeMap$get = decodeMap.get(codePoint)) !== null && _decodeMap$get !== void 0 ? _decodeMap$get : codePoint;
}
function decodeBase64(input) {
  const binary = atob(input);
  const evenLength = binary.length & -2;
  const out = new Uint16Array(evenLength / 2);
  for (let index = 0, outIndex = 0; index < evenLength; index += 2) {
    const lo = binary.charCodeAt(index);
    const hi = binary.charCodeAt(index + 1);
    out[outIndex++] = lo | hi << 8;
  }
  return out;
}
var htmlDecodeTree = /* @__PURE__ */ decodeBase64("QR08ALkAAgH6AYsDNQR2BO0EPgXZBQEGLAbdBxMISQrvCmQLfQurDKQNLw4fD4YPpA+6D/IPAAAAAAAAAAAAAAAAKhBMEY8TmxUWF2EYLBkxGuAa3RsJHDscWR8YIC8jSCSIJcMl6ie3Ku8rEC0CLjoupS7kLgAIRU1hYmNmZ2xtbm9wcnN0dVQAWgBeAGUAaQBzAHcAfgCBAIQAhwCSAJoAoACsALMAbABpAGcAO4DGAMZAUAA7gCYAJkBjAHUAdABlADuAwQDBQHIiZXZlAAJhAAFpeW0AcgByAGMAO4DCAMJAEGRyAADgNdgE3XIAYQB2AGUAO4DAAMBA8CFoYZFj4SFjcgBhZAAAoFMqAAFncIsAjgBvAG4ABGFmAADgNdg43fAlbHlGdW5jdGlvbgCgYSBpAG4AZwA7gMUAxUAAAWNzpACoAHIAAOA12Jzc6SFnbgCgVCJpAGwAZABlADuAwwDDQG0AbAA7gMQAxEAABGFjZWZvcnN1xQDYANoA7QDxAPYA+QD8AAABY3LJAM8AayNzbGFzaAAAoBYidgHTANUAAKDnKmUAZAAAoAYjeQARZIABY3J0AOAA5QDrAGEidXNlAACgNSLuI291bGxpcwCgLCFhAJJjcgAA4DXYBd1wAGYAAOA12Dnd5SF2ZdhiYwDyAOoAbSJwZXEAAKBOIgAHSE9hY2RlZmhpbG9yc3UXARoBHwE6AVIBVQFiAWQBZgGCAakB6QHtAfIBYwB5ACdkUABZADuAqQCpQIABY3B5ACUBKAE1AfUhdGUGYWmg0iJ0KGFsRGlmZmVyZW50aWFsRAAAoEUhbCJleXMAAKAtIQACYWVpb0EBRAFKAU0B8iFvbgxhZABpAGwAO4DHAMdAcgBjAAhhbiJpbnQAAKAwIm8AdAAKYQABZG5ZAV0BaSJsbGEAuGB0I2VyRG90ALdg8gA5AWkAp2NyImNsZQAAAkRNUFRwAXQBeQF9AW8AdAAAoJkiaSJudXMAAKCWIuwhdXMAoJUiaSJtZXMAAKCXIm8AAAFjc4cBlAFrKndpc2VDb250b3VySW50ZWdyYWwAAKAyImUjQ3VybHkAAAFEUZwBpAFvJXVibGVRdW90ZQAAoB0gdSJvdGUAAKAZIAACbG5wdbABtgHNAdgBbwBuAGWgNyIAoHQqgAFnaXQAvAHBAcUB8iJ1ZW50AKBhIm4AdAAAoC8i7yV1ckludGVncmFsAKAuIgABZnLRAdMBAKACIe8iZHVjdACgECJuLnRlckNsb2Nrd2lzZUNvbnRvdXJJbnRlZ3JhbAAAoDMi7yFzcwCgLypjAHIAAOA12J7ccABDoNMiYQBwAACgTSKABURKU1phY2VmaW9zAAsCEgIVAhgCGwIsAjQCOQI9AnMCfwNvoEUh9CJyYWhkAKARKWMAeQACZGMAeQAFZGMAeQAPZIABZ3JzACECJQIoAuchZXIAoCEgcgAAoKEhaAB2AACg5CoAAWF5MAIzAvIhb24OYRRkbAB0oAciYQCUY3IAAOA12AfdAAFhZkECawIAAWNtRQJnAvIjaXRpY2FsAAJBREdUUAJUAl8CYwJjInV0ZQC0YG8AdAFZAloC2WJiJGxlQWN1dGUA3WJyImF2ZQBgYGkibGRlANxi7yFuZACgxCJmJWVyZW50aWFsRAAAoEYhcAR9AgAAAAAAAIECjgIAABoDZgAA4DXYO91EoagAhQKJAm8AdAAAoNwgcSJ1YWwAAKBQIuIhbGUAA0NETFJVVpkCqAK1Au8C/wIRA28AbgB0AG8AdQByAEkAbgB0AGUAZwByAGEA7ADEAW8AdAKvAgAAAACwAqhgbiNBcnJvdwAAoNMhAAFlb7kC0AJmAHQAgAFBUlQAwQLGAs0CciJyb3cAAKDQIekkZ2h0QXJyb3cAoNQhZQDlACsCbgBnAAABTFLWAugC5SFmdAABQVLcAuECciJyb3cAAKD4J+kkZ2h0QXJyb3cAoPon6SRnaHRBcnJvdwCg+SdpImdodAAAAUFU9gL7AnIicm93AACg0iFlAGUAAKCoInAAQQIGAwAAAAALA3Iicm93AACg0SFvJHduQXJyb3cAAKDVIWUlcnRpY2FsQmFyAACgJSJuAAADQUJMUlRhJAM2AzoDWgNxA3oDciJyb3cAAKGTIUJVLAMwA2EAcgAAoBMpcCNBcnJvdwAAoPUhciJldmUAEWPlIWZ00gJDAwAASwMAAFIDaSVnaHRWZWN0b3IAAKBQKWUkZVZlY3RvcgAAoF4p5SJjdG9yQqC9IWEAcgAAoFYpaSJnaHQA1AFiAwAAaQNlJGVWZWN0b3IAAKBfKeUiY3RvckKgwSFhAHIAAKBXKWUAZQBBoKQiciJyb3cAAKCnIXIAcgBvAPcAtAIAAWN0gwOHA3IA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YwAAoN8i4SFycnCgtiEAoD0pgKIqImJjZG9zACsVMBU6FT4VQRVyImNhcAAAoEgqAAFhdTQVNxVwAACgRipwAACgSipvAHQAAKCNInIAAKBFKgDgKiIA/gACYWxydksVURVuFXMVcgByAG2gtyEAoDwpeQCAAWV2dwBYFWUVaRVxAHACXxUAAAAAYxVyAGUA4wAXFXUA4wAZFWUAZQAAoM4iZSJkZ2UAAKDPImUAbgA7gKQApEBlI2Fycm93AAABbHJ7FX8V5SFmdACgtiFpImdodAAAoLchZQDkAG0VAAFjaYsVkRVvAG4AaQBuAPQAkwFuAHQAAKAxImwiY3R5AACgLSOACUFIYWJjZGVmaGlqbG9yc3R1d3oAuBW7Fb8V1RXgFegV+RUKFhUWHxZUFlcWZRbFFtsW7xb7FgUXChdyAPIAtAJhAHIAAKBlKQACZ2xyc8YVyhXOFdAV5yFlcgCgICDlIXRoAKA4IfIA9QxoAHagECAAoKMiawHZFd4VYSJyb3cAAKAPKWEA4wBfAgABYXnkFecV8iFvbg9hNGQAoUYhYW/tFfQVAAFnciEC8RVyAACgyiF0InNlcQAAoHcqgAFnbG0A/xUCFgUWO4CwALBAdABhALRjcCJ0eXYAAKCxKQABaXIOFhIW8yFodACgfykA4DXYId1hAHIAAAFschsWHRYAoMMhAKDCIYACYWVnc3YAKBauAjYWOhY+Fm0AAKHEIm9zLhY0Fm4AZABzoMQi9SFpdACgZiZhIm1tYQDdY2kAbgAAoPIiAKH3AGlvQxZRFmQAZQAAgfcAO29KFksW90BuI3RpbWVzAACgxyJuAPgAUBZjAHkAUmRjAG8CXhYAAAAAYhZyAG4AAKAeI28AcAAAoA0jgAJscHR1dwBuFnEWdRaSFp4W7CFhciRgZgAA4DXYVd0AotkCZW1wc30WhBaJFo0WcQBkoFAibwB0AACgUSJpIm51cwAAoDgi7CF1cwCgFCLxInVhcmUAoKEiYgBsAGUAYgBhAHIAdwBlAGQAZwDlANcAbgCAAWFkaAClFqoWtBZyAHIAbwD3APUMbwB3AG4AYQByAHIAbwB3APMA8xVhI3Jwb29uAAABbHK8FsAWZQBmAPQAHBZpAGcAaAD0AB4WYgHJFs8WawBhAHIAbwD3AJILbwLUFgAAAADYFnIAbgAAoB8jbwBwAACgDCOAAWNvdADhFukW7BYAAXJ55RboFgDgNdi53FVkbAAAoPYp8iFvaxFhAAFkcvMW9xZvAHQAAKDxImkA5qC/JVsSAAFhaP8WAhdyAPIANQNhAPIA1wvhIm5nbGUAoKYpAAFjaQ4XEBd5AF9k5yJyYXJyAKD/JwAJRGFjZGVmZ2xtbm9wcXJzdHV4MRc4F0YXWxcyBF4XaRd5F40XrBe0F78X2RcVGCEYLRg1GEAYAAFEbzUXgRZvAPQA+BUAAWNzPBdCF3UAdABlADuA6QDpQPQhZXIAoG4qAAJhaW95TRdQF1YXWhfyIW9uG2FyAGOgViI7gOoA6kDsIW9uAKBVIk1kbwB0ABdhAAFEcmIXZhdvAHQAAKBSIgDgNdgi3XKhmipuF3QXYQB2AGUAO4DoAOhAZKCWKm8AdAAAoJgqgKGZKmlscwCAF4UXhxfuInRlcnMAoOcjAKATIWSglSpvAHQAAKCXKoABYXBzAJMXlheiF2MAcgATYXQAeQBzogUinxcAAAAAoRdlAHQAAKAFInAAMaADIDMBqRerFwCgBCAAoAUgAAFnc7AXsRdLYXAAAKACIAABZ3C4F7sXbwBuABlhZgAA4DXYVt2AAWFscwDFF8sXzxdyAHOg1SJsAACg4yl1AHMAAKBxKmkAAKG1A2x21RfYF28AbgC1Y/VjAAJjc3V24BfoF/0XEBgAAWlv5BdWF3IAYwAAoFYiaQLuFwAAAADwF+0ADQThIW50AAFnbPUX+Rd0AHIAAKCWKuUhc3MAoJUqgAFhZWkAAxgGGAoYbABzAD1gcwB0AACgXyJ2AESgYSJEAACgeCrwImFyc2wAoOUpAAFEYRkYHRhvAHQAAKBTInIAcgAAoHEpgAFjZGkAJxgqGO0XcgAAoC8hbwD0AIwCAAFhaDEYMhi3YzuA8ADwQAABbXI5GD0YbAA7gOsA60BvAACgrCCAAWNpcABGGEgYSxhsACFgcwD0ACwEAAFlb08YVxhjAHQAYQB0AGkAbwDuABoEbgBlAG4AdABpAGEAbADlADME4Ql1GAAAgRgAAIMYiBgAAAAAoRilGAAAqhgAALsYvhjRGAAA1xgnGWwAbABpAG4AZwBkAG8AdABzAGUA8QBlF3kARGRtImFsZQAAoEAmgAFpbHIAjRiRGJ0Y7CFpZwCgA/tpApcYAAAAAJoYZwAAoAD7aQBnAACgBPsA4DXYI93sIWlnAKAB++whaWcA4GYAagCAAWFsdACvGLIYthh0AACgbSZpAGcAAKAC+24AcwAAoLElbwBmAJJh8AHCGAAAxhhmAADgNdhX3QABYWvJGMwYbADsAGsEdqDUIgCg2SphI3J0aW50AACgDSoAAWFv2hgiGQABY3PeGB8ZsQPnGP0YBRkSGRUZAAAdGbID7xjyGPQY9xj5GAAA+xg7gL0AvUAAoFMhO4C8ALxAAKBVIQCgWSEAoFshswEBGQAAAxkAoFQhAKBWIbQCCxkOGQAAAAAQGTuAvgC+QACgVyEAoFwhNQAAoFghtgEZGQAAGxkAoFohAKBdITgAAKBeIWwAAKBEIHcAbgAAoCIjYwByAADgNdi73IAIRWFiY2RlZmdpamxub3JzdHYARhlKGVoZXhlmGWkZkhmWGZkZnRmgGa0ZxhnLGc8Z4BkjGmygZyIAoIwqgAFjbXAAUBlTGVgZ9SF0ZfVhbQBhAOSgswM6FgCghipyImV2ZQAfYQABaXliGWUZcgBjAB1hM2RvAHQAIWGAoWUibHFzAMYEcBl6GfGhZSLOBAAAdhlsAGEAbgD0AN8EgKF+KmNkbACBGYQZjBljAACgqSpvAHQAb6CAKmyggioAoIQqZeDbIgD+cwAAoJQqcgAA4DXYJN3noGsirATtIWVsAKA3IWMAeQBTZIChdyJFYWoApxmpGasZAKCSKgCgpSoAoKQqAAJFYWVztBm2Gb0ZwhkAoGkicABwoIoq8iFveACgiipxoIgq8aCIKrUZaQBtAACg5yJwAGYAAOA12FjdYQB2AOUAYwIAAWNp0xnWGXIAAKAKIW0AAKFzImVs3BneGQCgjioAoJAqAIM+ADtjZGxxco0E6xn0GfgZ/BkBGgABY2nvGfEZAKCnKnIAAKB6Km8AdAAAoNci0CFhcgCglSl1ImVzdAAAoHwqgAJhZGVscwAKGvQZFhrVBCAa8AEPGgAAFBpwAHIAbwD4AFkZcgAAoHgpcQAAAWxxxAQbGmwAZQBzAPMASRlpAO0A5AQAAWVuJxouGnIjdG5lcXEAAOBpIgD+xQAsGgAFQWFiY2Vma29zeUAaQxpmGmoabRqDGocalhrCGtMacgDyAMwCAAJpbG1yShpOGlAaVBpyAHMA8ABxD2YAvWBpAGwA9AASBQABZHJYGlsaYwB5AEpkAKGUIWN3YBpkGmkAcgAAoEgpAKCtIWEAcgAAoA8h6SFyYyVhgAFhbHIAcxp7Gn8a8iF0c3WgZSZpAHQAAKBlJuwhaXAAoCYg4yFvbgCguSJyAADgNdgl3XMAAAFld4wakRphInJvdwAAoCUpYSJyb3cAAKAmKYACYW1vcHIAnxqjGqcauhq+GnIAcgAAoP8h9CFodACgOyJrAAABbHKsGrMaZSRmdGFycm93AACgqSHpJGdodGFycm93AKCqIWYAAOA12Fnd4iFhcgCgFSCAAWNsdADIGswa0BpyAADgNdi93GEAcwDoAGka8iFvaydhAAFicNca2xr1IWxsAKBDIOghZW4AoBAg4Qr2GgAA/RoAAAgbExsaGwAAIRs7GwAAAAA+G2IbmRuVG6sbAACyG80b0htjAHUAdABlADuA7QDtQAChYyBpeQEbBhtyAGMAO4DuAO5AOGQAAWN4CxsNG3kANWRjAGwAO4ChAKFAAAFmcssCFhsA4DXYJt1yAGEAdgBlADuA7ADsQIChSCFpbm8AJxsyGzYbAAFpbisbLxtuAHQAAKAMKnQAAKAtIuYhaW4AoNwpdABhAACgKSHsIWlnM2GAAWFvcABDG1sbXhuAAWNndABJG0sbWRtyACthgAFlbHAAcQVRG1UbaQBuAOUAyAVhAHIA9AByBWgAMWFmAACgtyJlAGQAtWEAoggiY2ZvdGkbbRt1G3kb4SFyZQCgBSFpAG4AdKAeImkAZQAAoN0pZABvAPQAWxsAoisiY2VscIEbhRuPG5QbYQBsAACguiIAAWdyiRuNG2UAcgDzACMQ4wCCG2EicmhrAACgFyryIW9kAKA8KgACY2dwdJ8boRukG6gbeQBRZG8AbgAvYWYAAOA12FrdYQC5Y3UAZQBzAHQAO4C/AL9AAAFjabUbuRtyAADgNdi+3G4AAKIIIkVkc3bCG8QbyBvQAwCg+SJvAHQAAKD1Inag9CIAoPMiaaBiIOwhZGUpYesB1hsAANkbYwB5AFZkbAA7gO8A70AAA2NmbW9zdeYb7hvyG/Ub+hsFHAABaXnqG+0bcgBjADVhOWRyAADgNdgn3eEhdGg3YnAAZgAA4DXYW93jAf8bAAADHHIAAOA12L/c8iFjeVhk6yFjeVRkAARhY2ZnaGpvcxUcGhwiHCYcKhwtHDAcNRzwIXBhdqC6A/BjAAFleR4cIRzkIWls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ZmdobG1vcHJzdHV3CiwNLBEsHSwnLDEsQCxLLFIsYix6LIQsjyzLLOgs7Sz/LAotcgDyAAkDYQByAACgYykAAWNyFSwbLHUAdABlADuA+gD6QPIACQ1yAOMBIywAACUseQBeZHYAZQBtYQABaXkrLDAscgBjADuA+wD7QENkgAFhYmgANyw6LD0scgDyANEO7CFhY3FhYQDyAOAOAAFpckQsSCzzIWh0AKB+KQDgNdgy3XIAYQB2AGUAO4D5APlAYQFWLF8scgAAAWxyWixcLACgvyEAoL4hbABrAACggCUAAWN0Zix2LG8CbCwAAAAAcyxyAG4AZaAcI3IAAKAcI28AcAAAoA8jcgBpAACg+CUAAWFsfiyBLGMAcgBrYTuAqACoQAABZ3CILIssbwBuAHNhZgAA4DXYZt0AA2FkaGxzdZksniynLLgsuyzFLHIAcgBvAPcACQ1vAHcAbgBhAHIAcgBvAPcA2A5hI3Jwb29uAAABbHKvLLMsZQBmAPQAWyxpAGcAaAD0AF0sdQDzAKYOaQAAocUDaGzBLMIs0mNvAG4AxWPwI2Fycm93cwCgyCGAAWNpdADRLOEs5CxvAtcsAAAAAN4scgBuAGWgHSNyAACgHSNvAHAAAKAOI24AZwBvYXIAaQAAoPklYwByAADgNdjK3IABZGlyAPMs9yz6LG8AdAAAoPAi7CFkZWlhaQBmoLUlAKC0JQABYW0DLQYtcgDyAMosbAA7gPwA/EDhIm5nbGUAoKcpgAdBQkRhY2RlZmxub3Byc3oAJy0qLTAtNC2bLZ0toS2/LcMtxy3TLdgt3C3gLfwtcgDyABADYQByAHag6CoAoOkqYQBzAOgA/gIAAW5yOC08LechcnQAoJwpgANla25wcnN0AJkpSC1NLVQtXi1iLYItYQBwAHAA4QAaHG8AdABoAGkAbgDnAKEXgAFoaXIAoSmzJFotbwBwAPQAdCVooJUh7wD4JgABaXVmLWotZwBtAOEAuygAAWJwbi14LXMjZXRuZXEAceCKIgD+AODLKgD+cyNldG5lcQBx4IsiAP4A4MwqAP4AAWhyhi2KLWUAdADhABIraSNhbmdsZQAAAWxyki2WLeUhZnQAoLIiaSJnaHQAAKCzInkAMmThIXNoAKCiIoABZWxyAKcttC24LWKiKCKuLQAAAACyLWEAcgAAoLsicQAAoFoi7CFpcACg7iIAAWJ0vC1eD2EA8gBfD3IAAOA12DPddAByAOkAlS1zAHUAAAFicM0t0C0A4IIi0iAA4IMi0iBwAGYAAOA12GfdcgBvAPAAWQt0AHIA6QCaLQABY3XkLegtcgAA4DXYy9wAAWJw7C30LW4AAAFFZXUt8S0A4IoiAP5uAAABRWV/LfktAOCLIgD+6SJnemFnAKCaKYADY2Vmb3BycwANLhAuJS4pLiMuLi40LukhcmN1YQABZGkULiEuAAFiZxguHC5hAHIAAKBfKmUAcaAnIgCgWSLlIXJwAKAYIXIAAOA12DTdcABmAADgNdho3WWgQCJhAHQA6ABqD2MAcgAA4DXYzNzjCuQRUC4AAFQuAABYLmIuAAAAAGMubS5wLnQuAAAAAIguki4AAJouJxIqEnQAcgDpAB0ScgAA4DXYNd0AAUFhWy5eLnIA8gDnAnIA8gCTB75jAAFBYWYuaS5yAPIA4AJyAPIAjAdhAPAAeh5pAHMAAKD7IoABZHB0APgReS6DLgABZmx9LoAuAOA12GnddQDzAP8RaQBtAOUABBIAAUFhiy6OLnIA8gDuAnIA8gCaBwABY3GVLgoScgAA4DXYzdwAAXB0nS6hLmwAdQDzACUScgDpACASAARhY2VmaW9zdbEuvC7ELsguzC7PLtQu2S5jAAABdXm2LrsudABlADuA/QD9QE9kAAFpecAuwy5yAGMAd2FLZG4AO4ClAKVAcgAA4DXYNt1jAHkAV2RwAGYAAOA12GrdYwByAADgNdjO3AABY23dLt8ueQBOZGwAO4D/AP9AAAVhY2RlZmhpb3N38y73Lv8uAi8MLxAvEy8YLx0vIi9jInV0ZQB6YQABYXn7Lv4u8iFvbn5hN2RvAHQAfGEAAWV0Bi8KL3QAcgDmAB8QYQC2Y3IAAOA12DfdYwB5ADZk5yJyYXJyAKDdIXAAZgAA4DXYa91jAHIAAOA12M/cAAFqbiYvKC8AoA0gagAAoAwg");
var BinTrieFlags;
(function(BinTrieFlags2) {
  BinTrieFlags2[BinTrieFlags2["VALUE_LENGTH"] = 49152] = "VALUE_LENGTH";
  BinTrieFlags2[BinTrieFlags2["FLAG13"] = 8192] = "FLAG13";
  BinTrieFlags2[BinTrieFlags2["BRANCH_LENGTH"] = 8064] = "BRANCH_LENGTH";
  BinTrieFlags2[BinTrieFlags2["JUMP_TABLE"] = 127] = "JUMP_TABLE";
})(BinTrieFlags || (BinTrieFlags = {}));
function _typeof(o) {
  "@babel/helpers - typeof";
  return _typeof = "function" == typeof Symbol && "symbol" == typeof Symbol.iterator ? function(o2) {
    return typeof o2;
  } : function(o2) {
    return o2 && "function" == typeof Symbol && o2.constructor === Symbol && o2 !== Symbol.prototype ? "symbol" : typeof o2;
  }, _typeof(o);
}
function toPrimitive(t, r) {
  if ("object" != _typeof(t) || !t) return t;
  var e = t[Symbol.toPrimitive];
  if (void 0 !== e) {
    var i = e.call(t, r || "default");
    if ("object" != _typeof(i)) return i;
    throw new TypeError("@@toPrimitive must return a primitive value.");
  }
  return ("string" === r ? String : Number)(t);
}
function toPropertyKey(t) {
  var i = toPrimitive(t, "string");
  return "symbol" == _typeof(i) ? i : i + "";
}
function _defineProperty(e, r, t) {
  return (r = toPropertyKey(r)) in e ? Object.defineProperty(e, r, {
    value: t,
    enumerable: true,
    configurable: true,
    writable: true
  }) : e[r] = t, e;
}
var CharCodes;
(function(CharCodes2) {
  CharCodes2[CharCodes2["NUM"] = 35] = "NUM";
  CharCodes2[CharCodes2["SEMI"] = 59] = "SEMI";
  CharCodes2[CharCodes2["EQUALS"] = 61] = "EQUALS";
  CharCodes2[CharCodes2["ZERO"] = 48] = "ZERO";
  CharCodes2[CharCodes2["NINE"] = 57] = "NINE";
  CharCodes2[CharCodes2["LOWER_A"] = 97] = "LOWER_A";
  CharCodes2[CharCodes2["LOWER_F"] = 102] = "LOWER_F";
  CharCodes2[CharCodes2["LOWER_X"] = 120] = "LOWER_X";
  CharCodes2[CharCodes2["LOWER_Z"] = 122] = "LOWER_Z";
  CharCodes2[CharCodes2["UPPER_A"] = 65] = "UPPER_A";
  CharCodes2[CharCodes2["UPPER_F"] = 70] = "UPPER_F";
  CharCodes2[CharCodes2["UPPER_Z"] = 90] = "UPPER_Z";
})(CharCodes || (CharCodes = {}));
var TO_LOWER_BIT = 32;
function isNumber(code) {
  return code >= CharCodes.ZERO && code <= CharCodes.NINE;
}
function isHexadecimalCharacter(code) {
  return code >= CharCodes.UPPER_A && code <= CharCodes.UPPER_F || code >= CharCodes.LOWER_A && code <= CharCodes.LOWER_F;
}
function isAsciiAlphaNumeric(code) {
  return code >= CharCodes.UPPER_A && code <= CharCodes.UPPER_Z || code >= CharCodes.LOWER_A && code <= CharCodes.LOWER_Z || isNumber(code);
}
function isEntityInAttributeInvalidEnd(code) {
  return code === CharCodes.EQUALS || isAsciiAlphaNumeric(code);
}
var EntityDecoderState;
(function(EntityDecoderState2) {
  EntityDecoderState2[EntityDecoderState2["EntityStart"] = 0] = "EntityStart";
  EntityDecoderState2[EntityDecoderState2["NumericStart"] = 1] = "NumericStart";
  EntityDecoderState2[EntityDecoderState2["NumericDecimal"] = 2] = "NumericDecimal";
  EntityDecoderState2[EntityDecoderState2["NumericHex"] = 3] = "NumericHex";
  EntityDecoderState2[EntityDecoderState2["NamedEntity"] = 4] = "NamedEntity";
})(EntityDecoderState || (EntityDecoderState = {}));
var DecodingMode;
(function(DecodingMode2) {
  DecodingMode2[DecodingMode2["Legacy"] = 0] = "Legacy";
  DecodingMode2[DecodingMode2["Strict"] = 1] = "Strict";
  DecodingMode2[DecodingMode2["Attribute"] = 2] = "Attribute";
})(DecodingMode || (DecodingMode = {}));
var EntityDecoder = class {
  constructor(decodeTree, emitCodePoint, errors) {
    _defineProperty(this, "decodeTree", void 0);
    _defineProperty(this, "emitCodePoint", void 0);
    _defineProperty(this, "errors", void 0);
    _defineProperty(
      this,
      /** The current state of the decoder. */
      "state",
      EntityDecoderState.EntityStart
    );
    _defineProperty(
      this,
      /** Characters that were consumed while parsing an entity. */
      "consumed",
      1
    );
    _defineProperty(
      this,
      /**
      * The result of the entity.
      *
      * Either the result index of a numeric entity, or the codepoint of a
      * numeric entity.
      */
      "result",
      0
    );
    _defineProperty(
      this,
      /** The current index in the decode tree. */
      "treeIndex",
      0
    );
    _defineProperty(
      this,
      /** The number of characters that were consumed in excess. */
      "excess",
      1
    );
    _defineProperty(
      this,
      /** The mode in which the decoder is operating. */
      "decodeMode",
      DecodingMode.Strict
    );
    _defineProperty(
      this,
      /** The number of characters that have been consumed in the current run. */
      "runConsumed",
      0
    );
    this.decodeTree = decodeTree;
    this.emitCodePoint = emitCodePoint;
    this.errors = errors;
  }
  /**
  * Resets the instance to make it reusable.
  * @param decodeMode Entity decoding mode to use.
  */
  startEntity(decodeMode) {
    this.decodeMode = decodeMode;
    this.state = EntityDecoderState.EntityStart;
    this.result = 0;
    this.treeIndex = 0;
    this.excess = 1;
    this.consumed = 1;
    this.runConsumed = 0;
  }
  /**
  * Write an entity to the decoder. This can be called multiple times with partial entities.
  * If the entity is incomplete, the decoder will return -1.
  *
  * Mirrors the implementation of `getDecoder`, but with the ability to stop decoding if the
  * entity is incomplete, and resume when the next string is written.
  * @param input The string containing the entity (or a continuation of the entity).
  * @param offset The offset at which the entity begins. Should be 0 if this is not the first call.
  * @returns The number of characters that were consumed, or -1 if the entity is incomplete.
  */
  write(input, offset) {
    switch (this.state) {
      case EntityDecoderState.EntityStart:
        if (input.charCodeAt(offset) === CharCodes.NUM) {
          this.state = EntityDecoderState.NumericStart;
          this.consumed += 1;
          return this.stateNumericStart(input, offset + 1);
        }
        this.state = EntityDecoderState.NamedEntity;
        return this.stateNamedEntity(input, offset);
      case EntityDecoderState.NumericStart:
        return this.stateNumericStart(input, offset);
      case EntityDecoderState.NumericDecimal:
        return this.stateNumericDecimal(input, offset);
      case EntityDecoderState.NumericHex:
        return this.stateNumericHex(input, offset);
      case EntityDecoderState.NamedEntity:
        return this.stateNamedEntity(input, offset);
    }
  }
  /**
  * Switches between the numeric decimal and hexadecimal states.
  *
  * Equivalent to the `Numeric character reference state` in the HTML spec.
  * @param input The string containing the entity (or a continuation of the entity).
  * @param offset The current offset.
  * @returns The number of characters that were consumed, or -1 if the entity is incomplete.
  */
  stateNumericStart(input, offset) {
    if (offset >= input.length) return -1;
    if ((input.charCodeAt(offset) | TO_LOWER_BIT) === CharCodes.LOWER_X) {
      this.state = EntityDecoderState.NumericHex;
      this.consumed += 1;
      return this.stateNumericHex(input, offset + 1);
    }
    this.state = EntityDecoderState.NumericDecimal;
    return this.stateNumericDecimal(input, offset);
  }
  /**
  * Parses a hexadecimal numeric entity.
  *
  * Equivalent to the `Hexademical character reference state` in the HTML spec.
  * @param input The string containing the entity (or a continuation of the entity).
  * @param offset The current offset.
  * @returns The number of characters that were consumed, or -1 if the entity is incomplete.
  */
  stateNumericHex(input, offset) {
    while (offset < input.length) {
      const char = input.charCodeAt(offset);
      if (isNumber(char) || isHexadecimalCharacter(char)) {
        const digit = char <= CharCodes.NINE ? char - CharCodes.ZERO : (char | TO_LOWER_BIT) - CharCodes.LOWER_A + 10;
        this.result = this.result * 16 + digit;
        this.consumed++;
        offset++;
      } else return this.emitNumericEntity(char, 3);
    }
    return -1;
  }
  /**
  * Parses a decimal numeric entity.
  *
  * Equivalent to the `Decimal character reference state` in the HTML spec.
  * @param input The string containing the entity (or a continuation of the entity).
  * @param offset The current offset.
  * @returns The number of characters that were consumed, or -1 if the entity is incomplete.
  */
  stateNumericDecimal(input, offset) {
    while (offset < input.length) {
      const char = input.charCodeAt(offset);
      if (isNumber(char)) {
        this.result = this.result * 10 + (char - CharCodes.ZERO);
        this.consumed++;
        offset++;
      } else return this.emitNumericEntity(char, 2);
    }
    return -1;
  }
  /**
  * Validate and emit a numeric entity.
  *
  * Implements the logic from the `Hexademical character reference start
  * state` and `Numeric character reference end state` in the HTML spec.
  * @param lastCp The last code point of the entity. Used to see if the
  *               entity was terminated with a semicolon.
  * @param expectedLength The minimum number of characters that should be
  *                       consumed. Used to validate that at least one digit
  *                       was consumed.
  * @returns The number of characters that were consumed.
  */
  emitNumericEntity(lastCp, expectedLength) {
    if (this.consumed <= expectedLength) {
      var _this$errors;
      (_this$errors = this.errors) === null || _this$errors === void 0 || _this$errors.absenceOfDigitsInNumericCharacterReference(this.consumed);
      return 0;
    }
    if (lastCp === CharCodes.SEMI) this.consumed += 1;
    else if (this.decodeMode === DecodingMode.Strict) return 0;
    this.emitCodePoint(replaceCodePoint(this.result), this.consumed);
    if (this.errors) {
      if (lastCp !== CharCodes.SEMI) this.errors.missingSemicolonAfterCharacterReference();
      this.errors.validateNumericCharacterReference(this.result);
    }
    return this.consumed;
  }
  /**
  * Parses a named entity.
  *
  * Equivalent to the `Named character reference state` in the HTML spec.
  * @param input The string containing the entity (or a continuation of the entity).
  * @param offset The current offset.
  * @returns The number of characters that were consumed, or -1 if the entity is incomplete.
  */
  stateNamedEntity(input, offset) {
    const { decodeTree } = this;
    let current = decodeTree[this.treeIndex];
    let valueLength = (current & BinTrieFlags.VALUE_LENGTH) >> 14;
    while (offset < input.length) {
      if (valueLength === 0 && (current & BinTrieFlags.FLAG13) !== 0) {
        const runLength = (current & BinTrieFlags.BRANCH_LENGTH) >> 7;
        if (this.runConsumed === 0) {
          const firstChar = current & BinTrieFlags.JUMP_TABLE;
          if (input.charCodeAt(offset) !== firstChar) return this.result === 0 ? 0 : this.emitNotTerminatedNamedEntity();
          offset++;
          this.excess++;
          this.runConsumed++;
        }
        while (this.runConsumed < runLength) {
          if (offset >= input.length) return -1;
          const charIndexInPacked = this.runConsumed - 1;
          const packedWord = decodeTree[this.treeIndex + 1 + (charIndexInPacked >> 1)];
          const expectedChar = charIndexInPacked % 2 === 0 ? packedWord & 255 : packedWord >> 8 & 255;
          if (input.charCodeAt(offset) !== expectedChar) {
            this.runConsumed = 0;
            return this.result === 0 ? 0 : this.emitNotTerminatedNamedEntity();
          }
          offset++;
          this.excess++;
          this.runConsumed++;
        }
        this.runConsumed = 0;
        this.treeIndex += 1 + (runLength >> 1);
        current = decodeTree[this.treeIndex];
        valueLength = (current & BinTrieFlags.VALUE_LENGTH) >> 14;
      }
      if (offset >= input.length) break;
      const char = input.charCodeAt(offset);
      if (char === CharCodes.SEMI && valueLength !== 0 && (current & BinTrieFlags.FLAG13) !== 0) return this.emitNamedEntityData(this.treeIndex, valueLength, this.consumed + this.excess);
      this.treeIndex = determineBranch(decodeTree, current, this.treeIndex + Math.max(1, valueLength), char);
      if (this.treeIndex < 0) return this.result === 0 || this.decodeMode === DecodingMode.Attribute && (valueLength === 0 || isEntityInAttributeInvalidEnd(char)) ? 0 : this.emitNotTerminatedNamedEntity();
      current = decodeTree[this.treeIndex];
      valueLength = (current & BinTrieFlags.VALUE_LENGTH) >> 14;
      if (valueLength !== 0) {
        if (char === CharCodes.SEMI) return this.emitNamedEntityData(this.treeIndex, valueLength, this.consumed + this.excess);
        if (this.decodeMode !== DecodingMode.Strict && (current & BinTrieFlags.FLAG13) === 0) {
          this.result = this.treeIndex;
          this.consumed += this.excess;
          this.excess = 0;
        }
      }
      offset++;
      this.excess++;
    }
    return -1;
  }
  /**
  * Emit a named entity that was not terminated with a semicolon.
  * @returns The number of characters consumed.
  */
  emitNotTerminatedNamedEntity() {
    var _this$errors2;
    const { result, decodeTree } = this;
    const valueLength = (decodeTree[result] & BinTrieFlags.VALUE_LENGTH) >> 14;
    this.emitNamedEntityData(result, valueLength, this.consumed);
    (_this$errors2 = this.errors) === null || _this$errors2 === void 0 || _this$errors2.missingSemicolonAfterCharacterReference();
    return this.consumed;
  }
  /**
  * Emit a named entity.
  * @param result The index of the entity in the decode tree.
  * @param valueLength The number of bytes in the entity.
  * @param consumed The number of characters consumed.
  * @returns The number of characters consumed.
  */
  emitNamedEntityData(result, valueLength, consumed) {
    const { decodeTree } = this;
    this.emitCodePoint(valueLength === 1 ? decodeTree[result] & ~(BinTrieFlags.VALUE_LENGTH | BinTrieFlags.FLAG13) : decodeTree[result + 1], consumed);
    if (valueLength === 3) this.emitCodePoint(decodeTree[result + 2], consumed);
    return consumed;
  }
  /**
  * Signal to the parser that the end of the input was reached.
  *
  * Remaining data will be emitted and relevant errors will be produced.
  * @returns The number of characters consumed.
  */
  end() {
    switch (this.state) {
      case EntityDecoderState.NamedEntity:
        return this.result !== 0 && (this.decodeMode !== DecodingMode.Attribute || this.result === this.treeIndex) ? this.emitNotTerminatedNamedEntity() : 0;
      case EntityDecoderState.NumericDecimal:
        return this.emitNumericEntity(0, 2);
      case EntityDecoderState.NumericHex:
        return this.emitNumericEntity(0, 3);
      case EntityDecoderState.NumericStart:
        var _this$errors3;
        (_this$errors3 = this.errors) === null || _this$errors3 === void 0 || _this$errors3.absenceOfDigitsInNumericCharacterReference(this.consumed);
        return 0;
      case EntityDecoderState.EntityStart:
        return 0;
    }
  }
};
function getDecoder(decodeTree) {
  let returnValue = "";
  const decoder = new EntityDecoder(decodeTree, (data) => returnValue += String.fromCodePoint(data));
  return function decodeWithTrie(input, decodeMode) {
    let lastIndex = 0;
    let offset = 0;
    while ((offset = input.indexOf("&", offset)) >= 0) {
      returnValue += input.slice(lastIndex, offset);
      decoder.startEntity(decodeMode);
      const length = decoder.write(input, offset + 1);
      if (length < 0) {
        lastIndex = offset + decoder.end();
        break;
      }
      lastIndex = offset + length;
      offset = length === 0 ? lastIndex + 1 : lastIndex;
    }
    const result = returnValue + input.slice(lastIndex);
    returnValue = "";
    return result;
  };
}
function determineBranch(decodeTree, current, nodeIndex, char) {
  const branchCount = (current & BinTrieFlags.BRANCH_LENGTH) >> 7;
  const jumpOffset = current & BinTrieFlags.JUMP_TABLE;
  if (branchCount === 0) return jumpOffset !== 0 && char === jumpOffset ? nodeIndex : -1;
  if (jumpOffset) {
    const value = char - jumpOffset;
    return value < 0 || value >= branchCount ? -1 : decodeTree[nodeIndex + value] - 1;
  }
  const packedKeySlots = branchCount + 1 >> 1;
  let lo = 0;
  let hi = branchCount - 1;
  while (lo <= hi) {
    const mid = lo + hi >>> 1;
    const midKey = decodeTree[nodeIndex + (mid >> 1)] >> (mid & 1) * 8 & 255;
    if (midKey < char) lo = mid + 1;
    else if (midKey > char) hi = mid - 1;
    else return decodeTree[nodeIndex + packedKeySlots + mid];
  }
  return -1;
}
var htmlDecoder = /* @__PURE__ */ getDecoder(htmlDecodeTree);
function decodeHTML(htmlString, mode = DecodingMode.Legacy) {
  return htmlDecoder(htmlString, mode);
}
var xmlCodeMap$1 = /* @__PURE__ */ new Map([
  [34, "&quot;"],
  [38, "&amp;"],
  [39, "&apos;"],
  [60, "&lt;"],
  [62, "&gt;"]
]);
var getCodePoint$1 = typeof String.prototype.codePointAt === "function" ? (input, index) => input.codePointAt(index) : (c, index) => (c.charCodeAt(index) & 64512) === 55296 ? (c.charCodeAt(index) - 55296) * 1024 + c.charCodeAt(index + 1) - 56320 + 65536 : c.charCodeAt(index);
var XML_BITSET_VALUE = 1342177476;
function encodeXML$1(input) {
  let out;
  let last = 0;
  const { length } = input;
  for (let index = 0; index < length; index++) {
    const char = input.charCodeAt(index);
    if (char < 128 && ((1342177476 >>> char & 1) === 0 || char >= 64 || char < 32)) continue;
    if (out === void 0) out = input.substring(0, index);
    else if (last !== index) out += input.substring(last, index);
    if (char < 64) {
      out += xmlCodeMap$1.get(char);
      last = index + 1;
      continue;
    }
    const cp = getCodePoint$1(input, index);
    out += `&#x${cp.toString(16)};`;
    if (cp !== char) index++;
    last = index + 1;
  }
  if (out === void 0) return input;
  if (last < length) out += input.substr(last);
  return out;
}
function getEscaper$1(regex, map) {
  return function escape(data) {
    let match;
    let lastIndex = 0;
    let result = "";
    while (match = regex.exec(data)) {
      if (lastIndex !== match.index) result += data.substring(lastIndex, match.index);
      result += map.get(match[0].charCodeAt(0));
      lastIndex = match.index + 1;
    }
    return result + data.substring(lastIndex);
  };
}
var escapeUTF8$1 = /* @__PURE__ */ getEscaper$1(/["&'<>]/g, xmlCodeMap$1);
var escapeAttribute$1 = /* @__PURE__ */ getEscaper$1(/["&\u00A0]/g, /* @__PURE__ */ new Map([
  [34, "&quot;"],
  [38, "&amp;"],
  [160, "&nbsp;"]
]));
var escapeText$1 = /* @__PURE__ */ getEscaper$1(/[&<>\u00A0]/g, /* @__PURE__ */ new Map([
  [38, "&amp;"],
  [60, "&lt;"],
  [62, "&gt;"],
  [160, "&nbsp;"]
]));
function parseEncodeTrie(serialized) {
  const top = /* @__PURE__ */ new Map();
  const totalLength = serialized.length;
  let cursor = 0;
  let lastTopKey = -1;
  function readDiff() {
    const start = cursor;
    while (cursor < totalLength) {
      const char = serialized.charAt(cursor);
      if ((char < "0" || char > "9") && (char < "a" || char > "z")) break;
      cursor++;
    }
    if (cursor === start) return 0;
    return Number.parseInt(serialized.slice(start, cursor), 36);
  }
  function readEntity() {
    if (serialized[cursor] !== "&") throw new Error(`Child entry missing value near index ${cursor}`);
    const start = cursor;
    const end = serialized.indexOf(";", cursor + 1);
    if (end === -1) throw new Error(`Unterminated entity starting at index ${start}`);
    cursor = end + 1;
    return serialized.slice(start, cursor);
  }
  while (cursor < totalLength) {
    const keyDiff = readDiff();
    const key2 = lastTopKey === -1 ? keyDiff : lastTopKey + keyDiff + 1;
    let value;
    if (serialized[cursor] === "&") value = readEntity();
    if (serialized[cursor] === "{") {
      cursor++;
      let diff = readDiff();
      let childKey = diff;
      const firstValue = readEntity();
      if (serialized[cursor] === "{") throw new Error("Unexpected nested '{' beyond depth 2");
      if (serialized[cursor] === "}") {
        top.set(key2, {
          value,
          next: childKey,
          nextValue: firstValue
        });
        cursor++;
      } else {
        const childMap = /* @__PURE__ */ new Map([[childKey, firstValue]]);
        let lastChildKey = childKey;
        while (cursor < totalLength && serialized[cursor] !== "}") {
          diff = readDiff();
          childKey = lastChildKey + diff + 1;
          const childValue = readEntity();
          if (serialized[cursor] === "{") throw new Error("Unexpected nested '{' beyond depth 2");
          childMap.set(childKey, childValue);
          lastChildKey = childKey;
        }
        if (serialized[cursor] !== "}") throw new Error("Unterminated child block");
        cursor++;
        top.set(key2, {
          value,
          next: childMap
        });
      }
    } else if (value === void 0) throw new Error(`Malformed encode trie: missing value at index ${cursor}`);
    else top.set(key2, value);
    lastTopKey = key2;
  }
  return top;
}
var htmlTrie = /* @__PURE__ */ parseEncodeTrie("9&Tab;&NewLine;m&excl;&quot;&num;&dollar;&percnt;&amp;&apos;&lpar;&rpar;&ast;&plus;&comma;1&period;&sol;a&colon;&semi;&lt;{6he&nvlt;}&equals;{6hx&bne;}&gt;{6he&nvgt;}&quest;&commat;q&lbrack;&bsol;&rbrack;&Hat;&lowbar;&DiacriticalGrave;5{2y&fjlig;}k&lbrace;&verbar;&rbrace;y&nbsp;&iexcl;&cent;&pound;&curren;&yen;&brvbar;&sect;&die;&copy;&ordf;&laquo;&not;&shy;&circledR;&macr;&deg;&PlusMinus;&sup2;&sup3;&acute;&micro;&para;&centerdot;&cedil;&sup1;&ordm;&raquo;&frac14;&frac12;&frac34;&iquest;&Agrave;&Aacute;&Acirc;&Atilde;&Auml;&angst;&AElig;&Ccedil;&Egrave;&Eacute;&Ecirc;&Euml;&Igrave;&Iacute;&Icirc;&Iuml;&ETH;&Ntilde;&Ograve;&Oacute;&Ocirc;&Otilde;&Ouml;&times;&Oslash;&Ugrave;&Uacute;&Ucirc;&Uuml;&Yacute;&THORN;&szlig;&agrave;&aacute;&acirc;&atilde;&auml;&aring;&aelig;&ccedil;&egrave;&eacute;&ecirc;&euml;&igrave;&iacute;&icirc;&iuml;&eth;&ntilde;&ograve;&oacute;&ocirc;&otilde;&ouml;&div;&oslash;&ugrave;&uacute;&ucirc;&uuml;&yacute;&thorn;&yuml;&Amacr;&amacr;&Abreve;&abreve;&Aogon;&aogon;&Cacute;&cacute;&Ccirc;&ccirc;&Cdot;&cdot;&Ccaron;&ccaron;&Dcaron;&dcaron;&Dstrok;&dstrok;&Emacr;&emacr;2&Edot;&edot;&Eogon;&eogon;&Ecaron;&ecaron;&Gcirc;&gcirc;&Gbreve;&gbreve;&Gdot;&gdot;&Gcedil;1&Hcirc;&hcirc;&Hstrok;&hstrok;&Itilde;&itilde;&Imacr;&imacr;2&Iogon;&iogon;&Idot;&imath;&IJlig;&ijlig;&Jcirc;&jcirc;&Kcedil;&kcedil;&kgreen;&Lacute;&lacute;&Lcedil;&lcedil;&Lcaron;&lcaron;&Lmidot;&lmidot;&Lstrok;&lstrok;&Nacute;&nacute;&Ncedil;&ncedil;&Ncaron;&ncaron;&napos;&ENG;&eng;&Omacr;&omacr;2&Odblac;&odblac;&OElig;&oelig;&Racute;&racute;&Rcedil;&rcedil;&Rcaron;&rcaron;&Sacute;&sacute;&Scirc;&scirc;&Scedil;&scedil;&Scaron;&scaron;&Tcedil;&tcedil;&Tcaron;&tcaron;&Tstrok;&tstrok;&Utilde;&utilde;&Umacr;&umacr;&Ubreve;&ubreve;&Uring;&uring;&Udblac;&udblac;&Uogon;&uogon;&Wcirc;&wcirc;&Ycirc;&ycirc;&Yuml;&Zacute;&zacute;&Zdot;&zdot;&Zcaron;&zcaron;j&fnof;y&imped;1r&gacute;1t&jmath;3y&circ;&caron;g&breve;&DiacriticalDot;&ring;&ogon;&DiacriticalTilde;&dblac;1f&DownBreve;3j&Alpha;&Beta;&Gamma;&Delta;&Epsilon;&Zeta;&Eta;&Theta;&Iota;&Kappa;&Lambda;&Mu;&Nu;&Xi;&Omicron;&Pi;&Rho;1&Sigma;&Tau;&Upsilon;&Phi;&Chi;&Psi;&ohm;7&alpha;&beta;&gamma;&delta;&epsi;&zeta;&eta;&theta;&iota;&kappa;&lambda;&mu;&nu;&xi;&omicron;&pi;&rho;&sigmaf;&sigma;&tau;&upsi;&phi;&chi;&psi;&omega;7&thetasym;&Upsi;2&phiv;&piv;5&Gammad;&digamma;i&kappav;&rhov;3&epsiv;&backepsilon;a&IOcy;&DJcy;&GJcy;&Jukcy;&DScy;&Iukcy;&YIcy;&Jsercy;&LJcy;&NJcy;&TSHcy;&KJcy;1&Ubrcy;&DZcy;&Acy;&Bcy;&Vcy;&Gcy;&Dcy;&IEcy;&ZHcy;&Zcy;&Icy;&Jcy;&Kcy;&Lcy;&Mcy;&Ncy;&Ocy;&Pcy;&Rcy;&Scy;&Tcy;&Ucy;&Fcy;&KHcy;&TScy;&CHcy;&SHcy;&SHCHcy;&HARDcy;&Ycy;&SOFTcy;&Ecy;&YUcy;&YAcy;&acy;&bcy;&vcy;&gcy;&dcy;&iecy;&zhcy;&zcy;&icy;&jcy;&kcy;&lcy;&mcy;&ncy;&ocy;&pcy;&rcy;&scy;&tcy;&ucy;&fcy;&khcy;&tscy;&chcy;&shcy;&shchcy;&hardcy;&ycy;&softcy;&ecy;&yucy;&yacy;1&iocy;&djcy;&gjcy;&jukcy;&dscy;&iukcy;&yicy;&jsercy;&ljcy;&njcy;&tshcy;&kjcy;1&ubrcy;&dzcy;5gi&ensp;&emsp;&emsp13;&emsp14;1&numsp;&puncsp;&ThinSpace;&hairsp;&NegativeMediumSpace;&zwnj;&zwj;&lrm;&rlm;&dash;2&ndash;&mdash;&horbar;&Verbar;1&lsquo;&CloseCurlyQuote;&lsquor;1&ldquo;&CloseCurlyDoubleQuote;&bdquo;1&dagger;&Dagger;&bull;2&nldr;&hellip;9&permil;&pertenk;&prime;&Prime;&tprime;&backprime;3&lsaquo;&rsaquo;3&oline;2&caret;1&hybull;&frasl;a&bsemi;7&qprime;7&MediumSpace;{6bu&ThickSpace;}&NoBreak;&af;&InvisibleTimes;&ic;20&euro;1a&tdot;&DotDot;11&complexes;2&incare;4&gscr;&hamilt;&Hfr;&Hopf;&planckh;&hbar;&imagline;&Ifr;&lagran;&ell;1&naturals;&numero;&copysr;&weierp;&Popf;&Qopf;&realine;&real;&reals;&rx;3&trade;1&integers;2&mho;&zeetrf;&iiota;2&bernou;&Cayleys;1&escr;&Escr;&Fouriertrf;1&Mellintrf;&order;&alefsym;&beth;&gimel;&daleth;c&CapitalDifferentialD;&dd;&ee;&ii;a&frac13;&frac23;&frac15;&frac25;&frac35;&frac45;&frac16;&frac56;&frac18;&frac38;&frac58;&frac78;1d&larr;&ShortUpArrow;&rarr;&darr;&harr;&updownarrow;&nwarr;&nearr;&LowerRightArrow;&LowerLeftArrow;&nlarr;&nrarr;1&rarrw;{mw&nrarrw;}&Larr;&Uarr;&Rarr;&Darr;&larrtl;&rarrtl;&LeftTeeArrow;&mapstoup;&map;&DownTeeArrow;1&hookleftarrow;&hookrightarrow;&larrlp;&looparrowright;&harrw;&nharr;1&lsh;&rsh;&ldsh;&rdsh;1&crarr;&cularr;&curarr;2&circlearrowleft;&circlearrowright;&leftharpoonup;&DownLeftVector;&RightUpVector;&LeftUpVector;&rharu;&DownRightVector;&dharr;&dharl;&RightArrowLeftArrow;&udarr;&LeftArrowRightArrow;&leftleftarrows;&upuparrows;&rightrightarrows;&ddarr;&leftrightharpoons;&Equilibrium;&nlArr;&nhArr;&nrArr;&DoubleLeftArrow;&DoubleUpArrow;&DoubleRightArrow;&dArr;&DoubleLeftRightArrow;&DoubleUpDownArrow;&nwArr;&neArr;&seArr;&swArr;&lAarr;&rAarr;1&zigrarr;6&larrb;&rarrb;f&DownArrowUpArrow;7&loarr;&roarr;&hoarr;&forall;&comp;&part;{mw&npart;}&exist;&nexist;&empty;1&Del;&Element;&NotElement;1&ni;&notni;2&prod;&coprod;&sum;&minus;&MinusPlus;&dotplus;1&Backslash;&lowast;&compfn;1&radic;2&prop;&infin;&angrt;&ang;{6he&nang;}&angmsd;&angsph;&mid;&nmid;&DoubleVerticalBar;&NotDoubleVerticalBar;&and;&or;&cap;{1e68&caps;}&cup;{1e68&cups;}&int;&Int;&iiint;&conint;&Conint;&Cconint;&cwint;&ClockwiseContourIntegral;&awconint;&there4;&becaus;&ratio;&Colon;&dotminus;1&mDDot;&homtht;&sim;{6he&nvsim;}&backsim;{mp&race;}&ac;{mr&acE;}&acd;&VerticalTilde;&NotTilde;&eqsim;{mw&nesim;}&sime;&NotTildeEqual;&cong;&simne;&ncong;&ap;&nap;&ape;&apid;{mw&napid;}&backcong;&asympeq;{6he&nvap;}&bump;{mw&nbump;}&bumpe;{mw&nbumpe;}&doteq;{mw&nedot;}&doteqdot;&efDot;&erDot;&Assign;&ecolon;&ecir;&circeq;1&wedgeq;&veeeq;1&triangleq;2&equest;&ne;&Congruent;{6hx&bnequiv;}&nequiv;1&le;{6he&nvle;}&ge;{6he&nvge;}&lE;{mw&nlE;}&gE;{mw&ngE;}&lnE;{1e68&lvertneqq;}&gnE;{1e68&gvertneqq;}&ll;{mw&nLtv;5uh&nLt;}&gg;{mw&nGtv;5uh&nGt;}&between;&NotCupCap;&nless;&ngt;&nle;&nge;&lesssim;&GreaterTilde;&nlsim;&ngsim;&LessGreater;&gl;&NotLessGreater;&NotGreaterLess;&pr;&sc;&prcue;&sccue;&PrecedesTilde;&scsim;{mw&NotSucceedsTilde;}&NotPrecedes;&NotSucceeds;&sub;{6he&NotSubset;}&sup;{6he&NotSuperset;}&nsub;&nsup;&sube;&supe;&NotSubsetEqual;&NotSupersetEqual;&subne;{1e68&varsubsetneq;}&supne;{1e68&varsupsetneq;}1&cupdot;&UnionPlus;&sqsub;{mw&NotSquareSubset;}&sqsup;{mw&NotSquareSuperset;}&sqsube;&sqsupe;&sqcap;{1e68&sqcaps;}&sqcup;{1e68&sqcups;}&CirclePlus;&CircleMinus;&CircleTimes;&osol;&CircleDot;&circledcirc;&circledast;1&circleddash;&boxplus;&boxminus;&boxtimes;&dotsquare;&RightTee;&dashv;&DownTee;&bot;1&models;&DoubleRightTee;&Vdash;&Vvdash;&VDash;&nvdash;&nvDash;&nVdash;&nVDash;&prurel;1&LeftTriangle;&RightTriangle;&LeftTriangleEqual;{6he&nvltrie;}&RightTriangleEqual;{6he&nvrtrie;}&origof;&imof;&multimap;&hercon;&intcal;&veebar;1&barvee;&angrtvb;&lrtri;&bigwedge;&bigvee;&bigcap;&bigcup;&diam;&sdot;&sstarf;&divideontimes;&bowtie;&ltimes;&rtimes;&leftthreetimes;&rightthreetimes;&backsimeq;&curlyvee;&curlywedge;&Sub;&Sup;&Cap;&Cup;&fork;&epar;&lessdot;&gtdot;&Ll;{mw&nLl;}&Gg;{mw&nGg;}&leg;{1e68&lesg;}&gel;{1e68&gesl;}2&cuepr;&cuesc;&NotPrecedesSlantEqual;&NotSucceedsSlantEqual;&NotSquareSubsetEqual;&NotSquareSupersetEqual;2&lnsim;&gnsim;&precnsim;&scnsim;&nltri;&NotRightTriangle;&nltrie;&NotRightTriangleEqual;&vellip;&ctdot;&utdot;&dtdot;&disin;&isinsv;&isins;&isindot;{mw&notindot;}&notinvc;&notinvb;1&isinE;{mw&notinE;}&nisd;&xnis;&nis;&notnivc;&notnivb;6&barwed;&Barwed;1&lceil;&rceil;&LeftFloor;&rfloor;&drcrop;&dlcrop;&urcrop;&ulcrop;&bnot;1&profline;&profsurf;1&telrec;&target;5&ulcorn;&urcorn;&dlcorn;&drcorn;2&frown;&smile;9&cylcty;&profalar;7&topbot;6&ovbar;1&solbar;1o&angzarr;1f&lmoustache;&rmoustache;2&OverBracket;&bbrk;&bbrktbrk;11&OverParenthesis;&UnderParenthesis;&OverBrace;&UnderBrace;2&trpezium;4&elinters;1n&blank;4k&circledS;1j&boxh;1&boxv;9&boxdr;3&boxdl;3&boxur;3&boxul;3&boxvr;7&boxvl;7&boxhd;7&boxhu;7&boxvh;j&boxH;&boxV;&boxdR;&boxDr;&boxDR;&boxdL;&boxDl;&boxDL;&boxuR;&boxUr;&boxUR;&boxuL;&boxUl;&boxUL;&boxvR;&boxVr;&boxVR;&boxvL;&boxVl;&boxVL;&boxHd;&boxhD;&boxHD;&boxHu;&boxhU;&boxHU;&boxvH;&boxVh;&boxVH;j&uhblk;3&lhblk;3&block;8&blk14;&blk12;&blk34;d&square;8&blacksquare;&EmptyVerySmallSquare;1&rect;&marker;2&fltns;1&bigtriangleup;&blacktriangle;&triangle;2&blacktriangleright;&rtri;3&bigtriangledown;&blacktriangledown;&dtri;2&blacktriangleleft;&ltri;6&loz;&cir;w&tridot;2&bigcirc;8&ultri;&urtri;&lltri;&EmptySmallSquare;&FilledSmallSquare;8&bigstar;&star;7&phone;1d&female;1&male;t&spades;2&clubs;1&hearts;&diamondsuit;3&sung;2&flat;&natural;&sharp;4j&check;3&cross;8&malt;l&sext;x&VerticalSeparator;p&lbbrk;&rbbrk;2c&bsolhsub;&suphsol;s&LeftDoubleBracket;&RightDoubleBracket;&lang;&rang;&Lang;&Rang;&loang;&roang;7&longleftarrow;&longrightarrow;&longleftrightarrow;&DoubleLongLeftArrow;&DoubleLongRightArrow;&DoubleLongLeftRightArrow;1&longmapsto;2&dzigrarr;76&nvlArr;&nvrArr;&nvHarr;&Map;6&lbarr;&bkarow;&lBarr;&dbkarow;&drbkarow;&DDotrahd;&UpArrowBar;&DownArrowBar;2&Rarrtl;2&latail;&ratail;&lAtail;&rAtail;&larrfs;&rarrfs;&larrbfs;&rarrbfs;2&nwarhk;&nearhk;&hksearow;&hkswarow;&nwnear;&nesear;&seswar;&swnwar;8&rarrc;{mw&nrarrc;}1&cudarrr;&ldca;&rdca;&cudarrl;&larrpl;2&curarrm;&cularrp;7&rarrpl;2&harrcir;&Uarrocir;&lurdshar;&ldrushar;2&LeftRightVector;&RightUpDownVector;&DownLeftRightVector;&LeftUpDownVector;&LeftVectorBar;&RightVectorBar;&RightUpVectorBar;&RightDownVectorBar;&DownLeftVectorBar;&DownRightVectorBar;&LeftUpVectorBar;&LeftDownVectorBar;&LeftTeeVector;&RightTeeVector;&RightUpTeeVector;&RightDownTeeVector;&DownLeftTeeVector;&DownRightTeeVector;&LeftUpTeeVector;&LeftDownTeeVector;&lHar;&uHar;&rHar;&dHar;&luruhar;&ldrdhar;&ruluhar;&rdldhar;&lharul;&llhard;&rharul;&lrhard;&udhar;&duhar;&RoundImplies;&erarr;&simrarr;&larrsim;&rarrsim;&rarrap;&ltlarr;1&gtrarr;&subrarr;1&suplarr;&lfisht;&rfisht;&ufisht;&dfisht;5&lopar;&ropar;4&lbrke;&rbrke;&lbrkslu;&rbrksld;&lbrksld;&rbrkslu;&langd;&rangd;&lparlt;&rpargt;&gtlPar;&ltrPar;3&vzigzag;1&vangrt;&angrtvbd;6&ange;&range;&dwangle;&uwangle;&angmsdaa;&angmsdab;&angmsdac;&angmsdad;&angmsdae;&angmsdaf;&angmsdag;&angmsdah;&bemptyv;&demptyv;&cemptyv;&raemptyv;&laemptyv;&ohbar;&omid;&opar;1&operp;1&olcross;&odsold;1&olcir;&ofcir;&olt;&ogt;&cirscir;&cirE;&solb;&bsolb;3&boxbox;3&trisb;&rtriltri;&LeftTriangleBar;{mw&NotLeftTriangleBar;}&RightTriangleBar;{mw&NotRightTriangleBar;}b&iinfin;&infintie;&nvinfin;4&eparsl;&smeparsl;&eqvparsl;5&blacklozenge;8&RuleDelayed;1&dsol;9&bigodot;&bigoplus;&bigotimes;1&biguplus;1&bigsqcup;5&iiiint;&fpartint;2&cirfnint;&awint;&rppolint;&scpolint;&npolint;&pointint;&quatint;&intlarhk;a&pluscir;&plusacir;&simplus;&plusdu;&plussim;&plustwo;1&mcomma;&minusdu;2&loplus;&roplus;&Cross;&timesd;&timesbar;1&smashp;&lotimes;&rotimes;&otimesas;&Otimes;&odiv;&triplus;&triminus;&tritime;&intprod;2&amalg;&capdot;1&ncup;&ncap;&capand;&cupor;&cupcap;&capcup;&cupbrcap;&capbrcup;&cupcup;&capcap;&ccups;&ccaps;2&ccupssm;2&And;&Or;&andand;&oror;&orslope;&andslope;1&andv;&orv;&andd;&ord;1&wedbar;6&sdote;3&simdot;2&congdot;{mw&ncongdot;}&easter;&apacir;&apE;{mw&napE;}&eplus;&pluse;&Esim;&Colone;&Equal;1&ddotseq;&equivDD;&ltcir;&gtcir;&ltquest;&gtquest;&leqslant;{mw&nleqslant;}&geqslant;{mw&ngeqslant;}&lesdot;&gesdot;&lesdoto;&gesdoto;&lesdotor;&gesdotol;&lap;&gap;&lne;&gne;&lnap;&gnap;&lEg;&gEl;&lsime;&gsime;&lsimg;&gsiml;&lgE;&glE;&lesges;&gesles;&els;&egs;&elsdot;&egsdot;&el;&eg;2&siml;&simg;&simlE;&simgE;&LessLess;{mw&NotNestedLessLess;}&GreaterGreater;{mw&NotNestedGreaterGreater;}1&glj;&gla;&ltcc;&gtcc;&lescc;&gescc;&smt;&lat;&smte;{1e68&smtes;}&late;{1e68&lates;}&bumpE;&PrecedesEqual;{mw&NotPrecedesEqual;}&sce;{mw&NotSucceedsEqual;}2&prE;&scE;&precneqq;&scnE;&prap;&scap;&precnapprox;&scnap;&Pr;&Sc;&subdot;&supdot;&subplus;&supplus;&submult;&supmult;&subedot;&supedot;&subE;{mw&nsubE;}&supE;{mw&nsupE;}&subsim;&supsim;2&subnE;{1e68&varsubsetneqq;}&supnE;{1e68&varsupsetneqq;}2&csub;&csup;&csube;&csupe;&subsup;&supsub;&subsub;&supsup;&suphsub;&supdsub;&forkv;&topfork;&mlcp;8&Dashv;1&Vdashl;&Barv;&vBar;&vBarv;1&Vbar;&Not;&bNot;&rnmid;&cirmid;&midcir;&topcir;&nhpar;&parsim;9&parsl;{6hx&nparsl;}y7r{17ks&Ascr;1&Cscr;&Dscr;2&Gscr;2&Jscr;&Kscr;2&Nscr;&Oscr;&Pscr;&Qscr;1&Sscr;&Tscr;&Uscr;&Vscr;&Wscr;&Xscr;&Yscr;&Zscr;&ascr;&bscr;&cscr;&dscr;1&fscr;1&hscr;&iscr;&jscr;&kscr;&lscr;&mscr;&nscr;1&pscr;&qscr;&rscr;&sscr;&tscr;&uscr;&vscr;&wscr;&xscr;&yscr;&zscr;1g&Afr;&Bfr;1&Dfr;&Efr;&Ffr;&Gfr;2&Jfr;&Kfr;&Lfr;&Mfr;&Nfr;&Ofr;&Pfr;&Qfr;1&Sfr;&Tfr;&Ufr;&Vfr;&Wfr;&Xfr;&Yfr;1&afr;&bfr;&cfr;&dfr;&efr;&ffr;&gfr;&hfr;&ifr;&jfr;&kfr;&lfr;&mfr;&nfr;&ofr;&pfr;&qfr;&rfr;&sfr;&tfr;&ufr;&vfr;&wfr;&xfr;&yfr;&zfr;&Aopf;&Bopf;1&Dopf;&Eopf;&Fopf;&Gopf;1&Iopf;&Jopf;&Kopf;&Lopf;&Mopf;1&Oopf;3&Sopf;&Topf;&Uopf;&Vopf;&Wopf;&Xopf;&Yopf;1&aopf;&bopf;&copf;&dopf;&eopf;&fopf;&gopf;&hopf;&iopf;&jopf;&kopf;&lopf;&mopf;&nopf;&oopf;&popf;&qopf;&ropf;&sopf;&topf;&uopf;&vopf;&wopf;&xopf;&yopf;&zopf;}6ve&fflig;&filig;&fllig;&ffilig;&ffllig;");
var HTML_BITSET = /* @__PURE__ */ new Uint32Array([
  5632,
  4227923966,
  4160749569,
  939524097
]);
var XML_BITSET = /* @__PURE__ */ new Uint32Array([
  0,
  XML_BITSET_VALUE,
  0,
  0
]);
function encodeHTML(input) {
  return encodeHTMLTrieRe(HTML_BITSET, input);
}
function encodeNonAsciiHTML(input) {
  return encodeHTMLTrieRe(XML_BITSET, input);
}
function encodeHTMLTrieRe(bitset, input) {
  let out;
  let last = 0;
  const { length } = input;
  for (let index = 0; index < length; index++) {
    const char = input.charCodeAt(index);
    if (char < 128 && !(bitset[char >>> 5] >>> char & 1)) continue;
    if (out === void 0) out = input.substring(0, index);
    else if (last !== index) out += input.substring(last, index);
    let node = htmlTrie.get(char);
    if (typeof node === "object") {
      if (index + 1 < length) {
        const nextChar = input.charCodeAt(index + 1);
        const value = typeof node.next === "number" ? node.next === nextChar ? node.nextValue : void 0 : node.next.get(nextChar);
        if (value !== void 0) {
          out += value;
          index++;
          last = index + 1;
          continue;
        }
      }
      node = node.value;
    }
    if (node === void 0) {
      const cp = getCodePoint$1(input, index);
      out += `&#x${cp.toString(16)};`;
      if (cp !== char) index++;
      last = index + 1;
    } else {
      out += node;
      last = index + 1;
    }
  }
  if (out === void 0) return input;
  if (last < length) out += input.substr(last);
  return out;
}
var EntityLevel;
(function(EntityLevel2) {
  EntityLevel2[EntityLevel2["XML"] = 0] = "XML";
  EntityLevel2[EntityLevel2["HTML"] = 1] = "HTML";
})(EntityLevel || (EntityLevel = {}));
var EncodingMode;
(function(EncodingMode2) {
  EncodingMode2[EncodingMode2["UTF8"] = 0] = "UTF8";
  EncodingMode2[EncodingMode2["ASCII"] = 1] = "ASCII";
  EncodingMode2[EncodingMode2["Extensive"] = 2] = "Extensive";
  EncodingMode2[EncodingMode2["Attribute"] = 3] = "Attribute";
  EncodingMode2[EncodingMode2["Text"] = 4] = "Text";
})(EncodingMode || (EncodingMode = {}));
function encode(input, options = EntityLevel.XML) {
  const { mode = EncodingMode.Extensive, level = EntityLevel.XML } = typeof options === "number" ? { level: options } : options;
  switch (mode) {
    case EncodingMode.UTF8:
      return escapeUTF8$1(input);
    case EncodingMode.Attribute:
      return escapeAttribute$1(input);
    case EncodingMode.Text:
      return escapeText$1(input);
    case EncodingMode.ASCII:
      return level === EntityLevel.HTML ? encodeNonAsciiHTML(input) : encodeXML$1(input);
    case EncodingMode.Extensive:
    default:
      return level === EntityLevel.HTML ? encodeHTML(input) : encodeXML$1(input);
  }
}
var Node = class {
  constructor(parentNode = null, range) {
    this.parentNode = parentNode;
    this.childNodes = [];
    Object.defineProperty(this, "range", {
      enumerable: false,
      writable: true,
      configurable: true,
      value: range !== null && range !== void 0 ? range : [-1, -1]
    });
  }
  /**
  * Remove current node
  */
  remove() {
    if (this.parentNode) {
      const children = this.parentNode.childNodes;
      this.parentNode.childNodes = children.filter((child) => {
        return this !== child;
      });
      this.parentNode = null;
    }
    return this;
  }
  get innerText() {
    return this.rawText;
  }
  get textContent() {
    return decodeHTML(this.rawText);
  }
  set textContent(val) {
    this.rawText = encode(val);
  }
};
var NodeType = /* @__PURE__ */ (function(NodeType2) {
  NodeType2[NodeType2["ELEMENT_NODE"] = 1] = "ELEMENT_NODE";
  NodeType2[NodeType2["TEXT_NODE"] = 3] = "TEXT_NODE";
  NodeType2[NodeType2["COMMENT_NODE"] = 8] = "COMMENT_NODE";
  return NodeType2;
})(NodeType || {});
var CommentNode = class CommentNode2 extends Node {
  clone() {
    return new CommentNode2(this.rawText, null, void 0, this.rawTagName);
  }
  constructor(rawText, parentNode = null, range, rawTagName = "!--") {
    super(parentNode, range);
    this.rawText = rawText;
    this.rawTagName = rawTagName;
    this.nodeType = 8;
  }
  /**
  * Get unescaped text value of current node and its children.
  * @return {string} text content
  */
  get text() {
    return this.rawText;
  }
  toString() {
    return `<!--${this.rawText}-->`;
  }
};
var ElementType;
(function(ElementType2) {
  ElementType2["Root"] = "root";
  ElementType2["Text"] = "text";
  ElementType2["Directive"] = "directive";
  ElementType2["Comment"] = "comment";
  ElementType2["Script"] = "script";
  ElementType2["Style"] = "style";
  ElementType2["Tag"] = "tag";
  ElementType2["CDATA"] = "cdata";
  ElementType2["Doctype"] = "doctype";
})(ElementType || (ElementType = {}));
function isTag$2(elem) {
  return elem.type === ElementType.Tag || elem.type === ElementType.Script || elem.type === ElementType.Style;
}
var Root = ElementType.Root;
var Text = ElementType.Text;
var Directive = ElementType.Directive;
var Comment = ElementType.Comment;
var Script = ElementType.Script;
var Style = ElementType.Style;
var Tag = ElementType.Tag;
var CDATA = ElementType.CDATA;
var Doctype = ElementType.Doctype;
function ownKeys(e, r) {
  var t = Object.keys(e);
  if (Object.getOwnPropertySymbols) {
    var o = Object.getOwnPropertySymbols(e);
    r && (o = o.filter(function(r2) {
      return Object.getOwnPropertyDescriptor(e, r2).enumerable;
    })), t.push.apply(t, o);
  }
  return t;
}
function _objectSpread2(e) {
  for (var r = 1; r < arguments.length; r++) {
    var t = null != arguments[r] ? arguments[r] : {};
    r % 2 ? ownKeys(Object(t), true).forEach(function(r2) {
      _defineProperty(e, r2, t[r2]);
    }) : Object.getOwnPropertyDescriptors ? Object.defineProperties(e, Object.getOwnPropertyDescriptors(t)) : ownKeys(Object(t)).forEach(function(r2) {
      Object.defineProperty(e, r2, Object.getOwnPropertyDescriptor(t, r2));
    });
  }
  return e;
}
function isTag$1(node) {
  return isTag$2(node);
}
function isCDATA(node) {
  return node.type === ElementType.CDATA;
}
function isText(node) {
  return node.type === ElementType.Text;
}
function isComment(node) {
  return node.type === ElementType.Comment;
}
function isDocument(node) {
  return node.type === ElementType.Root;
}
function hasChildren(node) {
  return Object.prototype.hasOwnProperty.call(node, "children");
}
var xmlReplacer = /["&'<>$\x80-\uFFFF]/g;
var xmlCodeMap = /* @__PURE__ */ new Map([
  [34, "&quot;"],
  [38, "&amp;"],
  [39, "&apos;"],
  [60, "&lt;"],
  [62, "&gt;"]
]);
var getCodePoint = String.prototype.codePointAt != null ? (str, index) => str.codePointAt(index) : (c, index) => (c.charCodeAt(index) & 64512) === 55296 ? (c.charCodeAt(index) - 55296) * 1024 + c.charCodeAt(index + 1) - 56320 + 65536 : c.charCodeAt(index);
function encodeXML(str) {
  let ret = "";
  let lastIdx = 0;
  let match;
  while ((match = xmlReplacer.exec(str)) !== null) {
    const i = match.index;
    const char = str.charCodeAt(i);
    const next = xmlCodeMap.get(char);
    if (next !== void 0) {
      ret += str.substring(lastIdx, i) + next;
      lastIdx = i + 1;
    } else {
      ret += `${str.substring(lastIdx, i)}&#x${getCodePoint(str, i).toString(16)};`;
      lastIdx = xmlReplacer.lastIndex += Number((char & 64512) === 55296);
    }
  }
  return ret + str.substr(lastIdx);
}
function getEscaper(regex, map) {
  return function escape(data) {
    let match;
    let lastIdx = 0;
    let result = "";
    while (match = regex.exec(data)) {
      if (lastIdx !== match.index) result += data.substring(lastIdx, match.index);
      result += map.get(match[0].charCodeAt(0));
      lastIdx = match.index + 1;
    }
    return result + data.substring(lastIdx);
  };
}
var escapeAttribute = getEscaper(/["&\u00A0]/g, /* @__PURE__ */ new Map([
  [34, "&quot;"],
  [38, "&amp;"],
  [160, "&nbsp;"]
]));
var escapeText = getEscaper(/[&<>\u00A0]/g, /* @__PURE__ */ new Map([
  [38, "&amp;"],
  [60, "&lt;"],
  [62, "&gt;"],
  [160, "&nbsp;"]
]));
var elementNames = new Map([
  "altGlyph",
  "altGlyphDef",
  "altGlyphItem",
  "animateColor",
  "animateMotion",
  "animateTransform",
  "clipPath",
  "feBlend",
  "feColorMatrix",
  "feComponentTransfer",
  "feComposite",
  "feConvolveMatrix",
  "feDiffuseLighting",
  "feDisplacementMap",
  "feDistantLight",
  "feDropShadow",
  "feFlood",
  "feFuncA",
  "feFuncB",
  "feFuncG",
  "feFuncR",
  "feGaussianBlur",
  "feImage",
  "feMerge",
  "feMergeNode",
  "feMorphology",
  "feOffset",
  "fePointLight",
  "feSpecularLighting",
  "feSpotLight",
  "feTile",
  "feTurbulence",
  "foreignObject",
  "glyphRef",
  "linearGradient",
  "radialGradient",
  "textPath"
].map((val) => [val.toLowerCase(), val]));
var attributeNames = new Map([
  "definitionURL",
  "attributeName",
  "attributeType",
  "baseFrequency",
  "baseProfile",
  "calcMode",
  "clipPathUnits",
  "diffuseConstant",
  "edgeMode",
  "filterUnits",
  "glyphRef",
  "gradientTransform",
  "gradientUnits",
  "kernelMatrix",
  "kernelUnitLength",
  "keyPoints",
  "keySplines",
  "keyTimes",
  "lengthAdjust",
  "limitingConeAngle",
  "markerHeight",
  "markerUnits",
  "markerWidth",
  "maskContentUnits",
  "maskUnits",
  "numOctaves",
  "pathLength",
  "patternContentUnits",
  "patternTransform",
  "patternUnits",
  "pointsAtX",
  "pointsAtY",
  "pointsAtZ",
  "preserveAlpha",
  "preserveAspectRatio",
  "primitiveUnits",
  "refX",
  "refY",
  "repeatCount",
  "repeatDur",
  "requiredExtensions",
  "requiredFeatures",
  "specularConstant",
  "specularExponent",
  "spreadMethod",
  "startOffset",
  "stdDeviation",
  "stitchTiles",
  "surfaceScale",
  "systemLanguage",
  "tableValues",
  "targetX",
  "targetY",
  "textLength",
  "viewBox",
  "viewTarget",
  "xChannelSelector",
  "yChannelSelector",
  "zoomAndPan"
].map((val) => [val.toLowerCase(), val]));
var unencodedElements = /* @__PURE__ */ new Set([
  "style",
  "script",
  "xmp",
  "iframe",
  "noembed",
  "noframes",
  "plaintext",
  "noscript"
]);
function replaceQuotes(value) {
  return value.replace(/"/g, "&quot;");
}
function formatAttributes(attributes2, opts) {
  var _a;
  if (!attributes2) return;
  const encode2 = ((_a = opts.encodeEntities) !== null && _a !== void 0 ? _a : opts.decodeEntities) === false ? replaceQuotes : opts.xmlMode || opts.encodeEntities !== "utf8" ? encodeXML : escapeAttribute;
  return Object.keys(attributes2).map((key2) => {
    var _a2, _b;
    const value = (_a2 = attributes2[key2]) !== null && _a2 !== void 0 ? _a2 : "";
    if (opts.xmlMode === "foreign") key2 = (_b = attributeNames.get(key2)) !== null && _b !== void 0 ? _b : key2;
    if (!opts.emptyAttrs && !opts.xmlMode && value === "") return key2;
    return `${key2}="${encode2(value)}"`;
  }).join(" ");
}
var singleTag = /* @__PURE__ */ new Set([
  "area",
  "base",
  "basefont",
  "br",
  "col",
  "command",
  "embed",
  "frame",
  "hr",
  "img",
  "input",
  "isindex",
  "keygen",
  "link",
  "meta",
  "param",
  "source",
  "track",
  "wbr"
]);
function render(node, options = {}) {
  const nodes = "length" in node ? node : [node];
  let output = "";
  for (let i = 0; i < nodes.length; i++) output += renderNode(nodes[i], options);
  return output;
}
function renderNode(node, options) {
  switch (node.type) {
    case Root:
      return render(node.children, options);
    case Doctype:
    case Directive:
      return renderDirective(node);
    case Comment:
      return renderComment(node);
    case CDATA:
      return renderCdata(node);
    case Script:
    case Style:
    case Tag:
      return renderTag(node, options);
    case Text:
      return renderText(node, options);
  }
}
var foreignModeIntegrationPoints = /* @__PURE__ */ new Set([
  "mi",
  "mo",
  "mn",
  "ms",
  "mtext",
  "annotation-xml",
  "foreignObject",
  "desc",
  "title"
]);
var foreignElements = /* @__PURE__ */ new Set(["svg", "math"]);
function renderTag(elem, opts) {
  var _a;
  if (opts.xmlMode === "foreign") {
    elem.name = (_a = elementNames.get(elem.name)) !== null && _a !== void 0 ? _a : elem.name;
    if (elem.parent && foreignModeIntegrationPoints.has(elem.parent.name)) opts = _objectSpread2(_objectSpread2({}, opts), {}, { xmlMode: false });
  }
  if (!opts.xmlMode && foreignElements.has(elem.name)) opts = _objectSpread2(_objectSpread2({}, opts), {}, { xmlMode: "foreign" });
  let tag = `<${elem.name}`;
  const attribs = formatAttributes(elem.attribs, opts);
  if (attribs) tag += ` ${attribs}`;
  if (elem.children.length === 0 && (opts.xmlMode ? opts.selfClosingTags !== false : opts.selfClosingTags && singleTag.has(elem.name))) {
    if (!opts.xmlMode) tag += " ";
    tag += "/>";
  } else {
    tag += ">";
    if (elem.children.length > 0) tag += render(elem.children, opts);
    if (opts.xmlMode || !singleTag.has(elem.name)) tag += `</${elem.name}>`;
  }
  return tag;
}
function renderDirective(elem) {
  return `<${elem.data}>`;
}
function renderText(elem, opts) {
  var _a;
  let data = elem.data || "";
  if (((_a = opts.encodeEntities) !== null && _a !== void 0 ? _a : opts.decodeEntities) !== false && !(!opts.xmlMode && elem.parent && unencodedElements.has(elem.parent.name))) data = opts.xmlMode || opts.encodeEntities !== "utf8" ? encodeXML(data) : escapeText(data);
  return data;
}
function renderCdata(elem) {
  return `<![CDATA[${elem.children[0].data}]]>`;
}
function renderComment(elem) {
  return `<!--${elem.data}-->`;
}
function getOuterHTML(node, options) {
  return render(node, options);
}
function getInnerHTML(node, options) {
  return hasChildren(node) ? node.children.map((node2) => getOuterHTML(node2, options)).join("") : "";
}
function getText$1(node) {
  if (Array.isArray(node)) return node.map(getText$1).join("");
  if (isTag$1(node)) return node.name === "br" ? "\n" : getText$1(node.children);
  if (isCDATA(node)) return getText$1(node.children);
  if (isText(node)) return node.data;
  return "";
}
function textContent(node) {
  if (Array.isArray(node)) return node.map(textContent).join("");
  if (hasChildren(node) && !isComment(node)) return textContent(node.children);
  if (isText(node)) return node.data;
  return "";
}
function innerText(node) {
  if (Array.isArray(node)) return node.map(innerText).join("");
  if (hasChildren(node) && (node.type === ElementType.Tag || isCDATA(node))) return innerText(node.children);
  if (isText(node)) return node.data;
  return "";
}
function getChildren$1(elem) {
  return hasChildren(elem) ? elem.children : [];
}
function getParent$1(elem) {
  return elem.parent || null;
}
function getSiblings$1(elem) {
  const parent = getParent$1(elem);
  if (parent != null) return getChildren$1(parent);
  const siblings = [elem];
  let { prev, next } = elem;
  while (prev != null) {
    siblings.unshift(prev);
    ({ prev } = prev);
  }
  while (next != null) {
    siblings.push(next);
    ({ next } = next);
  }
  return siblings;
}
function getAttributeValue$1(elem, name) {
  var _a;
  return (_a = elem.attribs) === null || _a === void 0 ? void 0 : _a[name];
}
function hasAttrib$1(elem, name) {
  return elem.attribs != null && Object.prototype.hasOwnProperty.call(elem.attribs, name) && elem.attribs[name] != null;
}
function getName$1(elem) {
  return elem.name;
}
function nextElementSibling(elem) {
  let { next } = elem;
  while (next !== null && !isTag$1(next)) ({ next } = next);
  return next;
}
function prevElementSibling(elem) {
  let { prev } = elem;
  while (prev !== null && !isTag$1(prev)) ({ prev } = prev);
  return prev;
}
function removeElement(elem) {
  if (elem.prev) elem.prev.next = elem.next;
  if (elem.next) elem.next.prev = elem.prev;
  if (elem.parent) {
    const childs = elem.parent.children;
    const childsIndex = childs.lastIndexOf(elem);
    if (childsIndex >= 0) childs.splice(childsIndex, 1);
  }
  elem.next = null;
  elem.prev = null;
  elem.parent = null;
}
function replaceElement(elem, replacement) {
  const prev = replacement.prev = elem.prev;
  if (prev) prev.next = replacement;
  const next = replacement.next = elem.next;
  if (next) next.prev = replacement;
  const parent = replacement.parent = elem.parent;
  if (parent) {
    const childs = parent.children;
    childs[childs.lastIndexOf(elem)] = replacement;
    elem.parent = null;
  }
}
function appendChild(parent, child) {
  removeElement(child);
  child.next = null;
  child.parent = parent;
  if (parent.children.push(child) > 1) {
    const sibling = parent.children[parent.children.length - 2];
    sibling.next = child;
    child.prev = sibling;
  } else child.prev = null;
}
function append(elem, next) {
  removeElement(next);
  const { parent } = elem;
  const currNext = elem.next;
  next.next = currNext;
  next.prev = elem;
  elem.next = next;
  next.parent = parent;
  if (currNext) {
    currNext.prev = next;
    if (parent) {
      const childs = parent.children;
      childs.splice(childs.lastIndexOf(currNext), 0, next);
    }
  } else if (parent) parent.children.push(next);
}
function prependChild(parent, child) {
  removeElement(child);
  child.parent = parent;
  child.prev = null;
  if (parent.children.unshift(child) !== 1) {
    const sibling = parent.children[1];
    sibling.prev = child;
    child.next = sibling;
  } else child.next = null;
}
function prepend(elem, prev) {
  removeElement(prev);
  const { parent } = elem;
  if (parent) {
    const childs = parent.children;
    childs.splice(childs.indexOf(elem), 0, prev);
  }
  if (elem.prev) elem.prev.next = prev;
  prev.parent = parent;
  prev.prev = elem.prev;
  prev.next = elem;
  elem.prev = prev;
}
function filter(test, node, recurse = true, limit = Infinity) {
  return find(test, Array.isArray(node) ? node : [node], recurse, limit);
}
function find(test, nodes, recurse, limit) {
  const result = [];
  const nodeStack = [Array.isArray(nodes) ? nodes : [nodes]];
  const indexStack = [0];
  for (; ; ) {
    if (indexStack[0] >= nodeStack[0].length) {
      if (indexStack.length === 1) return result;
      nodeStack.shift();
      indexStack.shift();
      continue;
    }
    const elem = nodeStack[0][indexStack[0]++];
    if (test(elem)) {
      result.push(elem);
      if (--limit <= 0) return result;
    }
    if (recurse && hasChildren(elem) && elem.children.length > 0) {
      indexStack.unshift(0);
      nodeStack.unshift(elem.children);
    }
  }
}
function findOneChild(test, nodes) {
  return nodes.find(test);
}
function findOne$1(test, nodes, recurse = true) {
  const searchedNodes = Array.isArray(nodes) ? nodes : [nodes];
  for (let i = 0; i < searchedNodes.length; i++) {
    const node = searchedNodes[i];
    if (isTag$1(node) && test(node)) return node;
    if (recurse && hasChildren(node) && node.children.length > 0) {
      const found = findOne$1(test, node.children, true);
      if (found) return found;
    }
  }
  return null;
}
function existsOne$1(test, nodes) {
  return (Array.isArray(nodes) ? nodes : [nodes]).some((node) => isTag$1(node) && test(node) || hasChildren(node) && existsOne$1(test, node.children));
}
function findAll$1(test, nodes) {
  const result = [];
  const nodeStack = [Array.isArray(nodes) ? nodes : [nodes]];
  const indexStack = [0];
  for (; ; ) {
    if (indexStack[0] >= nodeStack[0].length) {
      if (nodeStack.length === 1) return result;
      nodeStack.shift();
      indexStack.shift();
      continue;
    }
    const elem = nodeStack[0][indexStack[0]++];
    if (isTag$1(elem) && test(elem)) result.push(elem);
    if (hasChildren(elem) && elem.children.length > 0) {
      indexStack.unshift(0);
      nodeStack.unshift(elem.children);
    }
  }
}
var Checks = {
  tag_name(name) {
    if (typeof name === "function") return (elem) => isTag$1(elem) && name(elem.name);
    else if (name === "*") return isTag$1;
    return (elem) => isTag$1(elem) && elem.name === name;
  },
  tag_type(type) {
    if (typeof type === "function") return (elem) => type(elem.type);
    return (elem) => elem.type === type;
  },
  tag_contains(data) {
    if (typeof data === "function") return (elem) => isText(elem) && data(elem.data);
    return (elem) => isText(elem) && elem.data === data;
  }
};
function getAttribCheck(attrib, value) {
  if (typeof value === "function") return (elem) => isTag$1(elem) && value(elem.attribs[attrib]);
  return (elem) => isTag$1(elem) && elem.attribs[attrib] === value;
}
function combineFuncs(a, b) {
  return (elem) => a(elem) || b(elem);
}
function compileTest(options) {
  const funcs = Object.keys(options).map((key2) => {
    const value = options[key2];
    return Object.prototype.hasOwnProperty.call(Checks, key2) ? Checks[key2](value) : getAttribCheck(key2, value);
  });
  return funcs.length === 0 ? null : funcs.reduce(combineFuncs);
}
function testElement(options, node) {
  const test = compileTest(options);
  return test ? test(node) : true;
}
function getElements(options, nodes, recurse, limit = Infinity) {
  const test = compileTest(options);
  return test ? filter(test, nodes, recurse, limit) : [];
}
function getElementById(id, nodes, recurse = true) {
  if (!Array.isArray(nodes)) nodes = [nodes];
  return findOne$1(getAttribCheck("id", id), nodes, recurse);
}
function getElementsByTagName(tagName, nodes, recurse = true, limit = Infinity) {
  return filter(Checks["tag_name"](tagName), nodes, recurse, limit);
}
function getElementsByClassName(className, nodes, recurse = true, limit = Infinity) {
  return filter(getAttribCheck("class", className), nodes, recurse, limit);
}
function getElementsByTagType(type, nodes, recurse = true, limit = Infinity) {
  return filter(Checks["tag_type"](type), nodes, recurse, limit);
}
function removeSubsets$1(nodes) {
  let idx = nodes.length;
  while (--idx >= 0) {
    const node = nodes[idx];
    if (idx > 0 && nodes.lastIndexOf(node, idx - 1) >= 0) {
      nodes.splice(idx, 1);
      continue;
    }
    for (let ancestor = node.parent; ancestor; ancestor = ancestor.parent) if (nodes.includes(ancestor)) {
      nodes.splice(idx, 1);
      break;
    }
  }
  return nodes;
}
var DocumentPosition;
(function(DocumentPosition2) {
  DocumentPosition2[DocumentPosition2["DISCONNECTED"] = 1] = "DISCONNECTED";
  DocumentPosition2[DocumentPosition2["PRECEDING"] = 2] = "PRECEDING";
  DocumentPosition2[DocumentPosition2["FOLLOWING"] = 4] = "FOLLOWING";
  DocumentPosition2[DocumentPosition2["CONTAINS"] = 8] = "CONTAINS";
  DocumentPosition2[DocumentPosition2["CONTAINED_BY"] = 16] = "CONTAINED_BY";
})(DocumentPosition || (DocumentPosition = {}));
function compareDocumentPosition(nodeA, nodeB) {
  const aParents = [];
  const bParents = [];
  if (nodeA === nodeB) return 0;
  let current = hasChildren(nodeA) ? nodeA : nodeA.parent;
  while (current) {
    aParents.unshift(current);
    current = current.parent;
  }
  current = hasChildren(nodeB) ? nodeB : nodeB.parent;
  while (current) {
    bParents.unshift(current);
    current = current.parent;
  }
  const maxIdx = Math.min(aParents.length, bParents.length);
  let idx = 0;
  while (idx < maxIdx && aParents[idx] === bParents[idx]) idx++;
  if (idx === 0) return DocumentPosition.DISCONNECTED;
  const sharedParent = aParents[idx - 1];
  const siblings = sharedParent.children;
  const aSibling = aParents[idx];
  const bSibling = bParents[idx];
  if (siblings.indexOf(aSibling) > siblings.indexOf(bSibling)) {
    if (sharedParent === nodeB) return DocumentPosition.FOLLOWING | DocumentPosition.CONTAINED_BY;
    return DocumentPosition.FOLLOWING;
  }
  if (sharedParent === nodeA) return DocumentPosition.PRECEDING | DocumentPosition.CONTAINS;
  return DocumentPosition.PRECEDING;
}
function uniqueSort(nodes) {
  nodes = nodes.filter((node, i, arr) => !arr.includes(node, i + 1));
  nodes.sort((a, b) => {
    const relative = compareDocumentPosition(a, b);
    if (relative & DocumentPosition.PRECEDING) return -1;
    else if (relative & DocumentPosition.FOLLOWING) return 1;
    return 0;
  });
  return nodes;
}
function getFeed(doc) {
  const feedRoot = getOneElement(isValidFeed, doc);
  return !feedRoot ? null : feedRoot.name === "feed" ? getAtomFeed(feedRoot) : getRssFeed(feedRoot);
}
function getAtomFeed(feedRoot) {
  var _a;
  const childs = feedRoot.children;
  const feed = {
    type: "atom",
    items: getElementsByTagName("entry", childs).map((item) => {
      var _a2;
      const { children } = item;
      const entry = { media: getMediaElements(children) };
      addConditionally(entry, "id", "id", children);
      addConditionally(entry, "title", "title", children);
      const href2 = (_a2 = getOneElement("link", children)) === null || _a2 === void 0 ? void 0 : _a2.attribs["href"];
      if (href2) entry.link = href2;
      const description = fetch2("summary", children) || fetch2("content", children);
      if (description) entry.description = description;
      const pubDate = fetch2("updated", children);
      if (pubDate) entry.pubDate = new Date(pubDate);
      return entry;
    })
  };
  addConditionally(feed, "id", "id", childs);
  addConditionally(feed, "title", "title", childs);
  const href = (_a = getOneElement("link", childs)) === null || _a === void 0 ? void 0 : _a.attribs["href"];
  if (href) feed.link = href;
  addConditionally(feed, "description", "subtitle", childs);
  const updated = fetch2("updated", childs);
  if (updated) feed.updated = new Date(updated);
  addConditionally(feed, "author", "email", childs, true);
  return feed;
}
function getRssFeed(feedRoot) {
  var _a, _b;
  const childs = (_b = (_a = getOneElement("channel", feedRoot.children)) === null || _a === void 0 ? void 0 : _a.children) !== null && _b !== void 0 ? _b : [];
  const feed = {
    type: feedRoot.name.substr(0, 3),
    id: "",
    items: getElementsByTagName("item", feedRoot.children).map((item) => {
      const { children } = item;
      const entry = { media: getMediaElements(children) };
      addConditionally(entry, "id", "guid", children);
      addConditionally(entry, "title", "title", children);
      addConditionally(entry, "link", "link", children);
      addConditionally(entry, "description", "description", children);
      const pubDate = fetch2("pubDate", children) || fetch2("dc:date", children);
      if (pubDate) entry.pubDate = new Date(pubDate);
      return entry;
    })
  };
  addConditionally(feed, "title", "title", childs);
  addConditionally(feed, "link", "link", childs);
  addConditionally(feed, "description", "description", childs);
  const updated = fetch2("lastBuildDate", childs);
  if (updated) feed.updated = new Date(updated);
  addConditionally(feed, "author", "managingEditor", childs, true);
  return feed;
}
var MEDIA_KEYS_STRING = [
  "url",
  "type",
  "lang"
];
var MEDIA_KEYS_INT = [
  "fileSize",
  "bitrate",
  "framerate",
  "samplingrate",
  "channels",
  "duration",
  "height",
  "width"
];
function getMediaElements(where) {
  return getElementsByTagName("media:content", where).map((elem) => {
    const { attribs } = elem;
    const media = {
      medium: attribs["medium"],
      isDefault: !!attribs["isDefault"]
    };
    for (const attrib of MEDIA_KEYS_STRING) if (attribs[attrib]) media[attrib] = attribs[attrib];
    for (const attrib of MEDIA_KEYS_INT) if (attribs[attrib]) media[attrib] = parseInt(attribs[attrib], 10);
    if (attribs["expression"]) media.expression = attribs["expression"];
    return media;
  });
}
function getOneElement(tagName, node) {
  return getElementsByTagName(tagName, node, true, 1)[0];
}
function fetch2(tagName, where, recurse = false) {
  return textContent(getElementsByTagName(tagName, where, recurse, 1)).trim();
}
function addConditionally(obj, prop, tagName, where, recurse = false) {
  const val = fetch2(tagName, where, recurse);
  if (val) obj[prop] = val;
}
function isValidFeed(value) {
  return value === "rss" || value === "feed" || value === "rdf:RDF";
}
var esm_exports = /* @__PURE__ */ __exportAll({
  DocumentPosition: () => DocumentPosition,
  append: () => append,
  appendChild: () => appendChild,
  compareDocumentPosition: () => compareDocumentPosition,
  existsOne: () => existsOne$1,
  filter: () => filter,
  find: () => find,
  findAll: () => findAll$1,
  findOne: () => findOne$1,
  findOneChild: () => findOneChild,
  getAttributeValue: () => getAttributeValue$1,
  getChildren: () => getChildren$1,
  getElementById: () => getElementById,
  getElements: () => getElements,
  getElementsByClassName: () => getElementsByClassName,
  getElementsByTagName: () => getElementsByTagName,
  getElementsByTagType: () => getElementsByTagType,
  getFeed: () => getFeed,
  getInnerHTML: () => getInnerHTML,
  getName: () => getName$1,
  getOuterHTML: () => getOuterHTML,
  getParent: () => getParent$1,
  getSiblings: () => getSiblings$1,
  getText: () => getText$1,
  hasAttrib: () => hasAttrib$1,
  hasChildren: () => hasChildren,
  innerText: () => innerText,
  isCDATA: () => isCDATA,
  isComment: () => isComment,
  isDocument: () => isDocument,
  isTag: () => isTag$1,
  isText: () => isText,
  nextElementSibling: () => nextElementSibling,
  prepend: () => prepend,
  prependChild: () => prependChild,
  prevElementSibling: () => prevElementSibling,
  removeElement: () => removeElement,
  removeSubsets: () => removeSubsets$1,
  replaceElement: () => replaceElement,
  testElement: () => testElement,
  textContent: () => textContent,
  uniqueSort: () => uniqueSort
});
var require_boolbase = /* @__PURE__ */ __commonJSMin(((exports, module) => {
  module.exports = {
    trueFunc: function trueFunc() {
      return true;
    },
    falseFunc: function falseFunc() {
      return false;
    }
  };
}));
var require_types = /* @__PURE__ */ __commonJSMin(((exports) => {
  Object.defineProperty(exports, "__esModule", { value: true });
  exports.AttributeAction = exports.IgnoreCaseMode = exports.SelectorType = void 0;
  (function(SelectorType) {
    SelectorType["Attribute"] = "attribute";
    SelectorType["Pseudo"] = "pseudo";
    SelectorType["PseudoElement"] = "pseudo-element";
    SelectorType["Tag"] = "tag";
    SelectorType["Universal"] = "universal";
    SelectorType["Adjacent"] = "adjacent";
    SelectorType["Child"] = "child";
    SelectorType["Descendant"] = "descendant";
    SelectorType["Parent"] = "parent";
    SelectorType["Sibling"] = "sibling";
    SelectorType["ColumnCombinator"] = "column-combinator";
  })(exports.SelectorType || (exports.SelectorType = {}));
  exports.IgnoreCaseMode = {
    Unknown: null,
    QuirksMode: "quirks",
    IgnoreCase: true,
    CaseSensitive: false
  };
  (function(AttributeAction) {
    AttributeAction["Any"] = "any";
    AttributeAction["Element"] = "element";
    AttributeAction["End"] = "end";
    AttributeAction["Equals"] = "equals";
    AttributeAction["Exists"] = "exists";
    AttributeAction["Hyphen"] = "hyphen";
    AttributeAction["Not"] = "not";
    AttributeAction["Start"] = "start";
  })(exports.AttributeAction || (exports.AttributeAction = {}));
}));
var require_parse = /* @__PURE__ */ __commonJSMin(((exports) => {
  Object.defineProperty(exports, "__esModule", { value: true });
  exports.parse = exports.isTraversal = void 0;
  var types_1 = require_types();
  var reName = /^[^\\#]?(?:\\(?:[\da-f]{1,6}\s?|.)|[\w\-\u00b0-\uFFFF])+/;
  var reEscape = /\\([\da-f]{1,6}\s?|(\s)|.)/gi;
  var actionTypes = /* @__PURE__ */ new Map([
    [126, types_1.AttributeAction.Element],
    [94, types_1.AttributeAction.Start],
    [36, types_1.AttributeAction.End],
    [42, types_1.AttributeAction.Any],
    [33, types_1.AttributeAction.Not],
    [124, types_1.AttributeAction.Hyphen]
  ]);
  var unpackPseudos = /* @__PURE__ */ new Set([
    "has",
    "not",
    "matches",
    "is",
    "where",
    "host",
    "host-context"
  ]);
  function isTraversal2(selector) {
    switch (selector.type) {
      case types_1.SelectorType.Adjacent:
      case types_1.SelectorType.Child:
      case types_1.SelectorType.Descendant:
      case types_1.SelectorType.Parent:
      case types_1.SelectorType.Sibling:
      case types_1.SelectorType.ColumnCombinator:
        return true;
      default:
        return false;
    }
  }
  exports.isTraversal = isTraversal2;
  var stripQuotesFromPseudos = /* @__PURE__ */ new Set(["contains", "icontains"]);
  function funescape(_, escaped, escapedWhitespace) {
    var high = parseInt(escaped, 16) - 65536;
    return high !== high || escapedWhitespace ? escaped : high < 0 ? String.fromCharCode(high + 65536) : String.fromCharCode(high >> 10 | 55296, high & 1023 | 56320);
  }
  function unescapeCSS(str) {
    return str.replace(reEscape, funescape);
  }
  function isQuote(c) {
    return c === 39 || c === 34;
  }
  function isWhitespace(c) {
    return c === 32 || c === 9 || c === 10 || c === 12 || c === 13;
  }
  function parse2(selector) {
    var subselects2 = [];
    var endIndex = parseSelector(subselects2, "".concat(selector), 0);
    if (endIndex < selector.length) throw new Error("Unmatched selector: ".concat(selector.slice(endIndex)));
    return subselects2;
  }
  exports.parse = parse2;
  function parseSelector(subselects2, selector, selectorIndex) {
    var tokens = [];
    function getName2(offset) {
      var match = selector.slice(selectorIndex + offset).match(reName);
      if (!match) throw new Error("Expected name, found ".concat(selector.slice(selectorIndex)));
      var name = match[0];
      selectorIndex += offset + name.length;
      return unescapeCSS(name);
    }
    function stripWhitespace(offset) {
      selectorIndex += offset;
      while (selectorIndex < selector.length && isWhitespace(selector.charCodeAt(selectorIndex))) selectorIndex++;
    }
    function readValueWithParenthesis() {
      selectorIndex += 1;
      var start = selectorIndex;
      var counter = 1;
      for (; counter > 0 && selectorIndex < selector.length; selectorIndex++) if (selector.charCodeAt(selectorIndex) === 40 && !isEscaped(selectorIndex)) counter++;
      else if (selector.charCodeAt(selectorIndex) === 41 && !isEscaped(selectorIndex)) counter--;
      if (counter) throw new Error("Parenthesis not matched");
      return unescapeCSS(selector.slice(start, selectorIndex - 1));
    }
    function isEscaped(pos) {
      var slashCount = 0;
      while (selector.charCodeAt(--pos) === 92) slashCount++;
      return (slashCount & 1) === 1;
    }
    function ensureNotTraversal() {
      if (tokens.length > 0 && isTraversal2(tokens[tokens.length - 1])) throw new Error("Did not expect successive traversals.");
    }
    function addTraversal(type) {
      if (tokens.length > 0 && tokens[tokens.length - 1].type === types_1.SelectorType.Descendant) {
        tokens[tokens.length - 1].type = type;
        return;
      }
      ensureNotTraversal();
      tokens.push({ type });
    }
    function addSpecialAttribute(name, action2) {
      tokens.push({
        type: types_1.SelectorType.Attribute,
        name,
        action: action2,
        value: getName2(1),
        namespace: null,
        ignoreCase: "quirks"
      });
    }
    function finalizeSubselector() {
      if (tokens.length && tokens[tokens.length - 1].type === types_1.SelectorType.Descendant) tokens.pop();
      if (tokens.length === 0) throw new Error("Empty sub-selector");
      subselects2.push(tokens);
    }
    stripWhitespace(0);
    if (selector.length === selectorIndex) return selectorIndex;
    loop: while (selectorIndex < selector.length) {
      var firstChar = selector.charCodeAt(selectorIndex);
      switch (firstChar) {
        case 32:
        case 9:
        case 10:
        case 12:
        case 13:
          if (tokens.length === 0 || tokens[0].type !== types_1.SelectorType.Descendant) {
            ensureNotTraversal();
            tokens.push({ type: types_1.SelectorType.Descendant });
          }
          stripWhitespace(1);
          break;
        case 62:
          addTraversal(types_1.SelectorType.Child);
          stripWhitespace(1);
          break;
        case 60:
          addTraversal(types_1.SelectorType.Parent);
          stripWhitespace(1);
          break;
        case 126:
          addTraversal(types_1.SelectorType.Sibling);
          stripWhitespace(1);
          break;
        case 43:
          addTraversal(types_1.SelectorType.Adjacent);
          stripWhitespace(1);
          break;
        case 46:
          addSpecialAttribute("class", types_1.AttributeAction.Element);
          break;
        case 35:
          addSpecialAttribute("id", types_1.AttributeAction.Equals);
          break;
        case 91:
          stripWhitespace(1);
          var name_1 = void 0;
          var namespace = null;
          if (selector.charCodeAt(selectorIndex) === 124) name_1 = getName2(1);
          else if (selector.startsWith("*|", selectorIndex)) {
            namespace = "*";
            name_1 = getName2(2);
          } else {
            name_1 = getName2(0);
            if (selector.charCodeAt(selectorIndex) === 124 && selector.charCodeAt(selectorIndex + 1) !== 61) {
              namespace = name_1;
              name_1 = getName2(1);
            }
          }
          stripWhitespace(0);
          var action = types_1.AttributeAction.Exists;
          var possibleAction = actionTypes.get(selector.charCodeAt(selectorIndex));
          if (possibleAction) {
            action = possibleAction;
            if (selector.charCodeAt(selectorIndex + 1) !== 61) throw new Error("Expected `=`");
            stripWhitespace(2);
          } else if (selector.charCodeAt(selectorIndex) === 61) {
            action = types_1.AttributeAction.Equals;
            stripWhitespace(1);
          }
          var value = "";
          var ignoreCase = null;
          if (action !== "exists") {
            if (isQuote(selector.charCodeAt(selectorIndex))) {
              var quote = selector.charCodeAt(selectorIndex);
              var sectionEnd = selectorIndex + 1;
              while (sectionEnd < selector.length && (selector.charCodeAt(sectionEnd) !== quote || isEscaped(sectionEnd))) sectionEnd += 1;
              if (selector.charCodeAt(sectionEnd) !== quote) throw new Error("Attribute value didn't end");
              value = unescapeCSS(selector.slice(selectorIndex + 1, sectionEnd));
              selectorIndex = sectionEnd + 1;
            } else {
              var valueStart = selectorIndex;
              while (selectorIndex < selector.length && (!isWhitespace(selector.charCodeAt(selectorIndex)) && selector.charCodeAt(selectorIndex) !== 93 || isEscaped(selectorIndex))) selectorIndex += 1;
              value = unescapeCSS(selector.slice(valueStart, selectorIndex));
            }
            stripWhitespace(0);
            var forceIgnore = selector.charCodeAt(selectorIndex) | 32;
            if (forceIgnore === 115) {
              ignoreCase = false;
              stripWhitespace(1);
            } else if (forceIgnore === 105) {
              ignoreCase = true;
              stripWhitespace(1);
            }
          }
          if (selector.charCodeAt(selectorIndex) !== 93) throw new Error("Attribute selector didn't terminate");
          selectorIndex += 1;
          var attributeSelector = {
            type: types_1.SelectorType.Attribute,
            name: name_1,
            action,
            value,
            namespace,
            ignoreCase
          };
          tokens.push(attributeSelector);
          break;
        case 58:
          if (selector.charCodeAt(selectorIndex + 1) === 58) {
            tokens.push({
              type: types_1.SelectorType.PseudoElement,
              name: getName2(2).toLowerCase(),
              data: selector.charCodeAt(selectorIndex) === 40 ? readValueWithParenthesis() : null
            });
            continue;
          }
          var name_2 = getName2(1).toLowerCase();
          var data = null;
          if (selector.charCodeAt(selectorIndex) === 40) {
            if (unpackPseudos.has(name_2)) {
              if (isQuote(selector.charCodeAt(selectorIndex + 1))) throw new Error("Pseudo-selector ".concat(name_2, " cannot be quoted"));
              data = [];
              selectorIndex = parseSelector(data, selector, selectorIndex + 1);
              if (selector.charCodeAt(selectorIndex) !== 41) throw new Error("Missing closing parenthesis in :".concat(name_2, " (").concat(selector, ")"));
              selectorIndex += 1;
            } else {
              data = readValueWithParenthesis();
              if (stripQuotesFromPseudos.has(name_2)) {
                var quot = data.charCodeAt(0);
                if (quot === data.charCodeAt(data.length - 1) && isQuote(quot)) data = data.slice(1, -1);
              }
              data = unescapeCSS(data);
            }
          }
          tokens.push({
            type: types_1.SelectorType.Pseudo,
            name: name_2,
            data
          });
          break;
        case 44:
          finalizeSubselector();
          tokens = [];
          stripWhitespace(1);
          break;
        default:
          if (selector.startsWith("/*", selectorIndex)) {
            var endIndex = selector.indexOf("*/", selectorIndex + 2);
            if (endIndex < 0) throw new Error("Comment was not terminated");
            selectorIndex = endIndex + 2;
            if (tokens.length === 0) stripWhitespace(0);
            break;
          }
          var namespace = null;
          var name_3 = void 0;
          if (firstChar === 42) {
            selectorIndex += 1;
            name_3 = "*";
          } else if (firstChar === 124) {
            name_3 = "";
            if (selector.charCodeAt(selectorIndex + 1) === 124) {
              addTraversal(types_1.SelectorType.ColumnCombinator);
              stripWhitespace(2);
              break;
            }
          } else if (reName.test(selector.slice(selectorIndex))) name_3 = getName2(0);
          else break loop;
          if (selector.charCodeAt(selectorIndex) === 124 && selector.charCodeAt(selectorIndex + 1) !== 124) {
            namespace = name_3;
            if (selector.charCodeAt(selectorIndex + 1) === 42) {
              name_3 = "*";
              selectorIndex += 2;
            } else name_3 = getName2(1);
          }
          tokens.push(name_3 === "*" ? {
            type: types_1.SelectorType.Universal,
            namespace
          } : {
            type: types_1.SelectorType.Tag,
            name: name_3,
            namespace
          });
      }
    }
    finalizeSubselector();
    return selectorIndex;
  }
}));
var require_stringify = /* @__PURE__ */ __commonJSMin(((exports) => {
  var __spreadArray = exports && exports.__spreadArray || function(to, from, pack) {
    if (pack || arguments.length === 2) {
      for (var i = 0, l = from.length, ar; i < l; i++) if (ar || !(i in from)) {
        if (!ar) ar = Array.prototype.slice.call(from, 0, i);
        ar[i] = from[i];
      }
    }
    return to.concat(ar || Array.prototype.slice.call(from));
  };
  Object.defineProperty(exports, "__esModule", { value: true });
  exports.stringify = void 0;
  var types_1 = require_types();
  var attribValChars = ["\\", '"'];
  var pseudoValChars = __spreadArray(__spreadArray([], attribValChars, true), ["(", ")"], false);
  var charsToEscapeInAttributeValue = new Set(attribValChars.map(function(c) {
    return c.charCodeAt(0);
  }));
  var charsToEscapeInPseudoValue = new Set(pseudoValChars.map(function(c) {
    return c.charCodeAt(0);
  }));
  var charsToEscapeInName = new Set(__spreadArray(__spreadArray([], pseudoValChars, true), [
    "~",
    "^",
    "$",
    "*",
    "+",
    "!",
    "|",
    ":",
    "[",
    "]",
    " ",
    "."
  ], false).map(function(c) {
    return c.charCodeAt(0);
  }));
  function stringify(selector) {
    return selector.map(function(token) {
      return token.map(stringifyToken).join("");
    }).join(", ");
  }
  exports.stringify = stringify;
  function stringifyToken(token, index, arr) {
    switch (token.type) {
      case types_1.SelectorType.Child:
        return index === 0 ? "> " : " > ";
      case types_1.SelectorType.Parent:
        return index === 0 ? "< " : " < ";
      case types_1.SelectorType.Sibling:
        return index === 0 ? "~ " : " ~ ";
      case types_1.SelectorType.Adjacent:
        return index === 0 ? "+ " : " + ";
      case types_1.SelectorType.Descendant:
        return " ";
      case types_1.SelectorType.ColumnCombinator:
        return index === 0 ? "|| " : " || ";
      case types_1.SelectorType.Universal:
        return token.namespace === "*" && index + 1 < arr.length && "name" in arr[index + 1] ? "" : "".concat(getNamespace(token.namespace), "*");
      case types_1.SelectorType.Tag:
        return getNamespacedName(token);
      case types_1.SelectorType.PseudoElement:
        return "::".concat(escapeName(token.name, charsToEscapeInName)).concat(token.data === null ? "" : "(".concat(escapeName(token.data, charsToEscapeInPseudoValue), ")"));
      case types_1.SelectorType.Pseudo:
        return ":".concat(escapeName(token.name, charsToEscapeInName)).concat(token.data === null ? "" : "(".concat(typeof token.data === "string" ? escapeName(token.data, charsToEscapeInPseudoValue) : stringify(token.data), ")"));
      case types_1.SelectorType.Attribute:
        if (token.name === "id" && token.action === types_1.AttributeAction.Equals && token.ignoreCase === "quirks" && !token.namespace) return "#".concat(escapeName(token.value, charsToEscapeInName));
        if (token.name === "class" && token.action === types_1.AttributeAction.Element && token.ignoreCase === "quirks" && !token.namespace) return ".".concat(escapeName(token.value, charsToEscapeInName));
        var name_1 = getNamespacedName(token);
        if (token.action === types_1.AttributeAction.Exists) return "[".concat(name_1, "]");
        return "[".concat(name_1).concat(getActionValue(token.action), '="').concat(escapeName(token.value, charsToEscapeInAttributeValue), '"').concat(token.ignoreCase === null ? "" : token.ignoreCase ? " i" : " s", "]");
    }
  }
  function getActionValue(action) {
    switch (action) {
      case types_1.AttributeAction.Equals:
        return "";
      case types_1.AttributeAction.Element:
        return "~";
      case types_1.AttributeAction.Start:
        return "^";
      case types_1.AttributeAction.End:
        return "$";
      case types_1.AttributeAction.Any:
        return "*";
      case types_1.AttributeAction.Not:
        return "!";
      case types_1.AttributeAction.Hyphen:
        return "|";
      case types_1.AttributeAction.Exists:
        throw new Error("Shouldn't be here");
    }
  }
  function getNamespacedName(token) {
    return "".concat(getNamespace(token.namespace)).concat(escapeName(token.name, charsToEscapeInName));
  }
  function getNamespace(namespace) {
    return namespace !== null ? "".concat(namespace === "*" ? "*" : escapeName(namespace, charsToEscapeInName), "|") : "";
  }
  function escapeName(str, charsToEscape) {
    var lastIdx = 0;
    var ret = "";
    for (var i = 0; i < str.length; i++) if (charsToEscape.has(str.charCodeAt(i))) {
      ret += "".concat(str.slice(lastIdx, i), "\\").concat(str.charAt(i));
      lastIdx = i + 1;
    }
    return ret.length > 0 ? ret + str.slice(lastIdx) : str;
  }
}));
var require_commonjs = /* @__PURE__ */ __commonJSMin(((exports) => {
  var __createBinding = exports && exports.__createBinding || (Object.create ? (function(o, m, k, k2) {
    if (k2 === void 0) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) desc = {
      enumerable: true,
      get: function() {
        return m[k];
      }
    };
    Object.defineProperty(o, k2, desc);
  }) : (function(o, m, k, k2) {
    if (k2 === void 0) k2 = k;
    o[k2] = m[k];
  }));
  var __exportStar = exports && exports.__exportStar || function(m, exports$1) {
    for (var p in m) if (p !== "default" && !Object.prototype.hasOwnProperty.call(exports$1, p)) __createBinding(exports$1, m, p);
  };
  Object.defineProperty(exports, "__esModule", { value: true });
  exports.stringify = exports.parse = exports.isTraversal = void 0;
  __exportStar(require_types(), exports);
  var parse_1 = require_parse();
  Object.defineProperty(exports, "isTraversal", {
    enumerable: true,
    get: function() {
      return parse_1.isTraversal;
    }
  });
  Object.defineProperty(exports, "parse", {
    enumerable: true,
    get: function() {
      return parse_1.parse;
    }
  });
  var stringify_1 = require_stringify();
  Object.defineProperty(exports, "stringify", {
    enumerable: true,
    get: function() {
      return stringify_1.stringify;
    }
  });
}));
var import_boolbase = /* @__PURE__ */ __toESM(require_boolbase(), 1);
var import_commonjs = require_commonjs();
var procedure = /* @__PURE__ */ new Map([
  [import_commonjs.SelectorType.Universal, 50],
  [import_commonjs.SelectorType.Tag, 30],
  [import_commonjs.SelectorType.Attribute, 1],
  [import_commonjs.SelectorType.Pseudo, 0]
]);
function isTraversal(token) {
  return !procedure.has(token.type);
}
var attributes = /* @__PURE__ */ new Map([
  [import_commonjs.AttributeAction.Exists, 10],
  [import_commonjs.AttributeAction.Equals, 8],
  [import_commonjs.AttributeAction.Not, 7],
  [import_commonjs.AttributeAction.Start, 6],
  [import_commonjs.AttributeAction.End, 6],
  [import_commonjs.AttributeAction.Any, 5]
]);
function sortByProcedure(arr) {
  const procs = arr.map(getProcedure);
  for (let i = 1; i < arr.length; i++) {
    const procNew = procs[i];
    if (procNew < 0) continue;
    for (let j = i - 1; j >= 0 && procNew < procs[j]; j--) {
      const token = arr[j + 1];
      arr[j + 1] = arr[j];
      arr[j] = token;
      procs[j + 1] = procs[j];
      procs[j] = procNew;
    }
  }
}
function getProcedure(token) {
  var _a, _b;
  let proc = (_a = procedure.get(token.type)) !== null && _a !== void 0 ? _a : -1;
  if (token.type === import_commonjs.SelectorType.Attribute) {
    proc = (_b = attributes.get(token.action)) !== null && _b !== void 0 ? _b : 4;
    if (token.action === import_commonjs.AttributeAction.Equals && token.name === "id") proc = 9;
    if (token.ignoreCase) proc >>= 1;
  } else if (token.type === import_commonjs.SelectorType.Pseudo) {
    if (!token.data) proc = 3;
    else if (token.name === "has" || token.name === "contains") proc = 0;
    else if (Array.isArray(token.data)) {
      proc = Math.min(...token.data.map((d2) => Math.min(...d2.map(getProcedure))));
      if (proc < 0) proc = 0;
    } else proc = 2;
  }
  return proc;
}
var reChars = /[-[\]{}()*+?.,\\^$|#\s]/g;
function escapeRegex(value) {
  return value.replace(reChars, "\\$&");
}
var caseInsensitiveAttributes = /* @__PURE__ */ new Set([
  "accept",
  "accept-charset",
  "align",
  "alink",
  "axis",
  "bgcolor",
  "charset",
  "checked",
  "clear",
  "codetype",
  "color",
  "compact",
  "declare",
  "defer",
  "dir",
  "direction",
  "disabled",
  "enctype",
  "face",
  "frame",
  "hreflang",
  "http-equiv",
  "lang",
  "language",
  "link",
  "media",
  "method",
  "multiple",
  "nohref",
  "noresize",
  "noshade",
  "nowrap",
  "readonly",
  "rel",
  "rev",
  "rules",
  "scope",
  "scrolling",
  "selected",
  "shape",
  "target",
  "text",
  "type",
  "valign",
  "valuetype",
  "vlink"
]);
function shouldIgnoreCase(selector, options) {
  return typeof selector.ignoreCase === "boolean" ? selector.ignoreCase : selector.ignoreCase === "quirks" ? !!options.quirksMode : !options.xmlMode && caseInsensitiveAttributes.has(selector.name);
}
var attributeRules = {
  equals(next, data, options) {
    const { adapter } = options;
    const { name } = data;
    let { value } = data;
    if (shouldIgnoreCase(data, options)) {
      value = value.toLowerCase();
      return (elem) => {
        const attr = adapter.getAttributeValue(elem, name);
        return attr != null && attr.length === value.length && attr.toLowerCase() === value && next(elem);
      };
    }
    return (elem) => adapter.getAttributeValue(elem, name) === value && next(elem);
  },
  hyphen(next, data, options) {
    const { adapter } = options;
    const { name } = data;
    let { value } = data;
    const len = value.length;
    if (shouldIgnoreCase(data, options)) {
      value = value.toLowerCase();
      return function hyphenIC(elem) {
        const attr = adapter.getAttributeValue(elem, name);
        return attr != null && (attr.length === len || attr.charAt(len) === "-") && attr.substr(0, len).toLowerCase() === value && next(elem);
      };
    }
    return function hyphen(elem) {
      const attr = adapter.getAttributeValue(elem, name);
      return attr != null && (attr.length === len || attr.charAt(len) === "-") && attr.substr(0, len) === value && next(elem);
    };
  },
  element(next, data, options) {
    const { adapter } = options;
    const { name, value } = data;
    if (/\s/.test(value)) return import_boolbase.default.falseFunc;
    const regex = new RegExp(`(?:^|\\s)${escapeRegex(value)}(?:$|\\s)`, shouldIgnoreCase(data, options) ? "i" : "");
    return function element(elem) {
      const attr = adapter.getAttributeValue(elem, name);
      return attr != null && attr.length >= value.length && regex.test(attr) && next(elem);
    };
  },
  exists(next, { name }, { adapter }) {
    return (elem) => adapter.hasAttrib(elem, name) && next(elem);
  },
  start(next, data, options) {
    const { adapter } = options;
    const { name } = data;
    let { value } = data;
    const len = value.length;
    if (len === 0) return import_boolbase.default.falseFunc;
    if (shouldIgnoreCase(data, options)) {
      value = value.toLowerCase();
      return (elem) => {
        const attr = adapter.getAttributeValue(elem, name);
        return attr != null && attr.length >= len && attr.substr(0, len).toLowerCase() === value && next(elem);
      };
    }
    return (elem) => {
      var _a;
      return !!((_a = adapter.getAttributeValue(elem, name)) === null || _a === void 0 ? void 0 : _a.startsWith(value)) && next(elem);
    };
  },
  end(next, data, options) {
    const { adapter } = options;
    const { name } = data;
    let { value } = data;
    const len = -value.length;
    if (len === 0) return import_boolbase.default.falseFunc;
    if (shouldIgnoreCase(data, options)) {
      value = value.toLowerCase();
      return (elem) => {
        var _a;
        return ((_a = adapter.getAttributeValue(elem, name)) === null || _a === void 0 ? void 0 : _a.substr(len).toLowerCase()) === value && next(elem);
      };
    }
    return (elem) => {
      var _a;
      return !!((_a = adapter.getAttributeValue(elem, name)) === null || _a === void 0 ? void 0 : _a.endsWith(value)) && next(elem);
    };
  },
  any(next, data, options) {
    const { adapter } = options;
    const { name, value } = data;
    if (value === "") return import_boolbase.default.falseFunc;
    if (shouldIgnoreCase(data, options)) {
      const regex = new RegExp(escapeRegex(value), "i");
      return function anyIC(elem) {
        const attr = adapter.getAttributeValue(elem, name);
        return attr != null && attr.length >= value.length && regex.test(attr) && next(elem);
      };
    }
    return (elem) => {
      var _a;
      return !!((_a = adapter.getAttributeValue(elem, name)) === null || _a === void 0 ? void 0 : _a.includes(value)) && next(elem);
    };
  },
  not(next, data, options) {
    const { adapter } = options;
    const { name } = data;
    let { value } = data;
    if (value === "") return (elem) => !!adapter.getAttributeValue(elem, name) && next(elem);
    else if (shouldIgnoreCase(data, options)) {
      value = value.toLowerCase();
      return (elem) => {
        const attr = adapter.getAttributeValue(elem, name);
        return (attr == null || attr.length !== value.length || attr.toLowerCase() !== value) && next(elem);
      };
    }
    return (elem) => adapter.getAttributeValue(elem, name) !== value && next(elem);
  }
};
var whitespace = /* @__PURE__ */ new Set([
  9,
  10,
  12,
  13,
  32
]);
var ZERO = "0".charCodeAt(0);
var NINE = "9".charCodeAt(0);
function parse$4(formula) {
  formula = formula.trim().toLowerCase();
  if (formula === "even") return [2, 0];
  else if (formula === "odd") return [2, 1];
  let idx = 0;
  let a = 0;
  let sign = readSign();
  let number = readNumber();
  if (idx < formula.length && formula.charAt(idx) === "n") {
    idx++;
    a = sign * (number !== null && number !== void 0 ? number : 1);
    skipWhitespace();
    if (idx < formula.length) {
      sign = readSign();
      skipWhitespace();
      number = readNumber();
    } else sign = number = 0;
  }
  if (number === null || idx < formula.length) throw new Error(`n-th rule couldn't be parsed ('${formula}')`);
  return [a, sign * number];
  function readSign() {
    if (formula.charAt(idx) === "-") {
      idx++;
      return -1;
    }
    if (formula.charAt(idx) === "+") idx++;
    return 1;
  }
  function readNumber() {
    const start = idx;
    let value = 0;
    while (idx < formula.length && formula.charCodeAt(idx) >= ZERO && formula.charCodeAt(idx) <= NINE) {
      value = value * 10 + (formula.charCodeAt(idx) - ZERO);
      idx++;
    }
    return idx === start ? null : value;
  }
  function skipWhitespace() {
    while (idx < formula.length && whitespace.has(formula.charCodeAt(idx))) idx++;
  }
}
function compile$2(parsed) {
  const a = parsed[0];
  const b = parsed[1] - 1;
  if (b < 0 && a <= 0) return import_boolbase.default.falseFunc;
  if (a === -1) return (index) => index <= b;
  if (a === 0) return (index) => index === b;
  if (a === 1) return b < 0 ? import_boolbase.default.trueFunc : (index) => index >= b;
  const absA = Math.abs(a);
  const bMod = (b % absA + absA) % absA;
  return a > 1 ? (index) => index >= b && index % absA === bMod : (index) => index <= b && index % absA === bMod;
}
function nthCheck(formula) {
  return compile$2(parse$4(formula));
}
function getChildFunc(next, adapter) {
  return (elem) => {
    const parent = adapter.getParent(elem);
    return parent != null && adapter.isTag(parent) && next(elem);
  };
}
var filters = {
  contains(next, text, { adapter }) {
    return function contains(elem) {
      return next(elem) && adapter.getText(elem).includes(text);
    };
  },
  icontains(next, text, { adapter }) {
    const itext = text.toLowerCase();
    return function icontains(elem) {
      return next(elem) && adapter.getText(elem).toLowerCase().includes(itext);
    };
  },
  "nth-child"(next, rule, { adapter, equals }) {
    const func = nthCheck(rule);
    if (func === import_boolbase.default.falseFunc) return import_boolbase.default.falseFunc;
    if (func === import_boolbase.default.trueFunc) return getChildFunc(next, adapter);
    return function nthChild(elem) {
      const siblings = adapter.getSiblings(elem);
      let pos = 0;
      for (let i = 0; i < siblings.length; i++) {
        if (equals(elem, siblings[i])) break;
        if (adapter.isTag(siblings[i])) pos++;
      }
      return func(pos) && next(elem);
    };
  },
  "nth-last-child"(next, rule, { adapter, equals }) {
    const func = nthCheck(rule);
    if (func === import_boolbase.default.falseFunc) return import_boolbase.default.falseFunc;
    if (func === import_boolbase.default.trueFunc) return getChildFunc(next, adapter);
    return function nthLastChild(elem) {
      const siblings = adapter.getSiblings(elem);
      let pos = 0;
      for (let i = siblings.length - 1; i >= 0; i--) {
        if (equals(elem, siblings[i])) break;
        if (adapter.isTag(siblings[i])) pos++;
      }
      return func(pos) && next(elem);
    };
  },
  "nth-of-type"(next, rule, { adapter, equals }) {
    const func = nthCheck(rule);
    if (func === import_boolbase.default.falseFunc) return import_boolbase.default.falseFunc;
    if (func === import_boolbase.default.trueFunc) return getChildFunc(next, adapter);
    return function nthOfType(elem) {
      const siblings = adapter.getSiblings(elem);
      let pos = 0;
      for (let i = 0; i < siblings.length; i++) {
        const currentSibling = siblings[i];
        if (equals(elem, currentSibling)) break;
        if (adapter.isTag(currentSibling) && adapter.getName(currentSibling) === adapter.getName(elem)) pos++;
      }
      return func(pos) && next(elem);
    };
  },
  "nth-last-of-type"(next, rule, { adapter, equals }) {
    const func = nthCheck(rule);
    if (func === import_boolbase.default.falseFunc) return import_boolbase.default.falseFunc;
    if (func === import_boolbase.default.trueFunc) return getChildFunc(next, adapter);
    return function nthLastOfType(elem) {
      const siblings = adapter.getSiblings(elem);
      let pos = 0;
      for (let i = siblings.length - 1; i >= 0; i--) {
        const currentSibling = siblings[i];
        if (equals(elem, currentSibling)) break;
        if (adapter.isTag(currentSibling) && adapter.getName(currentSibling) === adapter.getName(elem)) pos++;
      }
      return func(pos) && next(elem);
    };
  },
  root(next, _rule, { adapter }) {
    return (elem) => {
      const parent = adapter.getParent(elem);
      return (parent == null || !adapter.isTag(parent)) && next(elem);
    };
  },
  scope(next, rule, options, context) {
    const { equals } = options;
    if (!context || context.length === 0) return filters["root"](next, rule, options);
    if (context.length === 1) return (elem) => equals(context[0], elem) && next(elem);
    return (elem) => context.includes(elem) && next(elem);
  },
  hover: dynamicStatePseudo("isHovered"),
  visited: dynamicStatePseudo("isVisited"),
  active: dynamicStatePseudo("isActive")
};
function dynamicStatePseudo(name) {
  return function dynamicPseudo(next, _rule, { adapter }) {
    const func = adapter[name];
    if (typeof func !== "function") return import_boolbase.default.falseFunc;
    return function active(elem) {
      return func(elem) && next(elem);
    };
  };
}
var pseudos = {
  empty(elem, { adapter }) {
    return !adapter.getChildren(elem).some((elem2) => adapter.isTag(elem2) || adapter.getText(elem2) !== "");
  },
  "first-child"(elem, { adapter, equals }) {
    if (adapter.prevElementSibling) return adapter.prevElementSibling(elem) == null;
    const firstChild = adapter.getSiblings(elem).find((elem2) => adapter.isTag(elem2));
    return firstChild != null && equals(elem, firstChild);
  },
  "last-child"(elem, { adapter, equals }) {
    const siblings = adapter.getSiblings(elem);
    for (let i = siblings.length - 1; i >= 0; i--) {
      if (equals(elem, siblings[i])) return true;
      if (adapter.isTag(siblings[i])) break;
    }
    return false;
  },
  "first-of-type"(elem, { adapter, equals }) {
    const siblings = adapter.getSiblings(elem);
    const elemName = adapter.getName(elem);
    for (let i = 0; i < siblings.length; i++) {
      const currentSibling = siblings[i];
      if (equals(elem, currentSibling)) return true;
      if (adapter.isTag(currentSibling) && adapter.getName(currentSibling) === elemName) break;
    }
    return false;
  },
  "last-of-type"(elem, { adapter, equals }) {
    const siblings = adapter.getSiblings(elem);
    const elemName = adapter.getName(elem);
    for (let i = siblings.length - 1; i >= 0; i--) {
      const currentSibling = siblings[i];
      if (equals(elem, currentSibling)) return true;
      if (adapter.isTag(currentSibling) && adapter.getName(currentSibling) === elemName) break;
    }
    return false;
  },
  "only-of-type"(elem, { adapter, equals }) {
    const elemName = adapter.getName(elem);
    return adapter.getSiblings(elem).every((sibling) => equals(elem, sibling) || !adapter.isTag(sibling) || adapter.getName(sibling) !== elemName);
  },
  "only-child"(elem, { adapter, equals }) {
    return adapter.getSiblings(elem).every((sibling) => equals(elem, sibling) || !adapter.isTag(sibling));
  }
};
function verifyPseudoArgs(func, name, subselect, argIndex) {
  if (subselect === null) {
    if (func.length > argIndex) throw new Error(`Pseudo-class :${name} requires an argument`);
  } else if (func.length === argIndex) throw new Error(`Pseudo-class :${name} doesn't have any arguments`);
}
var aliases = {
  "any-link": ":is(a, area, link)[href]",
  link: ":any-link:not(:visited)",
  disabled: `:is(
        :is(button, input, select, textarea, optgroup, option)[disabled],
        optgroup[disabled] > option,
        fieldset[disabled]:not(fieldset[disabled] legend:first-of-type *)
    )`,
  enabled: ":not(:disabled)",
  checked: ":is(:is(input[type=radio], input[type=checkbox])[checked], option:selected)",
  required: ":is(input, select, textarea)[required]",
  optional: ":is(input, select, textarea):not([required])",
  selected: "option:is([selected], select:not([multiple]):not(:has(> option[selected])) > :first-of-type)",
  checkbox: "[type=checkbox]",
  file: "[type=file]",
  password: "[type=password]",
  radio: "[type=radio]",
  reset: "[type=reset]",
  image: "[type=image]",
  submit: "[type=submit]",
  parent: ":not(:empty)",
  header: ":is(h1, h2, h3, h4, h5, h6)",
  button: ":is(button, input[type=button])",
  input: ":is(input, textarea, select, button)",
  text: "input:is(:not([type!='']), [type=text])"
};
var PLACEHOLDER_ELEMENT = {};
function ensureIsTag(next, adapter) {
  if (next === import_boolbase.default.falseFunc) return import_boolbase.default.falseFunc;
  return (elem) => adapter.isTag(elem) && next(elem);
}
function getNextSiblings(elem, adapter) {
  const siblings = adapter.getSiblings(elem);
  if (siblings.length <= 1) return [];
  const elemIndex = siblings.indexOf(elem);
  if (elemIndex < 0 || elemIndex === siblings.length - 1) return [];
  return siblings.slice(elemIndex + 1).filter(adapter.isTag);
}
function copyOptions(options) {
  return {
    xmlMode: !!options.xmlMode,
    lowerCaseAttributeNames: !!options.lowerCaseAttributeNames,
    lowerCaseTags: !!options.lowerCaseTags,
    quirksMode: !!options.quirksMode,
    cacheResults: !!options.cacheResults,
    pseudos: options.pseudos,
    adapter: options.adapter,
    equals: options.equals
  };
}
var is$1 = (next, token, options, context, compileToken2) => {
  const func = compileToken2(token, copyOptions(options), context);
  return func === import_boolbase.default.trueFunc ? next : func === import_boolbase.default.falseFunc ? import_boolbase.default.falseFunc : (elem) => func(elem) && next(elem);
};
var subselects = {
  is: is$1,
  /**
  * `:matches` and `:where` are aliases for `:is`.
  */
  matches: is$1,
  where: is$1,
  not(next, token, options, context, compileToken2) {
    const func = compileToken2(token, copyOptions(options), context);
    return func === import_boolbase.default.falseFunc ? next : func === import_boolbase.default.trueFunc ? import_boolbase.default.falseFunc : (elem) => !func(elem) && next(elem);
  },
  has(next, subselect, options, _context, compileToken2) {
    const { adapter } = options;
    const opts = copyOptions(options);
    opts.relativeSelector = true;
    const context = subselect.some((s) => s.some(isTraversal)) ? [PLACEHOLDER_ELEMENT] : void 0;
    const compiled = compileToken2(subselect, opts, context);
    if (compiled === import_boolbase.default.falseFunc) return import_boolbase.default.falseFunc;
    const hasElement = ensureIsTag(compiled, adapter);
    if (context && compiled !== import_boolbase.default.trueFunc) {
      const { shouldTestNextSiblings = false } = compiled;
      return (elem) => {
        if (!next(elem)) return false;
        context[0] = elem;
        const childs = adapter.getChildren(elem);
        const nextElements = shouldTestNextSiblings ? [...childs, ...getNextSiblings(elem, adapter)] : childs;
        return adapter.existsOne(hasElement, nextElements);
      };
    }
    return (elem) => next(elem) && adapter.existsOne(hasElement, adapter.getChildren(elem));
  }
};
function compilePseudoSelector(next, selector, options, context, compileToken2) {
  var _a;
  const { name, data } = selector;
  if (Array.isArray(data)) {
    if (!(name in subselects)) throw new Error(`Unknown pseudo-class :${name}(${data})`);
    return subselects[name](next, data, options, context, compileToken2);
  }
  const userPseudo = (_a = options.pseudos) === null || _a === void 0 ? void 0 : _a[name];
  const stringPseudo = typeof userPseudo === "string" ? userPseudo : aliases[name];
  if (typeof stringPseudo === "string") {
    if (data != null) throw new Error(`Pseudo ${name} doesn't have any arguments`);
    const alias = (0, import_commonjs.parse)(stringPseudo);
    return subselects["is"](next, alias, options, context, compileToken2);
  }
  if (typeof userPseudo === "function") {
    verifyPseudoArgs(userPseudo, name, data, 1);
    return (elem) => userPseudo(elem, data) && next(elem);
  }
  if (name in filters) return filters[name](next, data, options, context);
  if (name in pseudos) {
    const pseudo = pseudos[name];
    verifyPseudoArgs(pseudo, name, data, 2);
    return (elem) => pseudo(elem, options, data) && next(elem);
  }
  throw new Error(`Unknown pseudo-class :${name}`);
}
function getElementParent(node, adapter) {
  const parent = adapter.getParent(node);
  if (parent && adapter.isTag(parent)) return parent;
  return null;
}
function compileGeneralSelector(next, selector, options, context, compileToken2) {
  const { adapter, equals } = options;
  switch (selector.type) {
    case import_commonjs.SelectorType.PseudoElement:
      throw new Error("Pseudo-elements are not supported by css-select");
    case import_commonjs.SelectorType.ColumnCombinator:
      throw new Error("Column combinators are not yet supported by css-select");
    case import_commonjs.SelectorType.Attribute:
      if (selector.namespace != null) throw new Error("Namespaced attributes are not yet supported by css-select");
      if (!options.xmlMode || options.lowerCaseAttributeNames) selector.name = selector.name.toLowerCase();
      return attributeRules[selector.action](next, selector, options);
    case import_commonjs.SelectorType.Pseudo:
      return compilePseudoSelector(next, selector, options, context, compileToken2);
    case import_commonjs.SelectorType.Tag: {
      if (selector.namespace != null) throw new Error("Namespaced tag names are not yet supported by css-select");
      let { name } = selector;
      if (!options.xmlMode || options.lowerCaseTags) name = name.toLowerCase();
      return function tag(elem) {
        return adapter.getName(elem) === name && next(elem);
      };
    }
    case import_commonjs.SelectorType.Descendant: {
      if (options.cacheResults === false || typeof WeakSet === "undefined") return function descendant(elem) {
        let current = elem;
        while (current = getElementParent(current, adapter)) if (next(current)) return true;
        return false;
      };
      const isFalseCache = /* @__PURE__ */ new WeakSet();
      return function cachedDescendant(elem) {
        let current = elem;
        while (current = getElementParent(current, adapter)) if (!isFalseCache.has(current)) {
          if (adapter.isTag(current) && next(current)) return true;
          isFalseCache.add(current);
        }
        return false;
      };
    }
    case "_flexibleDescendant":
      return function flexibleDescendant(elem) {
        let current = elem;
        do
          if (next(current)) return true;
        while (current = getElementParent(current, adapter));
        return false;
      };
    case import_commonjs.SelectorType.Parent:
      return function parent(elem) {
        return adapter.getChildren(elem).some((elem2) => adapter.isTag(elem2) && next(elem2));
      };
    case import_commonjs.SelectorType.Child:
      return function child(elem) {
        const parent = adapter.getParent(elem);
        return parent != null && adapter.isTag(parent) && next(parent);
      };
    case import_commonjs.SelectorType.Sibling:
      return function sibling(elem) {
        const siblings = adapter.getSiblings(elem);
        for (let i = 0; i < siblings.length; i++) {
          const currentSibling = siblings[i];
          if (equals(elem, currentSibling)) break;
          if (adapter.isTag(currentSibling) && next(currentSibling)) return true;
        }
        return false;
      };
    case import_commonjs.SelectorType.Adjacent:
      if (adapter.prevElementSibling) return function adjacent(elem) {
        const previous = adapter.prevElementSibling(elem);
        return previous != null && next(previous);
      };
      return function adjacent(elem) {
        const siblings = adapter.getSiblings(elem);
        let lastElement;
        for (let i = 0; i < siblings.length; i++) {
          const currentSibling = siblings[i];
          if (equals(elem, currentSibling)) break;
          if (adapter.isTag(currentSibling)) lastElement = currentSibling;
        }
        return !!lastElement && next(lastElement);
      };
    case import_commonjs.SelectorType.Universal:
      if (selector.namespace != null && selector.namespace !== "*") throw new Error("Namespaced universal selectors are not yet supported by css-select");
      return next;
  }
}
function compile$1(selector, options, context) {
  return ensureIsTag(compileUnsafe(selector, options, context), options.adapter);
}
function compileUnsafe(selector, options, context) {
  return compileToken(typeof selector === "string" ? (0, import_commonjs.parse)(selector) : selector, options, context);
}
function includesScopePseudo(t) {
  return t.type === import_commonjs.SelectorType.Pseudo && (t.name === "scope" || Array.isArray(t.data) && t.data.some((data) => data.some(includesScopePseudo)));
}
var DESCENDANT_TOKEN = { type: import_commonjs.SelectorType.Descendant };
var FLEXIBLE_DESCENDANT_TOKEN = { type: "_flexibleDescendant" };
var SCOPE_TOKEN = {
  type: import_commonjs.SelectorType.Pseudo,
  name: "scope",
  data: null
};
function absolutize(token, { adapter }, context) {
  const hasContext = !!(context === null || context === void 0 ? void 0 : context.every((e) => {
    const parent = adapter.isTag(e) && adapter.getParent(e);
    return e === PLACEHOLDER_ELEMENT || parent && adapter.isTag(parent);
  }));
  for (const t of token) {
    if (t.length > 0 && isTraversal(t[0]) && t[0].type !== import_commonjs.SelectorType.Descendant) {
    } else if (hasContext && !t.some(includesScopePseudo)) t.unshift(DESCENDANT_TOKEN);
    else continue;
    t.unshift(SCOPE_TOKEN);
  }
}
function compileToken(token, options, context) {
  var _a;
  token.forEach(sortByProcedure);
  context = (_a = options.context) !== null && _a !== void 0 ? _a : context;
  const isArrayContext = Array.isArray(context);
  const finalContext = context && (Array.isArray(context) ? context : [context]);
  if (options.relativeSelector !== false) absolutize(token, options, finalContext);
  else if (token.some((t) => t.length > 0 && isTraversal(t[0]))) throw new Error("Relative selectors are not allowed when the `relativeSelector` option is disabled");
  let shouldTestNextSiblings = false;
  const query = token.map((rules) => {
    if (rules.length >= 2) {
      const [first, second] = rules;
      if (first.type !== import_commonjs.SelectorType.Pseudo || first.name !== "scope") {
      } else if (isArrayContext && second.type === import_commonjs.SelectorType.Descendant) rules[1] = FLEXIBLE_DESCENDANT_TOKEN;
      else if (second.type === import_commonjs.SelectorType.Adjacent || second.type === import_commonjs.SelectorType.Sibling) shouldTestNextSiblings = true;
    }
    return compileRules(rules, options, finalContext);
  }).reduce(reduceRules, import_boolbase.default.falseFunc);
  query.shouldTestNextSiblings = shouldTestNextSiblings;
  return query;
}
function compileRules(rules, options, context) {
  var _a;
  return rules.reduce((previous, rule) => previous === import_boolbase.default.falseFunc ? import_boolbase.default.falseFunc : compileGeneralSelector(previous, rule, options, context, compileToken), (_a = options.rootFunc) !== null && _a !== void 0 ? _a : import_boolbase.default.trueFunc);
}
function reduceRules(a, b) {
  if (b === import_boolbase.default.falseFunc || a === import_boolbase.default.trueFunc) return a;
  if (a === import_boolbase.default.falseFunc || b === import_boolbase.default.trueFunc) return b;
  return function combine(elem) {
    return a(elem) || b(elem);
  };
}
var defaultEquals = (a, b) => a === b;
var defaultOptions = {
  adapter: esm_exports,
  equals: defaultEquals
};
function convertOptionFormats(options) {
  var _a, _b, _c, _d;
  const opts = options !== null && options !== void 0 ? options : defaultOptions;
  (_a = opts.adapter) !== null && _a !== void 0 || (opts.adapter = esm_exports);
  (_b = opts.equals) !== null && _b !== void 0 || (opts.equals = (_d = (_c = opts.adapter) === null || _c === void 0 ? void 0 : _c.equals) !== null && _d !== void 0 ? _d : defaultEquals);
  return opts;
}
function getSelectorFunc(searchFunc) {
  return function select(query, elements, options) {
    const opts = convertOptionFormats(options);
    if (typeof query !== "function") query = compileUnsafe(query, opts, elements);
    const filteredElements = prepareContext(elements, opts.adapter, query.shouldTestNextSiblings);
    return searchFunc(query, filteredElements, opts);
  };
}
function prepareContext(elems, adapter, shouldTestNextSiblings = false) {
  if (shouldTestNextSiblings) elems = appendNextSiblings(elems, adapter);
  return Array.isArray(elems) ? adapter.removeSubsets(elems) : adapter.getChildren(elems);
}
function appendNextSiblings(elem, adapter) {
  const elems = Array.isArray(elem) ? elem.slice(0) : [elem];
  const elemsLength = elems.length;
  for (let i = 0; i < elemsLength; i++) {
    const nextSiblings = getNextSiblings(elems[i], adapter);
    elems.push(...nextSiblings);
  }
  return elems;
}
var selectAll = getSelectorFunc((query, elems, options) => query === import_boolbase.default.falseFunc || !elems || elems.length === 0 ? [] : options.adapter.findAll(query, elems));
var selectOne = getSelectorFunc((query, elems, options) => query === import_boolbase.default.falseFunc || !elems || elems.length === 0 ? null : options.adapter.findOne(query, elems));
function is(elem, query, options) {
  const opts = convertOptionFormats(options);
  return (typeof query === "function" ? query : compile$1(query, opts))(elem);
}
function arr_back(arr) {
  return arr[arr.length - 1];
}
function isTag(node) {
  return node && node.nodeType === 1;
}
function getAttributeValue(elem, name) {
  return isTag(elem) ? elem.getAttribute(name) : void 0;
}
function getName(elem) {
  return (elem && elem.rawTagName || "").toLowerCase();
}
function getChildren(node) {
  return node && node.childNodes;
}
function getParent(node) {
  return node ? node.parentNode : null;
}
function getText(node) {
  return node.text;
}
function removeSubsets(nodes) {
  let idx = nodes.length;
  let node;
  let ancestor;
  let replace;
  while (--idx > -1) {
    node = ancestor = nodes[idx];
    nodes[idx] = null;
    replace = true;
    while (ancestor) {
      if (nodes.indexOf(ancestor) > -1) {
        replace = false;
        nodes.splice(idx, 1);
        break;
      }
      ancestor = getParent(ancestor);
    }
    if (replace) nodes[idx] = node;
  }
  return nodes;
}
function existsOne(test, elems) {
  return elems.some((elem) => {
    return isTag(elem) ? test(elem) || existsOne(test, getChildren(elem)) : false;
  });
}
function getSiblings(node) {
  const parent = getParent(node);
  return parent ? getChildren(parent) : [];
}
function hasAttrib(elem, name) {
  return getAttributeValue(elem, name) !== void 0;
}
function findOne(test, elems) {
  let elem = null;
  for (let i = 0, l = elems === null || elems === void 0 ? void 0 : elems.length; i < l && !elem; i++) {
    const el = elems[i];
    if (test(el)) elem = el;
    else {
      const childs = getChildren(el);
      if (childs && childs.length > 0) elem = findOne(test, childs);
    }
  }
  return elem;
}
function findAll(test, nodes) {
  let result = [];
  for (let i = 0, j = nodes.length; i < j; i++) {
    const node = nodes[i];
    if (!isTag(node)) continue;
    if (test(node)) result.push(node);
    const childs = getChildren(node);
    if (childs) result = result.concat(findAll(test, childs));
  }
  return result;
}
var matcher = {
  isTag,
  getAttributeValue,
  getName,
  getChildren,
  getParent,
  getText,
  removeSubsets,
  existsOne,
  getSiblings,
  hasAttrib,
  findOne,
  findAll
};
var VoidTag = class {
  constructor(addClosingSlash = false, tags) {
    this.addClosingSlash = addClosingSlash;
    if (Array.isArray(tags)) this.voidTags = tags.reduce((set, tag) => {
      return set.add(tag.toLowerCase()).add(tag.toUpperCase()).add(tag);
    }, /* @__PURE__ */ new Set());
    else this.voidTags = [
      "area",
      "base",
      "br",
      "col",
      "embed",
      "hr",
      "img",
      "input",
      "link",
      "meta",
      "param",
      "source",
      "track",
      "wbr"
    ].reduce((set, tag) => {
      return set.add(tag.toLowerCase()).add(tag.toUpperCase()).add(tag);
    }, /* @__PURE__ */ new Set());
  }
  formatNode(tag, attrs, innerHTML) {
    const addClosingSlash = this.addClosingSlash;
    const closingSpace = addClosingSlash && attrs && !attrs.endsWith(" ") ? " " : "";
    const closingSlash = addClosingSlash ? `${closingSpace}/` : "";
    return this.isVoidElement(tag.toLowerCase()) ? `<${tag}${attrs}${closingSlash}>` : `<${tag}${attrs}>${innerHTML}</${tag}>`;
  }
  isVoidElement(tag) {
    return this.voidTags.has(tag);
  }
};
var TextNode = class TextNode2 extends Node {
  clone() {
    return new TextNode2(this._rawText, null);
  }
  constructor(rawText, parentNode = null, range) {
    super(parentNode, range);
    this.nodeType = 3;
    this.rawTagName = "";
    this._rawText = rawText;
  }
  get rawText() {
    return this._rawText;
  }
  /**
  * Set rawText and invalidate trimmed caches
  */
  set rawText(text) {
    this._rawText = text;
    this._trimmedRawText = void 0;
    this._trimmedText = void 0;
  }
  /**
  * Returns raw text with all whitespace trimmed except single leading/trailing non-breaking space
  */
  get trimmedRawText() {
    if (this._trimmedRawText !== void 0) return this._trimmedRawText;
    this._trimmedRawText = trimText(this.rawText);
    return this._trimmedRawText;
  }
  /**
  * Returns text with all whitespace trimmed except single leading/trailing non-breaking space
  */
  get trimmedText() {
    if (this._trimmedText !== void 0) return this._trimmedText;
    this._trimmedText = trimText(this.text);
    return this._trimmedText;
  }
  /**
  * Get unescaped text value of current node and its children.
  * @return {string} text content
  */
  get text() {
    return decodeHTML(this.rawText);
  }
  /**
  * Detect if the node contains only white space.
  * @return {boolean}
  */
  get isWhitespace() {
    return /^(\s|&nbsp;)*$/.test(this.rawText);
  }
  toString() {
    return this.rawText;
  }
};
function trimText(text) {
  let i = 0;
  let startPos;
  let endPos;
  while (i >= 0 && i < text.length) {
    if (/\S/.test(text[i])) {
      if (startPos === void 0) {
        startPos = i;
        i = text.length;
      } else {
        endPos = i;
        i = void 0;
      }
    }
    if (startPos === void 0) i++;
    else i--;
  }
  if (startPos === void 0) startPos = 0;
  if (endPos === void 0) endPos = text.length - 1;
  const hasLeadingSpace = startPos > 0 && /[^\S\r\n]/.test(text[startPos - 1]);
  const hasTrailingSpace = endPos < text.length - 1 && /[^\S\r\n]/.test(text[endPos + 1]);
  return (hasLeadingSpace ? " " : "") + text.slice(startPos, endPos + 1) + (hasTrailingSpace ? " " : "");
}
function decode(val) {
  return decodeHTML(val);
}
var Htags = [
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "header",
  "hgroup"
];
var Dtags = [
  "details",
  "dialog",
  "dd",
  "div",
  "dt"
];
var Ftags = [
  "fieldset",
  "figcaption",
  "figure",
  "footer",
  "form"
];
var tableTags = [
  "table",
  "td",
  "tr"
];
var htmlTags = [
  "address",
  "article",
  "aside",
  "blockquote",
  "br",
  "hr",
  "li",
  "main",
  "nav",
  "ol",
  "p",
  "pre",
  "section",
  "ul"
];
var kBlockElements = /* @__PURE__ */ new Set();
function addToKBlockElement(...args) {
  const addToSet = (array) => {
    for (let index = 0; index < array.length; index++) {
      const element = array[index];
      kBlockElements.add(element);
      kBlockElements.add(element.toUpperCase());
    }
  };
  for (const arg of args) addToSet(arg);
}
addToKBlockElement(Htags, Dtags, Ftags, tableTags, htmlTags);
var DOMTokenList = class {
  _validate(c) {
    if (/\s/.test(c)) throw new Error(`DOMException in DOMTokenList.add: The token '${c}' contains HTML space characters, which are not valid in tokens.`);
  }
  constructor(valuesInit = [], afterUpdate = () => null) {
    this._set = new Set(valuesInit);
    this._afterUpdate = afterUpdate;
  }
  add(c) {
    this._validate(c);
    this._set.add(c);
    this._afterUpdate(this);
  }
  replace(c1, c2) {
    this._validate(c2);
    this._set.delete(c1);
    this._set.add(c2);
    this._afterUpdate(this);
  }
  remove(c) {
    this._set.delete(c) && this._afterUpdate(this);
  }
  toggle(c) {
    this._validate(c);
    if (this._set.has(c)) this._set.delete(c);
    else this._set.add(c);
    this._afterUpdate(this);
  }
  contains(c) {
    return this._set.has(c);
  }
  get length() {
    return this._set.size;
  }
  values() {
    return this._set.values();
  }
  get value() {
    return Array.from(this._set.values());
  }
  toString() {
    return Array.from(this._set.values()).join(" ");
  }
};
var HTMLElement = class HTMLElement2 extends Node {
  /**
  * Quote attribute values
  * @param attr attribute value
  * @returns {string} quoted value
  */
  quoteAttribute(attr) {
    if (attr == null) return "null";
    return `"${attr.replace(/"/g, "&quot;")}"`;
  }
  /**
  * Creates an instance of HTMLElement.
  * @param keyAttrs	id and class attribute
  * @param [rawAttrs]	attributes in string
  *
  * @memberof HTMLElement
  */
  constructor(tagName, keyAttrs, rawAttrs = "", parentNode = null, range, voidTag = new VoidTag(), _parseOptions = {}) {
    super(parentNode, range);
    this.rawAttrs = rawAttrs;
    this.voidTag = voidTag;
    this.nodeType = 1;
    this.rawTagName = tagName;
    this.rawAttrs = rawAttrs || "";
    this._id = keyAttrs.id || "";
    this.childNodes = [];
    this._parseOptions = _parseOptions;
    this.classList = new DOMTokenList(keyAttrs.class ? keyAttrs.class.split(/\s+/) : [], (classList) => this.setAttribute("class", classList.toString()));
    if (keyAttrs.id) {
      if (!rawAttrs) this.rawAttrs = `id="${keyAttrs.id}"`;
    }
    if (keyAttrs.class) {
      if (!rawAttrs) {
        const cls = `class="${this.classList.toString()}"`;
        if (this.rawAttrs) this.rawAttrs += ` ${cls}`;
        else this.rawAttrs = cls;
      }
    }
  }
  /**
  * Remove Child element from childNodes array
  * @param {HTMLElement} node     node to remove
  */
  removeChild(node) {
    this.childNodes = this.childNodes.filter((child) => {
      return child !== node;
    });
    return this;
  }
  /**
  * Exchanges given child with new child
  * @param {HTMLElement} oldNode     node to exchange
  * @param {HTMLElement} newNode     new node
  */
  exchangeChild(oldNode, newNode) {
    const children = this.childNodes;
    this.childNodes = children.map((child) => {
      if (child === oldNode) return newNode;
      return child;
    });
    return this;
  }
  get tagName() {
    return this.rawTagName ? this.rawTagName.toUpperCase() : this.rawTagName;
  }
  set tagName(newname) {
    this.rawTagName = newname.toLowerCase();
  }
  get localName() {
    return this.rawTagName.toLowerCase();
  }
  get isVoidElement() {
    return this.voidTag.isVoidElement(this.localName);
  }
  get id() {
    return this._id;
  }
  set id(newid) {
    this.setAttribute("id", newid);
  }
  /**
  * Get escpaed (as-it) text value of current node and its children.
  * @return {string} text content
  */
  get rawText() {
    if (/^br$/i.test(this.rawTagName)) return "\n";
    return this.childNodes.reduce((pre, cur) => {
      return pre += cur.rawText;
    }, "");
  }
  get textContent() {
    return decode(this.rawText);
  }
  set textContent(val) {
    const content = [new TextNode(encode(val), this)];
    this.childNodes = content;
  }
  /**
  * Get unescaped text value of current node and its children.
  * @return {string} text content
  */
  get text() {
    return decode(this.rawText);
  }
  /**
  * Get structured Text (with '\n' etc.)
  * @return {string} structured text
  */
  get structuredText() {
    let currentBlock = [];
    const blocks = [currentBlock];
    function dfs(node) {
      if (node.nodeType === 1) {
        if (kBlockElements.has(node.rawTagName)) {
          if (currentBlock.length > 0) blocks.push(currentBlock = []);
          node.childNodes.forEach(dfs);
          if (currentBlock.length > 0) blocks.push(currentBlock = []);
        } else node.childNodes.forEach(dfs);
      } else if (node.nodeType === 3) {
        if (node.isWhitespace) currentBlock.prependWhitespace = true;
        else {
          let text = node.trimmedText;
          if (currentBlock.prependWhitespace) {
            text = ` ${text}`;
            currentBlock.prependWhitespace = false;
          }
          currentBlock.push(text);
        }
      }
    }
    dfs(this);
    return blocks.map((block) => {
      return block.join("").replace(/\s{2,}/g, " ");
    }).join("\n").replace(/\s+$/, "");
  }
  toString() {
    const tag = this.rawTagName;
    if (tag) {
      const attrs = this.rawAttrs ? ` ${this.rawAttrs}` : "";
      return this.voidTag.formatNode(tag, attrs, this.innerHTML);
    }
    return this.innerHTML;
  }
  get innerHTML() {
    return this.childNodes.map((child) => {
      return child.toString();
    }).join("");
  }
  set innerHTML(content) {
    const r = parse$1(content, this._parseOptions);
    const nodes = r.childNodes.length ? r.childNodes : [new TextNode(content, this)];
    resetParent(nodes, this);
    resetParent(this.childNodes, null);
    this.childNodes = nodes;
  }
  set_content(content, options = {}) {
    if (content instanceof Node) content = [content];
    else if (typeof content == "string") {
      options = _objectSpread2(_objectSpread2({}, this._parseOptions), options);
      const r = parse$1(content, options);
      content = r.childNodes.length ? r.childNodes : [new TextNode(r.innerHTML, this)];
    }
    resetParent(this.childNodes, null);
    resetParent(content, this);
    this.childNodes = content;
    return this;
  }
  replaceWith(...nodes) {
    const parent = this.parentNode;
    const content = nodes.map((node) => {
      if (node instanceof Node) return [node];
      else if (typeof node == "string") {
        const r = parse$1(node, this._parseOptions);
        return r.childNodes.length ? r.childNodes : [new TextNode(node, this)];
      }
      return [];
    }).flat();
    const idx = parent.childNodes.findIndex((child) => {
      return child === this;
    });
    resetParent([this], null);
    parent.childNodes = [
      ...parent.childNodes.slice(0, idx),
      ...resetParent(content, parent),
      ...parent.childNodes.slice(idx + 1)
    ];
    return this;
  }
  get outerHTML() {
    return this.toString();
  }
  /**
  * Trim element from right (in block) after seeing pattern in a TextNode.
  * @param  {RegExp} pattern pattern to find
  * @return {HTMLElement}    reference to current node
  */
  trimRight(pattern) {
    for (let i = 0; i < this.childNodes.length; i++) {
      const childNode = this.childNodes[i];
      if (childNode.nodeType === 1) childNode.trimRight(pattern);
      else {
        const index = childNode.rawText.search(pattern);
        if (index > -1) {
          childNode.rawText = childNode.rawText.substr(0, index);
          this.childNodes.length = i + 1;
        }
      }
    }
    return this;
  }
  /**
  * Get DOM structure
  * @return {string} structure
  */
  get structure() {
    const res = [];
    let indention = 0;
    function write(str) {
      res.push("  ".repeat(indention) + str);
    }
    function dfs(node) {
      const idStr = node._id ? `#${node._id}` : "";
      const classStr = node.classList.length ? `.${node.classList.value.join(".")}` : "";
      write(`${node.rawTagName}${idStr}${classStr}`);
      indention++;
      node.childNodes.forEach((childNode) => {
        if (childNode.nodeType === 1) dfs(childNode);
        else if (childNode.nodeType === 3) {
          if (!childNode.isWhitespace) write("#text");
        }
      });
      indention--;
    }
    dfs(this);
    return res.join("\n");
  }
  /**
  * Remove whitespaces in this sub tree.
  * @return {HTMLElement} pointer to this
  */
  removeWhitespace() {
    let o = 0;
    this.childNodes.forEach((node) => {
      if (node.nodeType === 3) {
        if (node.isWhitespace) return;
        node.rawText = node.trimmedRawText;
      } else if (node.nodeType === 1) node.removeWhitespace();
      this.childNodes[o++] = node;
    });
    this.childNodes.length = o;
    const attrs = Object.keys(this.rawAttributes).map((key2) => {
      const val = this.quoteAttribute(this.rawAttributes[key2]);
      if (val === "null" || val === '""') return key2;
      return `${key2}=${val}`;
    }).join(" ");
    this.rawAttrs = attrs;
    delete this._rawAttrs;
    return this;
  }
  /**
  * Query CSS selector to find matching nodes.
  * @param  {string}         selector Simplified CSS selector
  * @return {HTMLElement[]}  matching elements
  */
  querySelectorAll(selector) {
    return selectAll(selector, this, {
      xmlMode: true,
      adapter: matcher
    });
  }
  /**
  * Query CSS Selector to find matching node.
  * @param  {string}         selector Simplified CSS selector
  * @return {(HTMLElement|null)}    matching node
  */
  querySelector(selector) {
    return selectOne(selector, this, {
      xmlMode: true,
      adapter: matcher
    });
  }
  /**
  * Tests whether the node matches a given CSS selector.
  * @param  {string}   selector Simplified CSS selector
  * @return {boolean}
  */
  matches(selector) {
    return is(this, selector, {
      xmlMode: true,
      adapter: matcher
    });
  }
  /**
  * find elements by their tagName
  * @param {string} tagName the tagName of the elements to select
  */
  getElementsByTagName(tagName) {
    const upperCasedTagName = tagName.toUpperCase();
    const re = [];
    const stack = [];
    let currentNodeReference = this;
    let index = 0;
    while (index !== void 0) {
      let child;
      do
        child = currentNodeReference.childNodes[index++];
      while (index < currentNodeReference.childNodes.length && child === void 0);
      if (child === void 0) {
        currentNodeReference = currentNodeReference.parentNode;
        index = stack.pop();
        continue;
      }
      if (child.nodeType === 1) {
        if (tagName === "*" || child.tagName === upperCasedTagName) re.push(child);
        if (child.childNodes.length > 0) {
          stack.push(index);
          currentNodeReference = child;
          index = 0;
        }
      }
    }
    return re;
  }
  /**
  * find element by it's id
  * @param {string} id the id of the element to select
  * @returns {HTMLElement | null} the element with the given id or null if not found
  */
  getElementById(id) {
    const stack = [];
    let currentNodeReference = this;
    let index = 0;
    while (index !== void 0) {
      let child;
      do
        child = currentNodeReference.childNodes[index++];
      while (index < currentNodeReference.childNodes.length && child === void 0);
      if (child === void 0) {
        currentNodeReference = currentNodeReference.parentNode;
        index = stack.pop();
        continue;
      }
      if (child.nodeType === 1) {
        if (child._id === id) return child;
        if (child.childNodes.length > 0) {
          stack.push(index);
          currentNodeReference = child;
          index = 0;
        }
      }
    }
    return null;
  }
  /**
  * traverses the Element and its parents (heading toward the document root) until it finds a node that matches the provided selector string. Will return itself or the matching ancestor. If no such element exists, it returns null.
  * @param selector a DOMString containing a selector list
  * @returns {HTMLElement | null} the element with the given id or null if not found
  */
  closest(selector) {
    const mapChild = /* @__PURE__ */ new Map();
    let el = this;
    let old = null;
    function findOne2(test, elems) {
      let elem = null;
      for (let i = 0, l = elems.length; i < l && !elem; i++) {
        const el2 = elems[i];
        if (test(el2)) elem = el2;
        else {
          const child = mapChild.get(el2);
          if (child) elem = findOne2(test, [child]);
        }
      }
      return elem;
    }
    while (el) {
      mapChild.set(el, old);
      old = el;
      el = el.parentNode;
    }
    el = this;
    while (el) {
      const e = selectOne(selector, el, {
        xmlMode: true,
        adapter: _objectSpread2(_objectSpread2({}, matcher), {}, {
          getChildren(node) {
            const child = mapChild.get(node);
            return child && [child];
          },
          getSiblings(node) {
            return [node];
          },
          findOne: findOne2,
          findAll() {
            return [];
          }
        })
      });
      if (e) return e;
      el = el.parentNode;
    }
    return null;
  }
  /**
  * Append a child node to childNodes
  * @param  {Node} node node to append
  * @return {Node}      node appended
  */
  appendChild(node) {
    this.append(node);
    return node;
  }
  /**
  * Get attributes
  * @access private
  * @return {Object} parsed and unescaped attributes
  */
  get attrs() {
    if (this._attrs) return this._attrs;
    this._attrs = {};
    const attrs = this.rawAttributes;
    for (const key2 in attrs) {
      const val = attrs[key2] || "";
      this._attrs[key2.toLowerCase()] = decode(val);
    }
    return this._attrs;
  }
  get attributes() {
    const ret_attrs = {};
    const attrs = this.rawAttributes;
    for (const key2 in attrs) ret_attrs[key2] = decode(attrs[key2] || "");
    return ret_attrs;
  }
  /**
  * Get escaped (as-is) attributes
  * @return {Object} parsed attributes
  */
  get rawAttributes() {
    if (this._rawAttrs) return this._rawAttrs;
    const attrs = {};
    if (this.rawAttrs) {
      const re = /([_a-zA-Z()[\]#@$.?:][a-zA-Z0-9-._:()[\]#]*)(?:\s*=\s*((?:'[^']*')|(?:"[^"]*")|\S+))?/g;
      let match;
      while (match = re.exec(this.rawAttrs)) {
        const key2 = match[1];
        if (key2 === "__proto__") continue;
        let val = match[2] || null;
        if (val && (val[0] === `'` || val[0] === `"`)) val = val.slice(1, val.length - 1);
        attrs[key2] = attrs[key2] || val;
      }
    }
    this._rawAttrs = attrs;
    return attrs;
  }
  removeAttribute(key2) {
    const attrs = this.rawAttributes;
    delete attrs[key2];
    if (this._attrs) delete this._attrs[key2];
    this.rawAttrs = Object.keys(attrs).map((name) => {
      const val = this.quoteAttribute(attrs[name]);
      if (val === "null" || val === '""') return name;
      return `${name}=${val}`;
    }).join(" ");
    if (key2 === "id") this._id = "";
    return this;
  }
  hasAttribute(key2) {
    return key2.toLowerCase() in this.attrs;
  }
  /**
  * Get an attribute
  * @return {string | undefined} value of the attribute; or undefined if not exist
  */
  getAttribute(key2) {
    return this.attrs[key2.toLowerCase()];
  }
  /**
  * Set an attribute value to the HTMLElement
  * @param {string} key The attribute name
  * @param {string} value The value to set, or null / undefined to remove an attribute
  */
  setAttribute(key2, value) {
    if (arguments.length < 2) throw new Error("Failed to execute 'setAttribute' on 'Element'");
    const k2 = key2.toLowerCase();
    const attrs = this.rawAttributes;
    for (const k in attrs) if (k.toLowerCase() === k2) {
      key2 = k;
      break;
    }
    attrs[key2] = String(value);
    if (this._attrs) this._attrs[k2] = decode(attrs[key2]);
    this.rawAttrs = Object.keys(attrs).map((name) => {
      const val = this.quoteAttribute(attrs[name]);
      if (val === "null" || val === '""') return name;
      return `${name}=${val}`;
    }).join(" ");
    if (key2 === "id") this._id = value;
    return this;
  }
  /**
  * Replace all the attributes of the HTMLElement by the provided attributes
  * @param {Attributes} attributes the new attribute set
  */
  setAttributes(attributes2) {
    if (this._attrs) delete this._attrs;
    if (this._rawAttrs) delete this._rawAttrs;
    this.rawAttrs = Object.keys(attributes2).map((name) => {
      const val = attributes2[name];
      if (val === "null" || val === '""') return name;
      return `${name}=${this.quoteAttribute(String(val))}`;
    }).join(" ");
    if ("id" in attributes2) this._id = attributes2["id"];
    return this;
  }
  insertAdjacentHTML(where, html) {
    if (arguments.length < 2) throw new Error("2 arguments required");
    const p = parse$1(html, this._parseOptions);
    if (where === "afterend") this.after(...p.childNodes);
    else if (where === "afterbegin") this.prepend(...p.childNodes);
    else if (where === "beforeend") this.append(...p.childNodes);
    else if (where === "beforebegin") this.before(...p.childNodes);
    else throw new Error(`The value provided ('${where}') is not one of 'beforebegin', 'afterbegin', 'beforeend', or 'afterend'`);
    return this;
  }
  /** Prepend nodes or strings to this node's children. */
  prepend(...insertable) {
    const nodes = resolveInsertable(insertable);
    resetParent(nodes, this);
    this.childNodes.unshift(...nodes);
  }
  /** Append nodes or strings to this node's children. */
  append(...insertable) {
    const nodes = resolveInsertable(insertable);
    resetParent(nodes, this);
    this.childNodes.push(...nodes);
  }
  /** Insert nodes or strings before this node. */
  before(...insertable) {
    const nodes = resolveInsertable(insertable);
    const siblings = this.parentNode.childNodes;
    resetParent(nodes, this.parentNode);
    siblings.splice(siblings.indexOf(this), 0, ...nodes);
  }
  /** Insert nodes or strings after this node. */
  after(...insertable) {
    const nodes = resolveInsertable(insertable);
    const siblings = this.parentNode.childNodes;
    resetParent(nodes, this.parentNode);
    siblings.splice(siblings.indexOf(this) + 1, 0, ...nodes);
  }
  get nextSibling() {
    if (this.parentNode) {
      const children = this.parentNode.childNodes;
      let i = 0;
      while (i < children.length) {
        const child = children[i++];
        if (this === child) return children[i] || null;
      }
      return null;
    }
  }
  get nextElementSibling() {
    if (this.parentNode) {
      const children = this.parentNode.childNodes;
      let i = 0;
      let find2 = false;
      while (i < children.length) {
        const child = children[i++];
        if (find2) {
          if (child instanceof HTMLElement2) return child || null;
        } else if (this === child) find2 = true;
      }
      return null;
    }
  }
  get previousSibling() {
    if (this.parentNode) {
      const children = this.parentNode.childNodes;
      let i = children.length;
      while (i > 0) {
        const child = children[--i];
        if (this === child) return children[i - 1] || null;
      }
      return null;
    }
  }
  get previousElementSibling() {
    if (this.parentNode) {
      const children = this.parentNode.childNodes;
      let i = children.length;
      let find2 = false;
      while (i > 0) {
        const child = children[--i];
        if (find2) {
          if (child instanceof HTMLElement2) return child || null;
        } else if (this === child) find2 = true;
      }
      return null;
    }
  }
  /** Get all childNodes of type {@link HTMLElement}. */
  get children() {
    const children = [];
    for (const childNode of this.childNodes) if (childNode instanceof HTMLElement2) children.push(childNode);
    return children;
  }
  /**
  * Get the first child node.
  * @return The first child or undefined if none exists.
  */
  get firstChild() {
    return this.childNodes[0];
  }
  /**
  * Get the first child node of type {@link HTMLElement}.
  * @return The first child element or undefined if none exists.
  */
  get firstElementChild() {
    return this.children[0];
  }
  /**
  * Get the last child node.
  * @return The last child or undefined if none exists.
  */
  get lastChild() {
    return arr_back(this.childNodes);
  }
  /**
  * Get the last child node of type {@link HTMLElement}.
  * @return The last child element or undefined if none exists.
  */
  get lastElementChild() {
    return this.children[this.children.length - 1];
  }
  get childElementCount() {
    return this.children.length;
  }
  get classNames() {
    return this.classList.toString();
  }
  /** Clone this Node */
  clone() {
    return parse$1(this.toString(), this._parseOptions).firstChild;
  }
};
var kMarkupPattern = /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][-.:0-9_a-zA-Z@\xB7\xC0-\xD6\xD8-\xF6\u00F8-\u03A1\u03A3-\u03D9\u03DB-\u03EF\u03F7-\u03FF\u0400-\u04FF\u0500-\u052F\u1D00-\u1D2B\u1D6B-\u1D77\u1D79-\u1D9A\u1E00-\u1E9B\u1F00-\u1F15\u1F18-\u1F1D\u1F20-\u1F45\u1F48-\u1F4D\u1F50-\u1F57\u1F59\u1F5B\u1F5D\u1F5F-\u1F7D\u1F80-\u1FB4\u1FB6-\u1FBC\u1FBE\u1FC2-\u1FC4\u1FC6-\u1FCC\u1FD0-\u1FD3\u1FD6-\u1FDB\u1FE0-\u1FEC\u1FF2-\u1FF4\u1FF6-\u1FFC\u2126\u212A-\u212B\u2132\u214E\u2160-\u2188\u2C60-\u2C7F\uA722-\uA787\uA78B-\uA78E\uA790-\uA7AD\uA7B0-\uA7B7\uA7F7-\uA7FF\uAB30-\uAB5A\uAB5C-\uAB5F\uAB64-\uAB65\uFB00-\uFB06\uFB13-\uFB17\uFF21-\uFF3A\uFF41-\uFF5A\x37F-\u1FFF\u200C-\u200D\u203F-\u2040\u2070-\u218F\u2C00-\u2FEF\u3001-\uD7FF\uF900-\uFDCF\uFDF0-\uFFFD]*)((?:\s+[^>]*?(?:(?:'[^']*')|(?:"[^"]*"))?)*)\s*(\/?)>/gu;
var kMarkupPatternWithCDATA = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<(\/?)([a-zA-Z][-.:0-9_a-zA-Z@\xB7\xC0-\xD6\xD8-\xF6\u00F8-\u03A1\u03A3-\u03D9\u03DB-\u03EF\u03F7-\u03FF\u0400-\u04FF\u0500-\u052F\u1D00-\u1D2B\u1D6B-\u1D77\u1D79-\u1D9A\u1E00-\u1E9B\u1F00-\u1F15\u1F18-\u1F1D\u1F20-\u1F45\u1F48-\u1F4D\u1F50-\u1F57\u1F59\u1F5B\u1F5D\u1F5F-\u1F7D\u1F80-\u1FB4\u1FB6-\u1FBC\u1FBE\u1FC2-\u1FC4\u1FC6-\u1FCC\u1FD0-\u1FD3\u1FD6-\u1FDB\u1FE0-\u1FEC\u1FF2-\u1FF4\u1FF6-\u1FFC\u2126\u212A-\u212B\u2132\u214E\u2160-\u2188\u2C60-\u2C7F\uA722-\uA787\uA78B-\uA78E\uA790-\uA7AD\uA7B0-\uA7B7\uA7F7-\uA7FF\uAB30-\uAB5A\uAB5C-\uAB5F\uAB64-\uAB65\uFB00-\uFB06\uFB13-\uFB17\uFF21-\uFF3A\uFF41-\uFF5A\x37F-\u1FFF\u200C-\u200D\u203F-\u2040\u2070-\u218F\u2C00-\u2FEF\u3001-\uD7FF\uF900-\uFDCF\uFDF0-\uFFFD]*)((?:\s+[^>]*?(?:(?:'[^']*')|(?:"[^"]*"))?)*)\s*(\/?)>/gu;
var kAttributePattern = /(?:^|\s)(id|class)\s*=\s*((?:'[^']*')|(?:"[^"]*")|\S+)/gi;
var kElementsClosedByOpening = {
  li: {
    li: true,
    LI: true
  },
  LI: {
    li: true,
    LI: true
  },
  p: {
    p: true,
    div: true,
    P: true,
    DIV: true
  },
  P: {
    p: true,
    div: true,
    P: true,
    DIV: true
  },
  b: {
    div: true,
    DIV: true
  },
  B: {
    div: true,
    DIV: true
  },
  td: {
    td: true,
    th: true,
    TD: true,
    TH: true
  },
  TD: {
    td: true,
    th: true,
    TD: true,
    TH: true
  },
  th: {
    td: true,
    th: true,
    TD: true,
    TH: true
  },
  TH: {
    td: true,
    th: true,
    TD: true,
    TH: true
  },
  h1: {
    h1: true,
    H1: true
  },
  H1: {
    h1: true,
    H1: true
  },
  h2: {
    h2: true,
    H2: true
  },
  H2: {
    h2: true,
    H2: true
  },
  h3: {
    h3: true,
    H3: true
  },
  H3: {
    h3: true,
    H3: true
  },
  h4: {
    h4: true,
    H4: true
  },
  H4: {
    h4: true,
    H4: true
  },
  h5: {
    h5: true,
    H5: true
  },
  H5: {
    h5: true,
    H5: true
  },
  h6: {
    h6: true,
    H6: true
  },
  H6: {
    h6: true,
    H6: true
  },
  dt: {
    dt: true,
    dd: true,
    DT: true,
    DD: true
  },
  DT: {
    dt: true,
    dd: true,
    DT: true,
    DD: true
  },
  dd: {
    dt: true,
    dd: true,
    DT: true,
    DD: true
  },
  DD: {
    dt: true,
    dd: true,
    DT: true,
    DD: true
  }
};
var kElementsClosedByClosing = {
  li: {
    ul: true,
    ol: true,
    UL: true,
    OL: true
  },
  LI: {
    ul: true,
    ol: true,
    UL: true,
    OL: true
  },
  a: {
    div: true,
    DIV: true
  },
  A: {
    div: true,
    DIV: true
  },
  b: {
    div: true,
    DIV: true
  },
  B: {
    div: true,
    DIV: true
  },
  i: {
    div: true,
    DIV: true
  },
  I: {
    div: true,
    DIV: true
  },
  p: {
    div: true,
    DIV: true
  },
  P: {
    div: true,
    DIV: true
  },
  td: {
    tr: true,
    table: true,
    TR: true,
    TABLE: true
  },
  TD: {
    tr: true,
    table: true,
    TR: true,
    TABLE: true
  },
  th: {
    tr: true,
    table: true,
    TR: true,
    TABLE: true
  },
  TH: {
    tr: true,
    table: true,
    TR: true,
    TABLE: true
  },
  dt: {
    dl: true,
    body: true,
    html: true,
    DL: true,
    BODY: true,
    HTML: true
  },
  DT: {
    dl: true,
    body: true,
    html: true,
    DL: true,
    BODY: true,
    HTML: true
  },
  dd: {
    dl: true,
    body: true,
    html: true,
    DL: true,
    BODY: true,
    HTML: true
  },
  DD: {
    dl: true,
    body: true,
    html: true,
    DL: true,
    BODY: true,
    HTML: true
  }
};
var kElementsClosedByClosingExcept = { p: {
  a: true,
  audio: true,
  del: true,
  ins: true,
  map: true,
  noscript: true,
  video: true
} };
var frameflag = "documentfragmentcontainer";
function base_parse(data, options = {}) {
  var _options$voidTag, _options$voidTag2;
  const voidTag = new VoidTag(options === null || options === void 0 || (_options$voidTag = options.voidTag) === null || _options$voidTag === void 0 ? void 0 : _options$voidTag.closingSlash, options === null || options === void 0 || (_options$voidTag2 = options.voidTag) === null || _options$voidTag2 === void 0 ? void 0 : _options$voidTag2.tags);
  const hasCDATA = data.includes("<![CDATA[");
  const markupPattern = hasCDATA ? kMarkupPatternWithCDATA : kMarkupPattern;
  const elements = options.blockTextElements || {
    script: true,
    noscript: true,
    style: true,
    pre: true
  };
  const element_names = Object.keys(elements);
  const kBlockTextElements = element_names.map((it) => new RegExp(`^${it}$`, "i"));
  const kIgnoreElements = element_names.filter((it) => Boolean(elements[it])).map((it) => new RegExp(`^${it}$`, "i"));
  function element_should_be_ignore(tag) {
    return kIgnoreElements.some((it) => it.test(tag));
  }
  function is_block_text_element(tag) {
    return kBlockTextElements.some((it) => it.test(tag));
  }
  const createRange = (startPos, endPos) => [startPos - frameFlagOffset, endPos - frameFlagOffset];
  const root = new HTMLElement(null, {}, "", null, [0, data.length], voidTag, options);
  let currentParent = root;
  const stack = [root];
  let lastTextPos = -1;
  let noNestedTagIndex = void 0;
  let match;
  data = `<${frameflag}>${data}</${frameflag}>`;
  const { lowerCaseTagName, fixNestedATags } = options;
  const dataEndPos = data.length - 28;
  const frameFlagOffset = 27;
  markupPattern.lastIndex = 0;
  while (match = markupPattern.exec(data)) {
    let { 0: matchText, 1: leadingSlash, 2: tagName, 3: attributes2, 4: closingSlash } = match;
    const matchLength = matchText.length;
    const tagStartPos = markupPattern.lastIndex - matchLength;
    const tagEndPos = markupPattern.lastIndex;
    if (lastTextPos > -1) {
      if (lastTextPos + matchLength < tagEndPos) {
        const text = data.substring(lastTextPos, tagStartPos);
        currentParent.appendChild(new TextNode(text, null, createRange(lastTextPos, tagStartPos)));
      }
    }
    lastTextPos = markupPattern.lastIndex;
    if (hasCDATA && matchText.startsWith("<![CDATA[")) {
      currentParent.appendChild(new TextNode(matchText, null, createRange(tagStartPos, tagEndPos)));
      continue;
    }
    if (tagName === frameflag) continue;
    if (matchText[1] === "!") {
      if (options.comment) {
        const text = data.substring(tagStartPos + 4, tagEndPos - 3);
        currentParent.appendChild(new CommentNode(text, null, createRange(tagStartPos, tagEndPos)));
      }
      continue;
    }
    if (lowerCaseTagName) tagName = tagName.toLowerCase();
    if (!leadingSlash) {
      const attrs = {};
      for (let attMatch; attMatch = kAttributePattern.exec(attributes2); ) {
        const { 1: key2, 2: val } = attMatch;
        const isQuoted = val[0] === `'` || val[0] === `"`;
        attrs[key2.toLowerCase()] = isQuoted ? val.slice(1, val.length - 1) : val;
      }
      const parentTagName = currentParent.rawTagName;
      if (!closingSlash && !options.preserveTagNesting && kElementsClosedByOpening[parentTagName]) {
        if (kElementsClosedByOpening[parentTagName][tagName]) {
          stack.pop();
          currentParent = arr_back(stack);
        }
      }
      if (fixNestedATags && (tagName === "a" || tagName === "A")) {
        if (noNestedTagIndex !== void 0) {
          stack.splice(noNestedTagIndex);
          currentParent = arr_back(stack);
        }
        noNestedTagIndex = stack.length;
      }
      const tagEndPos2 = markupPattern.lastIndex;
      const tagStartPos2 = tagEndPos2 - matchLength;
      currentParent = currentParent.appendChild(new HTMLElement(tagName, attrs, attributes2.slice(1), null, createRange(tagStartPos2, tagEndPos2), voidTag, options));
      stack.push(currentParent);
      if (is_block_text_element(tagName)) {
        const closeMarkup = `</${tagName}>`;
        const closeIndex = lowerCaseTagName ? data.toLocaleLowerCase().indexOf(closeMarkup, markupPattern.lastIndex) : data.indexOf(closeMarkup, markupPattern.lastIndex);
        const textEndPos = closeIndex === -1 ? dataEndPos : closeIndex;
        if (element_should_be_ignore(tagName)) {
          const text = data.substring(tagEndPos2, textEndPos);
          if (text.length > 0 && /\S/.test(text)) currentParent.appendChild(new TextNode(text, null, createRange(tagEndPos2, textEndPos)));
        }
        if (closeIndex === -1) lastTextPos = markupPattern.lastIndex = data.length + 1;
        else {
          lastTextPos = markupPattern.lastIndex = closeIndex + closeMarkup.length;
          leadingSlash = "/";
        }
      }
    }
    if (leadingSlash || closingSlash || voidTag.isVoidElement(tagName)) while (true) {
      if (noNestedTagIndex != null && (tagName === "a" || tagName === "A")) noNestedTagIndex = void 0;
      if (currentParent.rawTagName === tagName) {
        currentParent.range[1] = createRange(-1, Math.max(lastTextPos, tagEndPos))[1];
        stack.pop();
        currentParent = arr_back(stack);
        break;
      } else {
        const parentTagName = currentParent.tagName;
        if (kElementsClosedByClosing[parentTagName]) {
          if (kElementsClosedByClosing[parentTagName][tagName]) {
            stack.pop();
            currentParent = arr_back(stack);
            continue;
          }
        }
        const openTag = currentParent.rawTagName ? currentParent.rawTagName.toLowerCase() : "";
        if (kElementsClosedByClosingExcept[openTag]) {
          const closingTag = tagName.toLowerCase();
          if (stack.length > 1) {
            const possibleContainer = stack[stack.length - 2];
            if (possibleContainer && possibleContainer.rawTagName && possibleContainer.rawTagName.toLowerCase() === closingTag && !kElementsClosedByClosingExcept[openTag][closingTag]) {
              currentParent.range[1] = createRange(-1, Math.max(lastTextPos, tagEndPos))[1];
              stack.pop();
              currentParent = arr_back(stack);
              continue;
            }
          }
        }
        if (options.closeAllByClosing === true) {
          let i;
          for (i = stack.length - 2; i >= 0; i--) if (stack[i].rawTagName === tagName) break;
          if (i >= 0) {
            while (stack.length > i) {
              currentParent.range[1] = createRange(-1, Math.max(lastTextPos, tagEndPos))[1];
              stack.pop();
              currentParent = arr_back(stack);
            }
            continue;
          }
        }
        break;
      }
    }
  }
  return stack;
}
function parse$1(data, options = {}) {
  const stack = base_parse(data, options);
  const [root] = stack;
  while (stack.length > 1) {
    const last = stack.pop();
    const oneBefore = arr_back(stack);
    if (last.parentNode && last.parentNode.parentNode) {
      if (last.parentNode === oneBefore && last.tagName === oneBefore.tagName) {
        if (options.parseNoneClosedTags !== true) {
          oneBefore.removeChild(last);
          last.childNodes.forEach((child) => {
            oneBefore.parentNode.appendChild(child);
          });
          stack.pop();
        }
      } else if (options.parseNoneClosedTags !== true) {
        oneBefore.removeChild(last);
        last.childNodes.forEach((child) => {
          oneBefore.appendChild(child);
        });
      }
    }
  }
  return root;
}
function resolveInsertable(insertable) {
  return insertable.map((val) => {
    if (typeof val === "string") return new TextNode(val);
    val.remove();
    return val;
  });
}
function resetParent(nodes, parent) {
  return nodes.map((node) => {
    node.parentNode = parent;
    return node;
  });
}
function valid(data, options = {}) {
  const stack = base_parse(data, options);
  return Boolean(stack.length === 1);
}
function parse(data, options = {}) {
  return parse$1(data, options);
}
parse.parse = parse$1;
parse.HTMLElement = HTMLElement;
parse.CommentNode = CommentNode;
parse.valid = valid;
parse.Node = Node;
parse.TextNode = TextNode;
parse.NodeType = NodeType;

// src/sources/html.ts
function pageFacts(html, baseUrl) {
  const root = parse(html, { comment: false, blockTextElements: { script: true, style: false, noscript: false } });
  const meta = (sel) => root.querySelector(sel)?.getAttribute("content")?.trim() ?? "";
  const text = (el) => collapseRepeats(el.text.replace(/\s+/g, " ").trim());
  const links = [];
  for (const a of root.querySelectorAll("a[href]")) {
    const href = a.getAttribute("href");
    if (!href || href.startsWith("#") || href.startsWith("javascript:")) continue;
    try {
      links.push(new URL(href, baseUrl).toString());
    } catch {
    }
  }
  const ctas = /* @__PURE__ */ new Set();
  for (const el of root.querySelectorAll("a, button")) {
    const t = text(el);
    if (t.length < 3 || t.length > 40) continue;
    const cls = `${el.getAttribute("class") ?? ""} ${el.getAttribute("role") ?? ""}`;
    if (CTA_TEXT.test(t) || /\b(btn|button|cta)\b/i.test(cls)) ctas.add(t);
    if (ctas.size >= 15) break;
  }
  const jsonLdTypes = /* @__PURE__ */ new Set();
  const sameAs = /* @__PURE__ */ new Set();
  const logos = [];
  const jsonLdFounders = [];
  const abs = (u) => {
    try {
      return typeof u === "string" && u.trim() ? new URL(u.trim(), baseUrl).toString() : null;
    } catch {
      return null;
    }
  };
  const person = (p, role) => {
    const name = typeof p === "string" ? p : p?.name;
    if (typeof name === "string" && looksLikeName(name.trim())) jsonLdFounders.push({ name: name.trim(), role: role ?? p?.jobTitle, url: typeof p?.url === "string" ? p.url : void 0 });
  };
  let rating;
  for (const s of root.querySelectorAll('script[type="application/ld+json"]')) {
    try {
      walkJsonLd(JSON.parse(s.rawText), (node) => {
        const t = node["@type"];
        for (const x2 of Array.isArray(t) ? t : [t]) if (typeof x2 === "string") jsonLdTypes.add(x2);
        const sa = node.sameAs;
        for (const x2 of Array.isArray(sa) ? sa : [sa]) if (typeof x2 === "string") sameAs.add(x2);
        if (/Organization|Corporation|Brand|SoftwareApplication|WebSite/.test(String(node["@type"]))) {
          const l = abs(typeof node.logo === "object" ? node.logo?.url ?? node.logo?.contentUrl : node.logo);
          if (l) logos.push({ url: l, source: "jsonld" });
        }
        for (const f of [node.founder ?? []].flat()) person(f, "Founder");
        if (node["@type"] === "Person" && /founder|ceo/i.test(String(node.jobTitle ?? ""))) person(node);
        const ar = node.aggregateRating;
        if (ar && !rating) {
          const value = Number(ar.ratingValue);
          const count = Number(ar.ratingCount ?? ar.reviewCount);
          if (Number.isFinite(value) && Number.isFinite(count)) rating = { value, count };
        }
      });
    } catch {
    }
  }
  for (const l of root.querySelectorAll("link[rel][href]")) {
    const rel = (l.getAttribute("rel") ?? "").toLowerCase();
    if (!/\bicon\b|apple-touch-icon/.test(rel) || /mask-icon/.test(rel)) continue;
    const url = abs(l.getAttribute("href"));
    if (!url) continue;
    const size = Number((l.getAttribute("sizes") ?? "").split(/x/i)[0]) || (/\.svg(\?|$)/i.test(url) ? 512 : rel.includes("apple") ? 180 : 32);
    logos.push({ url, source: rel.includes("apple-touch-icon") ? "apple-touch-icon" : "icon", size });
  }
  const og = abs(meta('meta[property="og:image"]'));
  if (og) logos.push({ url: og, source: "og-image" });
  const scripts = root.querySelectorAll("script[src]").map((s) => s.getAttribute("src") ?? "").filter(Boolean);
  const bodyText = root.querySelector("body")?.text ?? "";
  return {
    title: text(root.querySelector("title") ?? parse("<i></i>")),
    description: meta('meta[name="description"]') || meta('meta[property="og:description"]'),
    siteName: meta('meta[property="og:site_name"]') || void 0,
    h1: root.querySelectorAll("h1").map(text).filter(Boolean).slice(0, 3),
    h2: root.querySelectorAll("h2").map(text).filter(Boolean).slice(0, 10),
    ctas: [...ctas],
    links: [...new Set(links)],
    scripts,
    jsonLdTypes: [...jsonLdTypes],
    sameAs: [...sameAs],
    rating,
    lang: root.querySelector("html")?.getAttribute("lang") ?? void 0,
    wordCount: bodyText.split(/\s+/).filter(Boolean).length,
    logos,
    jsonLdFounders
  };
}
function collapseRepeats(t) {
  for (let k = 4; k >= 2; k--) {
    if (t.length % k) continue;
    const p = t.slice(0, t.length / k);
    if (p.length >= 8 && p.repeat(k) === t) return p;
  }
  return t;
}
var CTA_TEXT = /^(get started|start|try|sign up|signup|join|book|request|schedule|talk to|contact sales|download|get the app|get .{0,20}free|start .{0,20}free|try .{0,20}free|claim|buy|subscribe|install|add to|create .{0,15}account|see (a )?demo|watch (the )?demo|apply)/i;
function walkJsonLd(node, visit, depth = 0) {
  if (!node || typeof node !== "object" || depth > 6) return;
  if (Array.isArray(node)) {
    for (const x2 of node) walkJsonLd(x2, visit, depth + 1);
    return;
  }
  visit(node);
  for (const v of Object.values(node)) if (v && typeof v === "object") walkJsonLd(v, visit, depth + 1);
}
var SOCIAL_RULES = [
  ["tiktok", /tiktok\.com\/@([A-Za-z0-9._]{2,30})/i],
  ["instagram", /instagram\.com\/(?!p\/|reel\/|explore\/|accounts\/)([A-Za-z0-9._]{2,30})/i],
  ["youtube", /youtube\.com\/(@[A-Za-z0-9._-]{2,40}|channel\/[A-Za-z0-9_-]{10,}|c\/[A-Za-z0-9._-]{2,40}|user\/[A-Za-z0-9._-]{2,40})/i],
  ["x", /(?:twitter|x)\.com\/(?!intent\/|share|home|search|i\/)([A-Za-z0-9_]{2,15})(?:[/?#]|$)/i],
  ["linkedin", /linkedin\.com\/company\/([A-Za-z0-9._%-]{2,80})/i],
  ["facebook", /facebook\.com\/(?!sharer|share|dialog|plugins|tr\b)([A-Za-z0-9.]{2,60})/i],
  ["threads", /threads\.(?:net|com)\/@([A-Za-z0-9._]{2,30})/i],
  ["reddit", /reddit\.com\/r\/([A-Za-z0-9_]{2,30})/i],
  ["discord", /(discord\.gg\/[A-Za-z0-9]+|discord\.com\/invite\/[A-Za-z0-9]+)/i],
  ["github", /github\.com\/([A-Za-z0-9-]{2,40})(?:[/?#]|$)/i],
  ["producthunt", /producthunt\.com\/(?:products|posts)\/([A-Za-z0-9-]{2,80})/i]
];
function extractSocials(links) {
  const out = {};
  for (const link of links) {
    for (const [platform, re] of SOCIAL_RULES) {
      if (out[platform]) continue;
      const m = link.match(re);
      if (m?.[1]) out[platform] = decodeURIComponent(m[1]).replace(/\/$/, "");
    }
  }
  return out;
}
function extractPeople(links) {
  const out = /* @__PURE__ */ new Set();
  for (const l of links) {
    const m = l.match(/linkedin\.com\/in\/([A-Za-z0-9_%-]{2,100})/i);
    if (m?.[1]) out.add(`https://www.linkedin.com/in/${m[1].replace(/\/$/, "")}`);
  }
  return [...out].slice(0, 10);
}
function linksInScripts(html) {
  const out = /* @__PURE__ */ new Set();
  for (const m of html.matchAll(/<script\b(?![^>]*\bsrc\s*=)[^>]*>([\s\S]*?)<\/script>/gi)) {
    for (const u of (m[1] ?? "").replace(/\\\//g, "/").matchAll(/https?:\/\/[^\s"'`<>\\)\]{}$]+/g)) out.add(u[0].replace(/[.,;]+$/, ""));
  }
  return [...out];
}
function extractAppIds(links) {
  const apple = /* @__PURE__ */ new Set();
  const play = /* @__PURE__ */ new Set();
  for (const l of links) {
    const a = l.match(/apps\.apple\.com\/.*\/id(\d{6,})/i);
    if (a?.[1]) apple.add(a[1]);
    const p = l.match(/play\.google\.com\/store\/apps\/details\?id=([A-Za-z0-9._]+)/i);
    if (p?.[1]) play.add(p[1]);
  }
  return { apple: [...apple], play: [...play] };
}
function extractUtms(links) {
  const out = [];
  for (const l of links) {
    try {
      const u = new URL(l);
      if (![...u.searchParams.keys()].some((k) => k.startsWith("utm_") || k === "ref" || k === "via")) continue;
      out.push({
        url: `${u.origin}${u.pathname}`,
        source: u.searchParams.get("utm_source") ?? u.searchParams.get("ref") ?? u.searchParams.get("via") ?? void 0,
        medium: u.searchParams.get("utm_medium") ?? void 0,
        campaign: u.searchParams.get("utm_campaign") ?? void 0
      });
    } catch {
    }
  }
  return out.slice(0, 20);
}
var KEY_PAGES = [
  ["pricing", /\/(pricing|plans|price|upgrade)(\/|$)/i],
  ["about", /\/(about|about-us|company|team|our-story|founders?)(\/|$)/i],
  ["affiliate", /\/(affiliates?|partners?|referral|refer|ambassadors?|creators?-program|partner-program)(\/|$)/i],
  ["customers", /\/(customers|case-studies|stories|testimonials|wall-of-love|love)(\/|$)/i],
  ["blog", /\/(blog|articles|resources|insights|news)(\/|$)/i],
  ["careers", /\/(careers|jobs|hiring)(\/|$)/i],
  ["changelog", /\/(changelog|releases|whats-new|updates)(\/|$)/i],
  ["compare", /\/(vs|compare|alternatives?|comparison)(\/|-|$)/i],
  ["integrations", /\/(integrations|apps|marketplace)(\/|$)/i],
  ["templates", /\/(templates|gallery|examples|showcase)(\/|$)/i],
  ["demo", /\/(demo|book-a-demo|contact-sales|talk-to-sales|get-a-demo)(\/|$)/i]
];
function pickKeyPages(home, links) {
  const base = new URL(home);
  const host = base.hostname.replace(/^www\./, "");
  const out = {};
  for (const raw of links) {
    let u;
    try {
      u = new URL(raw, base);
    } catch {
      continue;
    }
    if (u.hostname.replace(/^www\./, "") !== host && !u.hostname.endsWith(`.${host}`)) continue;
    for (const [kind, re] of KEY_PAGES) {
      if (out[kind] || !re.test(`${u.pathname}/`)) continue;
      out[kind] = `${u.origin}${u.pathname}`;
    }
  }
  return out;
}
function pricingSignals(text) {
  const t = text.replace(/\s+/g, " ");
  const prices = [...new Set([...t.matchAll(/(?:[$€£]\s?\d{1,4}(?:[.,]\d{2})?)(?:\s?\/\s?(?:mo|month|yr|year|user|seat|week))?/gi)].map((m) => m[0].trim()))].slice(0, 12);
  const trial = t.match(/(\d{1,2})[- ]day (?:free )?trial/i);
  return {
    prices,
    freePlan: /\bfree (?:plan|forever|tier)\b|\$0\b/i.test(t),
    freeTrial: /free trial|try (?:it )?free|start free/i.test(t),
    trialDays: trial?.[1] ? Number(trial[1]) : void 0,
    moneyBack: /money[- ]back|refund guarantee/i.test(t),
    contactSales: /contact sales|talk to sales|book a demo|get a demo|request a demo|enterprise/i.test(t),
    perSeat: /per (?:user|seat|member)|\/\s?(?:user|seat)/i.test(t),
    annualDiscount: /billed annually|save \d{1,2}%|annual(?:ly)? .{0,20}(?:save|off|discount)/i.test(t),
    lifetimeDeal: /lifetime (?:deal|access|plan)|one[- ]time payment|pay once/i.test(t),
    usageBased: /pay as you go|usage[- ]based|per (?:credit|request|minute|token|call)|credits/i.test(t)
  };
}
function visibleText(html) {
  const root = parse(html, { comment: false, blockTextElements: { script: false, style: false, noscript: false } });
  return (root.querySelector("body") ?? root).text.replace(/\s+/g, " ").trim();
}
var NOT_NAME = new Set(
  "the our meet about team founder founders cofounder co-founder ceo cto coo cmo chief officer head of and inc llc ltd gmbh app apps ai labs studio studios company product products technologies technology software group partners capital ventures we us you my your his her their read more learn join contact today new free pro january february march april may june july august september october november december".split(" ")
);
function looksLikeName(s, brand = "") {
  const t = s.trim();
  if (t.length < 5 || t.length > 40 || /\d|@|\//.test(t)) return false;
  const words = t.split(/\s+/);
  if (words.length < 2 || words.length > 4) return false;
  if (!words.every((w) => /^[A-ZÀ-Ý][a-zà-ÿ'’.-]+$|^[A-Z]\.$|^(?:van|de|von|der|da|di|le|la|bin|al)$/.test(w))) return false;
  if (words.some((w) => /['’]s$/i.test(w) || w.replace(/[^A-Za-zÀ-ÿ]/g, "").length < 2 && !/^[A-Z]\.$/.test(w))) return false;
  if (words.some((w) => NOT_NAME.has(w.toLowerCase().replace(/[.’']/g, "")))) return false;
  const b = brand.toLowerCase().replace(/[^a-z0-9]/g, "");
  return !b || !t.toLowerCase().replace(/[^a-z0-9]/g, "").includes(b);
}
var NAME = "[A-Z\xC0-\xDD][a-z\xE0-\xFF'\u2019-]+(?: (?:[A-Z]\\.|[A-Z\xC0-\xDD][a-z\xE0-\xFF'\u2019-]+)){1,2}";
var ROLE = "(?:[Cc]o-?[Ff]ounder|[Ff]ounder|CEO|CTO|Chief Executive Officer)(?:\\s*(?:&|and|,|/)\\s*(?:CEO|CTO|COO|CPO|President|Chief [A-Z][a-z]+ Officer))?";
function extractFounderNames(text, brand = "") {
  const out = /* @__PURE__ */ new Map();
  const add = (name, role) => {
    const n = name.trim().replace(/[’']s$/, "");
    if (looksLikeName(n, brand) && !out.has(n.toLowerCase())) out.set(n.toLowerCase(), { name: n, role: role?.trim() });
  };
  const t = text.replace(/\s+/g, " ");
  for (const m of t.matchAll(new RegExp(`(?:[Ff]ounded|[Ss]tarted|[Cc]reated|[Bb]uilt) (?:in \\d{4} )?by ((?:${NAME})(?:(?:, | and | & |, and )(?:${NAME}))*)`, "g")))
    for (const n of m[1].split(/, and |, | and | & /)) add(n, "Founder");
  for (const m of t.matchAll(new RegExp(`(${NAME}),? (?:[-\u2013\u2014|\xB7(] ?)?(?:the |our |is the |is our )?(${ROLE})`, "g"))) add(m[1], m[2]);
  for (const m of t.matchAll(new RegExp(`(${ROLE})(?: of [A-Z][\\w.]*(?: [A-Z][\\w.]*)?)?(?:,|:| -| \u2013| \u2014)? (${NAME})`, "g"))) add(m[2], m[1]);
  return [...out.values()].slice(0, 8);
}

// src/sources/free.ts
async function collectWayback(ctx) {
  const { target, store } = ctx;
  if (!target.domain) throw new Error("no domain");
  const cdx = `https://web.archive.org/cdx/search/cdx?url=${encodeURIComponent(target.domain)}&output=json&fl=timestamp,statuscode&filter=statuscode:200&collapse=timestamp:6&limit=400`;
  const { json } = await fetchJson(cdx, { timeoutMs: 25e3 });
  const rows = (json ?? []).slice(1).map((r) => r[0]).filter(Boolean);
  if (!rows.length) {
    store.unknown({ channel: "positioning_history", reason: "No Wayback Machine snapshots", manualCheck: `https://web.archive.org/web/*/${target.domain}` });
    return;
  }
  const pick = /* @__PURE__ */ new Set([rows[0], rows[rows.length - 1]]);
  for (const monthsBack of [24, 12, 6]) {
    const d2 = /* @__PURE__ */ new Date();
    d2.setMonth(d2.getMonth() - monthsBack);
    const ym = `${d2.getFullYear()}${String(d2.getMonth() + 1).padStart(2, "0")}`;
    const hit = rows.find((ts) => ts.slice(0, 6) >= ym);
    if (hit) pick.add(hit);
  }
  const snaps = await Promise.allSettled(
    [...pick].sort().map(async (ts) => {
      const r = await fetchText(`https://web.archive.org/web/${ts}id_/https://${target.domain}/`, { timeoutMs: 2e4 });
      const f = pageFacts(r.body, `https://${target.domain}/`);
      return { date: `${ts.slice(0, 4)}-${ts.slice(4, 6)}-${ts.slice(6, 8)}`, title: clip(f.title, 140), h1: clip(f.h1[0], 160), description: clip(f.description, 220), ctas: f.ctas.slice(0, 4) };
    })
  );
  const history = snaps.flatMap((s) => s.status === "fulfilled" ? [s.value] : []);
  store.add({
    source: "wayback",
    kind: "observation",
    title: `Homepage history: first archived ${history[0]?.date ?? rows[0].slice(0, 4)}, ${rows.length} monthly snapshots`,
    url: `https://web.archive.org/web/*/${target.domain}`,
    data: { firstSeen: rows[0], monthlySnapshots: rows.length, history }
  });
}
async function collectAppStore(ctx) {
  const { target, store, found } = ctx;
  let ids2 = [...new Set([target.appleId, ...found.appStoreIds].filter(Boolean))];
  if (!ids2.length && found.brandName && target.domain) {
    const { json: json2 } = await fetchJson(`https://itunes.apple.com/search?entity=software&limit=10&term=${encodeURIComponent(found.brandName)}`);
    ids2 = (json2?.results ?? []).filter((r) => r.sellerUrl && sameSite(r.sellerUrl, target.domain)).map((r) => String(r.trackId));
  }
  if (!ids2.length) {
    await collectPlay(ctx);
    return;
  }
  const { json } = await fetchJson(`https://itunes.apple.com/lookup?id=${ids2.slice(0, 3).join(",")}`);
  for (const a of json?.results ?? []) {
    if (!target.url && a.sellerUrl) {
      try {
        const u = new URL(a.sellerUrl);
        target.url = u.origin;
        target.domain = u.hostname.replace(/^www\./, "");
      } catch {
      }
    }
    if (!target.brand) target.brand = a.trackName;
    if (a.artworkUrl512) found.logos.push({ url: a.artworkUrl512, source: "appstore", size: 512 });
    if (a.sellerName && /^[A-Z][a-z]+ [A-Z][a-z]+$/.test(a.sellerName)) found.founderHints.push({ name: a.sellerName, role: "App Store seller", source: "appstore_seller", url: a.trackViewUrl });
    store.add({
      source: "appstore",
      kind: "observation",
      title: `App Store: ${a.trackName} \u2014 ${Number(a.userRatingCount ?? 0).toLocaleString("en-US")} ratings, ${a.averageUserRating?.toFixed?.(2) ?? "?"}\u2605`,
      url: a.trackViewUrl,
      data: {
        appId: String(a.trackId),
        name: a.trackName,
        seller: a.sellerName,
        sellerUrl: a.sellerUrl,
        genres: a.genres,
        price: a.formattedPrice,
        ratingCount: a.userRatingCount,
        rating: a.averageUserRating,
        firstReleased: a.releaseDate,
        lastUpdated: a.currentVersionReleaseDate,
        version: a.version,
        releaseNotes: clip(a.releaseNotes, 500),
        description: clip(a.description, 1500),
        screenshots: (a.screenshotUrls ?? []).length,
        contentRating: a.contentAdvisoryRating
      }
    });
  }
  await collectPlay(ctx);
}
async function collectPlay(ctx) {
  const id = ctx.target.playId ?? ctx.found.playIds[0];
  if (!id) return;
  const r = await fetchText(`https://play.google.com/store/apps/details?id=${encodeURIComponent(id)}&hl=en_US`, { timeoutMs: 15e3 }).catch(() => null);
  if (!r || r.status !== 200) return;
  const installs = r.body.match(/>([\d.,]+[KMB]?\+)<\/div><div[^>]*>Downloads/i)?.[1] ?? r.body.match(/"([\d,]+\+)"/)?.[1];
  const f = pageFacts(r.body, r.finalUrl);
  ctx.store.add({ source: "appstore", kind: "observation", title: `Google Play: ${clip(f.title.replace(/ - Apps on Google Play$/, ""), 60)}${installs ? ` \u2014 ${installs} downloads` : ""}`, url: r.finalUrl, data: { installs, description: clip(f.description, 600) } });
}
async function collectHackerNews(ctx) {
  const { target, store } = ctx;
  if (!target.domain) return;
  const { json } = await fetchJson(`https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(target.domain)}&restrictSearchableAttributes=url&hitsPerPage=30`);
  const hits = json?.hits ?? [];
  if (!hits.length) {
    store.add({ source: "hackernews", kind: "observation", title: "No Hacker News submissions of the domain", url: `https://hn.algolia.com/?query=${target.domain}`, data: [] });
    return;
  }
  const top = hits.map((h) => ({ title: h.title, points: h.points ?? 0, comments: h.num_comments ?? 0, date: h.created_at?.slice(0, 10), showHN: /^show hn/i.test(h.title ?? ""), url: `https://news.ycombinator.com/item?id=${h.objectID}` })).sort((a, b) => b.points - a.points);
  store.add({
    source: "hackernews",
    kind: "observation",
    title: `Hacker News: ${json.nbHits} submissions, best ${top[0].points} points${top.some((t) => t.showHN) ? ", has Show HN launch" : ""}`,
    url: `https://hn.algolia.com/?query=${target.domain}`,
    data: top.slice(0, 8)
  });
}

// src/sources/identity.ts
var WD = "https://www.wikidata.org/w/api.php";
var WD_HEADERS = { "user-agent": "reverse-engineer-marketing/0.1 (https://github.com/dansugc/reverse-engineer-marketing)" };
var vals = (c, p) => (c?.[p] ?? []).map((x2) => x2.mainsnak.datavalue?.value).filter((v) => v != null);
var ids = (c, p) => vals(c, p).map((v) => v?.id).filter(Boolean);
async function entities(qids) {
  if (!qids.length) return {};
  const { json } = await fetchJson(`${WD}?action=wbgetentities&ids=${qids.slice(0, 50).join("|")}&props=claims|labels|descriptions&languages=en&format=json`, { headers: WD_HEADERS });
  return json?.entities ?? {};
}
async function collectWikidata(ctx) {
  const { target, found, store } = ctx;
  const brand = found.brandName ?? target.brand;
  if (!brand || !target.domain) return;
  const domains = [target.domain, ...target.aliases ?? []];
  const { json } = await fetchJson(`${WD}?action=wbsearchentities&search=${encodeURIComponent(brand)}&language=en&format=json&limit=8&type=item`, { headers: WD_HEADERS });
  const cands = (json?.search ?? []).map((r) => r.id);
  const ents = await entities(cands);
  const match = cands.map((id) => ({ id, e: ents[id] })).find(({ e }) => vals(e?.claims, "P856").some((u) => typeof u === "string" && domains.some((d2) => sameSite(u, d2))));
  if (!match?.e) return;
  let org = match;
  const parentIds = [...ids(match.e.claims, "P178"), ...ids(match.e.claims, "P127"), ...ids(match.e.claims, "P749")];
  if (!ids(match.e.claims, "P112").length && parentIds.length) {
    const parents = await entities(parentIds.slice(0, 3));
    const withFounders = parentIds.map((id) => ({ id, e: parents[id] })).find((x2) => ids(x2.e?.claims, "P112").length);
    if (withFounders?.e) org = withFounders;
  }
  const founderIds = ids(org.e.claims, "P112");
  const ceoIds = ids(org.e.claims, "P169");
  const people = await entities([.../* @__PURE__ */ new Set([...founderIds, ...ceoIds])]);
  const label = (id) => people[id]?.labels?.en?.value;
  const founders = founderIds.map((id) => {
    const c = people[id]?.claims;
    return {
      name: label(id),
      role: ceoIds.includes(id) ? "Founder & CEO" : "Founder",
      x: vals(c, "P2002")[0],
      linkedin: vals(c, "P6634")[0] ? `https://www.linkedin.com/in/${vals(c, "P6634")[0]}` : void 0,
      photo: vals(c, "P18")[0] ? commons(vals(c, "P18")[0], 256) : void 0,
      wikidata: `https://www.wikidata.org/wiki/${id}`
    };
  }).filter((f) => f.name);
  const ceos = ceoIds.filter((id) => !founderIds.includes(id)).map((id) => ({ name: label(id), role: "CEO" })).filter((f) => f.name);
  for (const f of [...founders, ...ceos]) found.founderHints.push({ name: f.name, role: f.role, source: "wikidata", url: f.wikidata, linkedin: f.linkedin, x: f.x, photo: f.photo });
  const logo = vals(match.e.claims, "P154")[0] ?? vals(org.e.claims, "P154")[0];
  if (logo) found.logos.push({ url: commons(logo, 256), source: "wikidata" });
  const xHandle = vals(match.e.claims, "P2002")[0];
  if (xHandle && !found.socials.x) found.socials.x = xHandle;
  const inception = String(vals(org.e.claims, "P571")[0]?.time ?? vals(match.e.claims, "P571")[0]?.time ?? "").slice(1, 5);
  store.add({
    source: "wikidata",
    kind: "observation",
    title: `Wikidata: ${org.e.labels?.en?.value ?? brand}${inception ? `, founded ${inception}` : ""}${founders.length ? ` by ${founders.map((f) => f.name).join(", ")}` : ""}${ceos.length ? `; CEO ${ceos.map((c) => c.name).join(", ")}` : ""}`,
    url: `https://www.wikidata.org/wiki/${org.id}`,
    data: { item: match.id, organization: org.id !== match.id ? org.id : void 0, description: org.e.descriptions?.en?.value, inception: inception || void 0, founders, ceos, logo: logo ? commons(logo, 256) : void 0 }
  });
}
function commons(file, width) {
  return `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(file)}?width=${width}`;
}
var LOGO_RANK = ["apple-touch-icon", "linkedin", "appstore", "jsonld", "icon", "instagram", "wikidata", "og-image", "favicon"];
function rankLogos(logos, domain) {
  const all = [...logos];
  if (domain) all.push({ url: `https://www.google.com/s2/favicons?sz=128&domain=${domain}`, source: "favicon", size: 128 });
  const seen = /* @__PURE__ */ new Set();
  return all.filter((l) => !seen.has(l.url) && seen.add(l.url)).sort((a, b) => LOGO_RANK.indexOf(a.source) - LOGO_RANK.indexOf(b.source) || (b.size ?? 0) - (a.size ?? 0)).filter((l) => l.source !== "icon" || (l.size ?? 0) >= 96 || /\.svg(\?|$)/i.test(l.url) || !all.some((x2) => x2.source !== "icon" && x2.source !== "favicon" && x2.source !== "og-image"));
}

// src/sources/reddit.ts
var SELF_PROMO = /\b(?:i|we) (?:just )?(?:built|made|created|launched|developed|shipped)\b|\bmy (?:app|startup|tool|side ?project|product|saas)\b|\bfeedback on my\b|\bshow ?off\b/i;
var norm = (s) => String(s ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
var brandRe = (brand) => brand.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "[\\s-]?");
function affiliated(text, author, brand, founderKeys = []) {
  const a = norm(author);
  if (norm(brand).length >= 4 && a.includes(norm(brand))) return true;
  if (founderKeys.some((k) => k.length >= 5 && a.includes(k))) return true;
  const b = brandRe(brand);
  return [
    new RegExp(`\\b(?:i|we)(?: just| finally| recently)? (?:built|made|created|launched|developed|shipped|run|started|founded) ${b}\\b`, "i"),
    new RegExp(`\\b(?:co-?founder|founder|ceo|dev|developer|maker|creator|team) (?:of|at|behind|from) ${b}\\b`, "i"),
    new RegExp(`\\b${b} (?:co-?founder|founder|dev|team|ceo) here\\b`, "i"),
    new RegExp(`\\b(?:disclaimer|disclosure|full transparency)\\b[^.]{0,100}\\b${b}\\b|\\b${b}\\b[^.]{0,100}\\b(?:disclaimer|disclosure)\\b`, "i")
  ].some((re) => re.test(text));
}
var COMPARISON = /\bvs\.?\b|\bversus\b|alternative|better than|switch(?:ed|ing)? (?:from|to)|compared? to|instead of/i;
var ASK = /recommend|suggestions?|best .{0,30}(?:app|tool|software)|looking for|which .{0,20}should|anyone (?:use|tried)/i;
function mentions(text, brand, domain) {
  const t = text.toLowerCase();
  if (domain && t.includes(domain.toLowerCase())) return true;
  return new RegExp(`(^|[^a-z0-9])${brandRe(brand.toLowerCase())}([^a-z0-9]|$)`).test(t);
}
function classifyPost(p, brand, domain, founderKeys = []) {
  const text = `${p.title ?? ""}
${p.selftext ?? ""}`;
  if (!mentions(text, brand, domain)) return null;
  const selfPromo = SELF_PROMO.test(text);
  return {
    id: p.id,
    subreddit: p.subreddit,
    title: clip(p.title, 180),
    author: p.author,
    score: p.score ?? 0,
    comments: p.num_comments ?? 0,
    date: p.created_at_iso?.slice(0, 10),
    url: p.url?.startsWith("http") ? p.url : `https://www.reddit.com${p.permalink}`,
    selfPromo,
    affiliated: affiliated(text, p.author, brand, founderKeys),
    comparison: COMPARISON.test(p.title ?? "")
  };
}
function walkComments(list, visit, depth = 0) {
  if (!Array.isArray(list) || depth > 6) return;
  for (const c of list) {
    if (!c || typeof c !== "object") continue;
    visit(c);
    const r = c.replies;
    walkComments(Array.isArray(r) ? r : r?.items ?? r?.comments ?? r?.data?.children ?? [], visit, depth + 1);
  }
}
async function collectReddit(ctx) {
  const { store, found, target } = ctx;
  const brand = found.brandName ?? target.brand ?? target.domain ?? "";
  const domain = target.domain;
  const q = encodeURIComponent(brand);
  if (!ctx.sc) {
    store.unknown({ channel: "reddit_marketing", reason: "SCRAPECREATORS_API_KEY not set \u2014 Reddit not checked", manualCheck: `https://www.reddit.com/search/?q=${q}` });
    return;
  }
  const sc = ctx.sc;
  const ownGuess = found.socials.reddit ?? brand.replace(/[^A-Za-z0-9_]/g, "");
  const founderKeys = found.founderHints.map((h) => norm(h.name.split(/\s+/).pop())).filter((k) => k.length >= 5);
  const label = domain?.split(".")[0];
  const [byBrand, byDomain, top, google, sub] = await Promise.all([
    sc.get("/v1/reddit/search", { query: `"${brand}"` }).catch(() => null),
    domain ? sc.get("/v1/reddit/search", { query: label && norm(label) !== norm(brand) ? `${domain} OR ${label}` : domain }).catch(() => null) : null,
    sc.can(6) ? sc.get("/v1/reddit/search", { query: `"${brand}"`, sort: "top", timeframe: "year" }).catch(() => null) : null,
    sc.can(6) ? sc.get("/v1/google/search", { query: `site:reddit.com "${brand}"` }).catch(() => null) : null,
    ownGuess.length >= 3 && sc.can(6) ? sc.get("/v1/reddit/subreddit/details", { subreddit: ownGuess }).catch(() => null) : null
  ]);
  const seen = /* @__PURE__ */ new Set();
  const posts = [];
  for (const p of [...byBrand?.posts ?? [], ...byDomain?.posts ?? [], ...top?.posts ?? []]) {
    if (!p?.id || seen.has(p.id)) continue;
    seen.add(p.id);
    const c = classifyPost(p, brand, domain, founderKeys);
    if (c) posts.push(c);
  }
  const brandComments = [];
  const deep = [...posts].sort((a, b) => b.comments - a.comments).slice(0, 3);
  await Promise.all(
    deep.map(async (t) => {
      if (!sc.can(3)) return;
      const res = await sc.get("/v1/reddit/post/comments", { url: t.url }).catch(() => null);
      walkComments(res?.comments ?? [], (c) => {
        const body = String(c.body ?? "");
        if (!mentions(body, brand, domain)) return;
        brandComments.push({ author: c.author, score: c.score ?? 0, body: clip(body, 280), affiliated: affiliated(body, c.author, brand, founderKeys), thread: t.title, url: c.url, date: c.created_at_iso?.slice(0, 10) });
      });
    })
  );
  const subs = {};
  for (const p of posts) subs[p.subreddit] = (subs[p.subreddit] ?? 0) + 1;
  const affiliatedPosts = posts.filter((p) => p.affiliated);
  const affiliatedComments = brandComments.filter((c) => c.affiliated);
  const recommendations = brandComments.filter((c) => !c.affiliated).sort((a, b) => b.score - a.score);
  const brandNorm = norm(brand);
  const ownSub = sub && sub.display_name ? {
    name: sub.display_name,
    weeklyActive: sub.weekly_active_users ?? null,
    weeklyContributions: sub.weekly_contributions ?? null,
    created: String(sub.created_at ?? "").slice(0, 10),
    description: clip(sub.description, 200),
    linkedFromSite: Boolean(found.socials.reddit),
    note: found.socials.reddit ? "linked from the company site" : String(sub.description ?? "").toLowerCase().replace(/[^a-z0-9]/g, "").includes(brandNorm) ? "brand-named subreddit (may be fan-run)" : "same name as the brand \u2014 may be unrelated"
  } : null;
  const ranking = (google?.results ?? []).filter((r) => /reddit\.com\/r\//.test(r.url)).slice(0, 8).map((r) => ({ title: clip(r.title, 140), subreddit: String(r.url).match(/\/r\/([^/]+)/)?.[1], url: r.url, snippet: clip(r.description, 180) }));
  const re1 = store.add({
    source: "reddit",
    kind: "derivation",
    title: `Reddit marketing: ${affiliatedPosts.length} brand/founder posts, ${affiliatedComments.length} brand/founder replies in big threads${ownSub ? `, r/${ownSub.name} (${ownSub.weeklyActive?.toLocaleString?.("en-US") ?? "?"} weekly active, ${ownSub.note})` : ""}`,
    url: `https://www.reddit.com/search/?q=${q}`,
    data: {
      affiliatedPosts: affiliatedPosts.slice(0, 8),
      affiliatedComments: affiliatedComments.slice(0, 8),
      launchPosts: posts.filter((p) => p.selfPromo).slice(0, 6),
      ownSubreddit: ownSub,
      note: `Affiliation is inferred from usernames and phrases like "I'm the founder" / "we built" \u2014 verify before citing as fact.`
    }
  });
  const re2 = store.add({
    source: "reddit",
    kind: "observation",
    title: `Reddit mentions: ${posts.length} threads naming ${brand} across ${Object.keys(subs).length} subreddits, ${posts.filter((p) => p.comparison).length} comparison threads, ${recommendations.length} organic mentions in comments`,
    url: `https://www.reddit.com/search/?q=${q}`,
    data: {
      subreddits: Object.fromEntries(Object.entries(subs).sort((a, b) => b[1] - a[1]).slice(0, 12)),
      topThreads: [...posts].sort((a, b) => b.score - a.score).slice(0, 8),
      comparisonThreads: posts.filter((p) => p.comparison).slice(0, 6),
      askThreads: posts.filter((p) => ASK.test(p.title)).slice(0, 6),
      organicMentions: recommendations.slice(0, 8)
    }
  });
  addContent(ctx, posts.filter((p) => p.affiliated).map((p) => threadItem(p, ["brand/founder post"])), re1.id);
  addContent(ctx, affiliatedComments.map((c, i) => ({ id: `rc:${c.url ?? i}`, platform: "reddit", kind: "comment", url: c.url ?? "", text: c.body, author: `u/${c.author}`, date: c.date, metrics: { score: c.score }, tags: ["brand/founder reply"], title: `in: ${c.thread}` })), re1.id);
  addContent(ctx, [...posts].sort((a, b) => b.score - a.score).map((p) => threadItem(p, [p.comparison ? "comparison" : "", ASK.test(p.title) ? "asks for recommendations" : ""].filter(Boolean))), re2.id);
  addContent(ctx, recommendations.slice(0, 10).map((c, i) => ({ id: `rc:${c.url ?? `m${i}`}`, platform: "reddit", kind: "comment", url: c.url ?? "", text: c.body, author: `u/${c.author}`, date: c.date, metrics: { score: c.score }, tags: ["organic mention"], title: `in: ${c.thread}` })), re2.id);
  if (ranking.length) {
    const re3 = store.add({ source: "reddit", kind: "observation", title: `Reddit threads ranking on Google for "${brand}": ${ranking.length} (top: ${ranking[0].title})`, url: `https://www.google.com/search?q=${encodeURIComponent(`site:reddit.com "${brand}"`)}`, data: ranking });
    addContent(ctx, ranking.map((r) => ({ id: `reddit:${String(r.url).match(/comments\/([a-z0-9]+)/)?.[1] ?? r.url}`, platform: "reddit", kind: "thread", url: r.url, title: r.title, text: r.snippet || void 0, author: r.subreddit ? `r/${r.subreddit}` : void 0, tags: ["ranks on Google"] })), re3.id);
  }
}
function threadItem(p, tags) {
  return { id: `reddit:${p.id}`, platform: "reddit", kind: "thread", url: p.url, title: p.title, author: `u/${p.author} \xB7 r/${p.subreddit}`, date: p.date, metrics: { score: p.score, comments: p.comments }, tags };
}

// src/sources/people.ts
var FOUNDER = /\b(co-?founder|founder|ceo|chief executive)\b/i;
function founderOf(text, brand) {
  const b = brand.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s?");
  const role = "(?:co-?founder|founder|ceo|chief executive officer)(?:\\s*(?:&|and|,|/)\\s*(?:co-?founder|founder|ceo|cto|coo|cpo|president))?";
  const res = [new RegExp(`${role}\\s*(?:at|of|@|,|-|\u2013|\u2014|\\||\xB7)?\\s*(${b})`, "gi"), new RegExp(`(${b})\\s*(?:'s\\s*)?(?:-|\u2013|\u2014|\\||\xB7|,)?\\s*${role}`, "gi")];
  for (const re of res)
    for (const m of text.matchAll(re)) {
      const after = text.slice(m.index + m[0].length, m.index + m[0].length + 24);
      const brandEnd = re === res[0] ? after : text.slice(m.index + m[1].length);
      if (/^[A-Za-z0-9]/.test(brandEnd) || /^ (?!LinkedIn\b|Inc\b|Labs\b)[A-Z][A-Za-z]*/.test(brandEnd)) continue;
      return true;
    }
  return false;
}
var WEIGHT = { wikidata: 3, jsonld: 3, linkedin_search: 2, google_snippet: 2, website_text: 1, site_link: 1, appstore_seller: 1 };
var key = (name) => name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z ]/g, "").split(" ").filter(Boolean).filter((w, i, a) => i === 0 || i === a.length - 1).join(" ");
function mergeFounders(hints) {
  const by = /* @__PURE__ */ new Map();
  for (const h of hints) {
    const k = key(h.name);
    if (!k.includes(" ")) continue;
    const f = by.get(k) ?? { name: h.name, confidence: "low", score: 0, sources: [], evidenceUrls: [] };
    if (!f.sources.includes(h.source)) {
      f.sources.push(h.source);
      f.score += WEIGHT[h.source];
    }
    const roleRank = (r) => !r ? 0 : /ceo|chief/i.test(r) && /founder/i.test(r) ? 3 : /founder/i.test(r) ? 2 : 1;
    if (roleRank(h.role) > roleRank(f.role)) f.role = h.role;
    f.linkedin ??= h.linkedin;
    f.photo ??= h.photo;
    if (h.x && !f.x) f.x = { handle: h.x, followers: null, url: `https://x.com/${h.x}` };
    if (h.url && !f.evidenceUrls.includes(h.url)) f.evidenceUrls.push(h.url);
    by.set(k, f);
  }
  return [...by.values()].map((f) => ({ ...f, confidence: f.score >= 3 ? "high" : f.score === 2 ? "medium" : "low" })).sort((a, b) => b.score - a.score || Number(/founder/i.test(b.role ?? "")) - Number(/founder/i.test(a.role ?? "")));
}
async function collectFounders(ctx) {
  const { store, found, target } = ctx;
  const brand = found.brandName ?? target.brand ?? "";
  await collectWikidata(ctx).catch((err) => ctx.log(`  ! wikidata: ${err instanceof Error ? err.message : err}`));
  const sc = ctx.sc;
  const norm2 = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (sc) {
    const [li, snip] = await Promise.all([
      sc.get("/v1/google/search", { query: `"${brand}" (founder OR co-founder OR CEO) site:linkedin.com/in` }).catch(() => null),
      sc.get("/v1/google/search", { query: `"${brand}" founders "founded by"` }).catch(() => null)
    ]);
    for (const r of li?.results ?? []) {
      if (!/linkedin\.com\/in\//.test(r.url) || !(founderOf(String(r.title), brand) || founderOf(String(r.description), brand))) continue;
      const parts = String(r.title).split(/\s[-–|]\s/);
      const role = parts.slice(1).find((p) => FOUNDER.test(p));
      found.founderHints.push({ name: clip(parts[0], 60), role: clip(role, 60) || "Founder", source: "linkedin_search", linkedin: String(r.url).split("?")[0], url: String(r.url).split("?")[0] });
    }
    for (const r of snip?.results ?? []) {
      const text = `${r.title}. ${r.description}`;
      if (!norm2(text).includes(norm2(brand))) continue;
      for (const f of extractFounderNames(text, brand)) found.founderHints.push({ ...f, source: "google_snippet", url: r.url });
    }
  }
  for (const url of found.people) found.founderHints.push({ name: url.split("/in/")[1].replace(/-[a-z0-9]{6,}$/i, "").replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()), source: "site_link", linkedin: url, url: target.url });
  let founders = mergeFounders(found.founderHints).slice(0, 6);
  if (sc) {
    for (const f of founders.filter((f2) => !f2.linkedin && f2.score >= 2).slice(0, 2)) {
      if (!sc.can(4)) break;
      const r = await sc.get("/v1/google/search", { query: `"${f.name}" "${brand}" site:linkedin.com/in` }).catch(() => null);
      f.linkedin = (r?.results ?? []).map((x2) => String(x2.url).split("?")[0]).find((u) => /linkedin\.com\/in\//.test(u));
    }
    for (const f of founders.filter((f2) => f2.linkedin).slice(0, 3)) {
      if (!sc.can(3)) break;
      const p = await sc.get("/v1/linkedin/profile", { url: f.linkedin }).catch(() => null);
      if (!p) continue;
      if (f.sources.includes("site_link") && p.name) f.name = p.name;
      const posts = (p.recentPosts ?? []).map((x2) => ({ date: x2.datePublished?.slice(0, 10), title: clip(x2.title, 160), url: x2.link }));
      const lastPost = posts[0]?.date ? daysAgo(Date.parse(posts[0].date) / 1e3) : null;
      Object.assign(f, {
        linkedinFollowers: p.followers ?? null,
        photo: f.photo ?? p.image,
        location: p.location,
        recentPosts: posts.slice(0, 5),
        articles: (p.articles ?? []).slice(0, 3).map((a) => ({ headline: a.headline, date: a.datePublished?.slice(0, 10), url: a.url })),
        postsRecently: lastPost !== null && lastPost <= 30
      });
    }
    founders = dedupe(founders);
    for (const f of founders.filter((f2) => f2.confidence !== "low").slice(0, 2)) {
      if (!sc.can(3)) break;
      let handle = f.x?.handle;
      const last = key(f.name).split(" ").pop() ?? "";
      const pickHandle = (res) => (res?.results ?? []).map((r) => String(r.url).match(/(?:x|twitter)\.com\/([A-Za-z0-9_]{2,15})(?:[/?]|$)/)?.[1]).find((h) => h && !/^(i|home|search|intent|hashtag|share)$/i.test(h));
      if (!handle) {
        handle = pickHandle(await sc.get("/v1/google/search", { query: `"${f.name}" (site:x.com OR site:twitter.com)` }).catch(() => null));
        if (!handle && sc.can(4)) handle = pickHandle(await sc.get("/v1/google/search", { query: `${f.name} ${brand} twitter OR x.com` }).catch(() => null));
      }
      if (!handle) continue;
      const prof = await sc.get("/v1/twitter/profile", { handle }).catch(() => null);
      const shown = String(prof?.core?.name ?? prof?.legacy?.name ?? "");
      if (prof && last && !f.x && !norm2(`${handle} ${shown} ${prof?.legacy?.description ?? ""}`).includes(last)) continue;
      f.x = { handle, followers: prof?.legacy?.followers_count ?? null, bio: clip(prof?.legacy?.description, 200), url: `https://x.com/${handle}` };
    }
    const lead = founders[0];
    if (lead?.x?.handle && sc.can(2)) {
      const tl = await sc.get("/v1/twitter/user-tweets", { handle: lead.x.handle }).catch(() => null);
      lead.recentXPosts = (tl?.tweets ?? []).slice(0, 20).map((t) => ({
        id: String(t.rest_id),
        text: clip(t.legacy?.full_text, 400),
        views: Number(t.views?.count ?? NaN),
        likes: t.legacy?.favorite_count,
        date: t.legacy?.created_at ? new Date(t.legacy.created_at).toISOString().slice(0, 10) : void 0,
        url: t.url ?? `https://x.com/${lead.x.handle}/status/${t.rest_id}`,
        thumb: (t.legacy?.extended_entities?.media ?? t.legacy?.entities?.media ?? [])[0]?.media_url_https
      }));
    }
  } else {
    store.unknown({ channel: "founder_led", reason: "SCRAPECREATORS_API_KEY not set \u2014 founder names from free sources only; audience/posting not checked", manualCheck: `https://www.google.com/search?q=${encodeURIComponent(`"${brand}" founder site:linkedin.com/in`)}` });
  }
  const fmt3 = (f) => `${f.name}${f.role ? ` (${f.role})` : ""}${f.linkedinFollowers ? ` \xB7 ${f.linkedinFollowers.toLocaleString("en-US")} LI followers${f.postsRecently ? ", posting" : ""}` : ""}${f.x?.followers ? ` \xB7 X ${f.x.followers.toLocaleString("en-US")}` : ""}${f.confidence === "low" ? " [weak match]" : ""}`;
  const fe = store.add({
    source: "founders",
    kind: "observation",
    title: founders.length ? `Founders/leaders: ${founders.slice(0, 4).map(fmt3).join("; ")}` : "No founder names found",
    url: `https://www.google.com/search?q=${encodeURIComponent(`"${brand}" founder`)}`,
    data: founders.map(({ recentXPosts, ...f }) => ({ ...f, recentXPostCount: recentXPosts?.length }))
  });
  for (const f of founders) {
    addContent(ctx, (f.recentPosts ?? []).filter((p) => p.url).map((p) => ({ id: `lif:${p.url}`, platform: "linkedin", kind: "post", url: p.url, text: p.title, author: f.name, date: p.date, tags: ["founder"] })), fe.id);
    addContent(ctx, (f.recentXPosts ?? []).map((t) => ({ id: `x:${t.id}`, platform: "x", kind: "post", url: t.url, text: t.text, thumb: t.thumb, author: `${f.name} (@${f.x?.handle})`, date: t.date, metrics: { views: Number.isFinite(t.views) ? t.views : void 0, likes: t.likes }, tags: ["founder"] })), fe.id);
  }
}
function dedupe(list) {
  const out = [];
  for (const f of list) {
    const same = out.find((o) => key(o.name) === key(f.name) || o.linkedin && o.linkedin === f.linkedin);
    if (!same) {
      out.push(f);
      continue;
    }
    for (const src of f.sources) if (!same.sources.includes(src)) same.sources.push(src), same.score += WEIGHT[src];
    for (const [k, v] of Object.entries(f)) if (same[k] == null && v != null) same[k] = v;
    same.confidence = same.score >= 3 ? "high" : same.score === 2 ? "medium" : "low";
  }
  return out.sort((a, b) => b.score - a.score);
}
async function collectCommunity(ctx) {
  const { store, found, target } = ctx;
  const brand = found.brandName ?? target.brand ?? "";
  if (!ctx.sc) {
    store.unknown({ channel: "community", reason: "SCRAPECREATORS_API_KEY not set \u2014 Reddit/Product Hunt skipped", manualCheck: `https://www.reddit.com/search/?q=${encodeURIComponent(target.domain ?? brand)}` });
    await collectReddit(ctx);
    return;
  }
  const [, ph] = await Promise.all([
    collectReddit(ctx).catch((err) => ctx.log(`  ! reddit: ${err instanceof Error ? err.message : err}`)),
    ctx.sc.can(2) ? ctx.sc.get("/v1/google/search", { query: `site:producthunt.com/products ${brand}` }).catch(() => null) : null
  ]);
  const n = (x2) => String(x2 ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const phHits = (ph?.results ?? []).filter((r) => /producthunt\.com\/products\//.test(r.url) && (n(String(r.url).split("/products/")[1]).includes(n(brand)) || n(String(r.title).split(/[:|-]/)[0]) === n(brand))).slice(0, 3);
  if (phHits.length || found.socials.producthunt)
    store.add({ source: "producthunt", kind: "observation", title: `Product Hunt presence: ${phHits.map((r) => clip(r.title, 60)).join("; ") || found.socials.producthunt}`, url: phHits[0]?.url ?? `https://www.producthunt.com/products/${found.socials.producthunt}`, data: phHits.map((r) => ({ title: r.title, url: r.url, snippet: clip(r.description, 200) })) });
}

// src/sources/scrapecreators.ts
var BASE = "https://api.scrapecreators.com";
var ScrapeCreators = class {
  constructor(apiKey, budget, tregToken = "") {
    this.apiKey = apiKey;
    this.budget = budget;
    this.tregToken = tregToken;
  }
  apiKey;
  budget;
  tregToken;
  spent = 0;
  /** USD billed by treg for this run (0 when every call went straight to Scrape Creators). */
  costUsd = 0;
  /** How the calls went: "treg", "direct", or "both" when some fell back. */
  via = null;
  can(n = 1) {
    return this.spent + n <= this.budget;
  }
  mark(how) {
    this.via = this.via && this.via !== how ? "both" : how;
  }
  async get(path, params) {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v !== void 0 && v !== "") qs.set(k, String(v));
    return cached(`sc:${path}?${qs}`, async () => {
      if (!this.can()) throw new Error(`Scrape Creators credit budget (${this.budget}) reached`);
      this.spent++;
      if (this.tregToken) {
        const base = `${process.env.TREG_BASE_URL || "https://treg.to"}/call/scrapecreators`;
        const res2 = await fetch(`${base}${path}?${qs}`, {
          headers: { "X-Treg-Token": this.tregToken, "X-Treg-Route-Max-Cost": process.env.REM_TREG_MAX_COST || "0.02", accept: "application/json" },
          signal: AbortSignal.timeout(45e3)
        });
        const micro = Number(res2.headers.get("x-treg-cost-micro") ?? 0);
        if (Number.isFinite(micro) && micro > 0) this.costUsd += micro / 1e6;
        const unlisted = res2.status === 404 && res2.headers.get("x-treg-error") === "1";
        if (!unlisted || !this.apiKey) {
          this.mark("treg");
          return read(res2, path, unlisted ? "treg does not list this path" : "");
        }
      }
      this.mark("direct");
      const res = await fetch(`${BASE}${path}?${qs}`, { headers: { "x-api-key": this.apiKey }, signal: AbortSignal.timeout(45e3) });
      return read(res, path, "");
    });
  }
};
async function read(res, path, why) {
  const json = await res.json().catch(() => null);
  if (!res.ok || json?.success === false) {
    const msg = why || json?.message || json?.error || `HTTP ${res.status}`;
    throw new Error(`scrapecreators ${path}: ${msg}`);
  }
  return json;
}
function scrapeCreatorsFromEnv(budget) {
  const key2 = process.env.SCRAPECREATORS_API_KEY || process.env.SCRAPE_CREATORS_API_KEY || "";
  const treg = process.env.REM_PAID_VIA === "direct" ? "" : process.env.TREG_TOKEN || "";
  return key2 || treg ? new ScrapeCreators(key2, budget, treg) : null;
}

// src/sources/seo.ts
var AI_BOTS = ["GPTBot", "OAI-SearchBot", "ChatGPT-User", "ClaudeBot", "Claude-SearchBot", "PerplexityBot", "Google-Extended", "CCBot", "Applebot-Extended", "Bytespider"];
function parseRobots(txt) {
  const sitemaps = [...txt.matchAll(/^\s*sitemap:\s*(\S+)/gim)].map((m) => m[1]).slice(0, 20);
  const groups = [];
  let cur = null;
  for (const line of txt.split(/\r?\n/)) {
    const l = line.replace(/#.*/, "").trim();
    const ua = l.match(/^user-agent:\s*(.+)$/i);
    if (ua) {
      if (!cur || cur.rules.length) groups.push(cur = { agents: [], rules: [] });
      cur.agents.push(ua[1].trim().toLowerCase());
      continue;
    }
    const rule = l.match(/^(dis)?allow:\s*(.*)$/i);
    if (rule && cur) cur.rules.push(`${rule[1] ? "D" : "A"}${rule[2].trim()}`);
  }
  const aiBots = {};
  for (const bot of AI_BOTS) {
    const g = groups.find((x2) => x2.agents.includes(bot.toLowerCase()));
    aiBots[bot] = !g ? "unspecified" : g.rules.includes("D/") ? "blocked" : "allowed";
  }
  return { sitemaps, aiBots, disallowCount: groups.reduce((n, g) => n + g.rules.filter((r) => r.startsWith("D") && r.length > 1).length, 0) };
}
function parseSitemap(xml) {
  const children = /<sitemapindex/i.test(xml) ? [...xml.matchAll(/<sitemap>[\s\S]*?<loc>\s*([^<\s]+)\s*<\/loc>/gi)].map((m) => decode2(m[1])) : [];
  const urls = children.length ? [] : [...xml.matchAll(/<url>([\s\S]*?)<\/url>/gi)].map((m) => ({
    loc: decode2(m[1].match(/<loc>\s*([^<\s]+)\s*<\/loc>/i)?.[1] ?? ""),
    lastmod: m[1].match(/<lastmod>\s*([^<\s]+)\s*<\/lastmod>/i)?.[1]
  })).filter((u) => u.loc);
  return { urls, children };
}
var decode2 = (s) => s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
var LOCALE = /^[a-z]{2}(?:-[a-z]{2})?$/i;
function analyzeSitemap(urls, now = Date.now()) {
  const sections = /* @__PURE__ */ new Map();
  const locales = /* @__PURE__ */ new Set();
  const patterns = { comparison: 0, alternatives: 0, integrations: 0, templates: 0, tools: 0, glossary: 0, useCases: 0, locations: 0, howTo: 0, listicles: 0 };
  let blog30 = 0;
  let blog90 = 0;
  for (const { loc, lastmod } of urls) {
    let path;
    try {
      path = new URL(loc).pathname.toLowerCase();
    } catch {
      continue;
    }
    let segs = path.split("/").filter(Boolean);
    if (segs[0] && LOCALE.test(segs[0]) && segs.length > 1) {
      locales.add(segs[0]);
      segs = segs.slice(1);
    }
    const key2 = segs.length > 1 ? `/${segs[0]}` : segs.length === 1 ? "/(root pages)" : "/";
    const s = sections.get(key2) ?? { count: 0, examples: [], slugs: [], fresh: 0 };
    s.count++;
    if (s.examples.length < 4) s.examples.push(path);
    if (s.slugs.length < 200) s.slugs.push(segs[segs.length - 1] ?? "");
    const ageDays = lastmod ? (now - Date.parse(lastmod)) / 864e5 : NaN;
    if (ageDays <= 90) s.fresh++;
    sections.set(key2, s);
    if (/-vs-|\/vs\/|\/compare\//.test(path)) patterns.comparison++;
    if (/alternative/.test(path)) patterns.alternatives++;
    if (/\/integrations?\//.test(path)) patterns.integrations++;
    if (/\/templates?\//.test(path)) patterns.templates++;
    if (/\/(tools?|free-tools?|generators?|calculators?)\//.test(path)) patterns.tools++;
    if (/\/(glossary|dictionary|terms|definitions?|what-is)\b/.test(path)) patterns.glossary++;
    if (/\/(use-cases?|for|solutions?|industries)\//.test(path)) patterns.useCases++;
    if (/\/(locations?|cities|near-me|in-[a-z-]+)\b/.test(path)) patterns.locations++;
    if (/how-to-/.test(path)) patterns.howTo++;
    if (/\/(best|top)-|-best-|top-\d+/.test(path)) patterns.listicles++;
    if (/^\/(blog|articles|posts|news|resources|insights|learn|guides?)\b/.test(`/${segs[0] ?? ""}`) && segs.length > 1) {
      if (ageDays <= 30) blog30++;
      if (ageDays <= 90) blog90++;
    }
  }
  const out = [...sections.entries()].map(([path, s]) => ({ path, count: s.count, examples: s.examples, programmatic: isProgrammatic(s.count, s.slugs), freshLast90d: s.fresh })).sort((a, b) => b.count - a.count).slice(0, 15);
  return { totalUrls: urls.length, sections: out, locales: [...locales].slice(0, 30), patterns, blogPostsLast30d: blog30, blogPostsLast90d: blog90 };
}
function isProgrammatic(count, slugs) {
  if (count < 40) return false;
  const shapes = /* @__PURE__ */ new Map();
  for (const slug of slugs) {
    const shape = slug.replace(/[a-z0-9]+/g, "w").replace(/(w-)+w/g, (m) => m.length > 9 ? "w-\u2026-w" : m);
    shapes.set(shape, (shapes.get(shape) ?? 0) + 1);
  }
  const top = Math.max(...shapes.values());
  return count >= 200 || top / slugs.length > 0.5;
}
async function collectSeo(ctx) {
  const { target, store } = ctx;
  if (!target.url) throw new Error("no website URL");
  const origin = new URL(target.url).origin;
  const [robotsRes, llmsRes] = await Promise.allSettled([fetchText(`${origin}/robots.txt`, { timeoutMs: 1e4 }), fetchText(`${origin}/llms.txt`, { timeoutMs: 1e4 })]);
  const robots = robotsRes.status === "fulfilled" && robotsRes.value.status === 200 && !/<html/i.test(robotsRes.value.body.slice(0, 500)) ? parseRobots(robotsRes.value.body) : null;
  const llms = llmsRes.status === "fulfilled" && llmsRes.value.status === 200 && !/<html/i.test(llmsRes.value.body.slice(0, 500)) ? llmsRes.value.body : null;
  const seen = /* @__PURE__ */ new Set();
  const urls = [];
  const read2 = async (start) => {
    const queue = [...start];
    while (queue.length && seen.size < 25 && urls.length < 5e4) {
      const sm = queue.shift();
      if (seen.has(sm)) continue;
      seen.add(sm);
      try {
        const r = await fetchText(sm, { timeoutMs: 15e3, maxBytes: 2e7 });
        if (r.status !== 200 || !/<(urlset|sitemapindex)/i.test(r.body.slice(0, 2e3))) continue;
        const parsed = parseSitemap(r.body);
        queue.push(...parsed.children.slice(0, 40));
        urls.push(...parsed.urls);
      } catch {
      }
    }
  };
  await read2(robots?.sitemaps ?? []);
  for (const fallback of ["sitemap.xml", "sitemap_index.xml", "sitemap-index.xml"]) {
    if (urls.length) break;
    await read2([`${origin}/${fallback}`]);
  }
  const analysis = analyzeSitemap(urls);
  store.add({
    source: "seo",
    kind: "derivation",
    title: urls.length ? `Sitemap: ${analysis.totalUrls.toLocaleString("en-US")} URLs, ${analysis.sections.filter((s) => s.programmatic).length} programmatic page families, ${analysis.blogPostsLast90d} content updates in 90d` : "No readable sitemap found",
    url: [...seen][0],
    data: { ...analysis, sitemapsRead: [...seen].slice(0, 10) }
  });
  store.add({
    source: "seo",
    kind: "observation",
    title: `AI-search stance: ${llms ? "has llms.txt" : "no llms.txt"}; ${robots ? Object.entries(robots.aiBots).filter(([, v]) => v === "blocked").map(([k]) => k).join(", ") || "no AI bots blocked" : "robots.txt missing"}`,
    url: `${origin}/robots.txt`,
    data: { robots, llmsTxt: llms ? llms.slice(0, 1500) : null }
  });
  if (ctx.sc && target.domain && ctx.sc.can()) {
    const res = await ctx.sc.get("/v1/google/search", { query: `site:${target.domain}` }).catch(() => null);
    const results = (res?.results ?? []).slice(0, 10).map((r) => ({ title: r.title, url: r.url, description: r.description }));
    if (results.length) store.add({ source: "seo", kind: "observation", title: `Top Google results for site:${target.domain}`, url: `https://www.google.com/search?q=site:${target.domain}`, data: results });
  }
}

// src/sources/social.ts
var num = (x2) => typeof x2 === "number" ? x2 : typeof x2 === "string" && x2.trim() !== "" ? Number(x2.replace(/,/g, "")) : NaN;
async function collectSocial(ctx) {
  const { found, store } = ctx;
  const s = found.socials;
  const manual = {
    organic_tiktok: s.tiktok && `https://www.tiktok.com/@${s.tiktok}`,
    organic_instagram: s.instagram && `https://www.instagram.com/${s.instagram}/`,
    organic_youtube: s.youtube && `https://www.youtube.com/${s.youtube}`,
    organic_x: s.x && `https://x.com/${s.x}`,
    organic_linkedin: s.linkedin && `https://www.linkedin.com/company/${s.linkedin}`
  };
  if (!ctx.sc) {
    for (const [channel, url] of Object.entries(manual))
      store.unknown({ channel, reason: url ? "Account found but SCRAPECREATORS_API_KEY not set \u2014 no stats" : "No account linked from the site", manualCheck: url });
    return;
  }
  await discoverMissing(ctx).catch(() => {
  });
  for (const k of ["x", "instagram", "linkedin", "youtube"]) {
    const ch = { x: "organic_x", instagram: "organic_instagram", linkedin: "organic_linkedin", youtube: "organic_youtube" }[k];
    if (s[k] && !manual[ch]) manual[ch] = { x: `https://x.com/${s.x}`, instagram: `https://www.instagram.com/${s.instagram}/`, linkedin: `https://www.linkedin.com/company/${s.linkedin}`, youtube: `https://www.youtube.com/${s.youtube}` }[k];
  }
  let tiktokMatch;
  if (!s.tiktok && ctx.sc.can(6)) {
    const m = await findTikTok(ctx).catch(() => null);
    if (m) {
      s.tiktok = m.handle;
      tiktokMatch = m.reason;
      manual.organic_tiktok = `https://www.tiktok.com/@${m.handle}`;
    }
  }
  for (const [channel, url] of Object.entries(manual)) if (!url) store.unknown({ channel, reason: "No account linked from the website (they may still have one)" });
  await Promise.allSettled([
    s.tiktok && tiktok(ctx, s.tiktok, tiktokMatch),
    s.instagram && instagram(ctx, s.instagram),
    s.youtube && youtube(ctx, s.youtube),
    s.x && x(ctx, s.x),
    s.linkedin && linkedinCompany(ctx, s.linkedin)
  ]);
}
async function discoverMissing(ctx) {
  const s = ctx.found.socials;
  const missing = ["x", "instagram", "linkedin", "youtube"].filter((k) => !s[k]);
  if (!missing.length || !ctx.sc?.can(8)) return;
  const brand = ctx.found.brandName ?? ctx.target.brand ?? "";
  const n = (x2) => String(x2 ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const keys = [n(brand), n(ctx.target.domain?.split(".")[0])].filter((k) => k.length >= 3);
  const sites = { x: "site:x.com", instagram: "site:instagram.com", linkedin: "site:linkedin.com/company", youtube: "site:youtube.com" };
  const res = await ctx.sc.get("/v1/google/search", { query: `"${brand}" (${missing.map((k) => sites[k]).join(" OR ")})` });
  const found = extractSocials((res?.results ?? []).map((r) => String(r.url)));
  const added = {};
  for (const k of missing) {
    const h = found[k];
    if (h && keys.some((key2) => n(h).includes(key2))) added[k] = s[k] = h;
  }
  if (Object.keys(added).length)
    ctx.store.add({ source: "website", kind: "observation", title: `Accounts found by search (not linked from site): ${Object.entries(added).map(([k, v]) => `${k} ${v}`).join(", ")}`, url: `https://www.google.com/search?q=${encodeURIComponent(brand)}`, data: added });
}
async function findTikTok(ctx) {
  const { found } = ctx;
  const brand = found.brandName ?? ctx.target.brand;
  if (!brand) return null;
  const res = await ctx.sc.get("/v1/tiktok/search/users", { query: brand });
  const users = (res?.user_list ?? []).map((u) => u.user_info).filter(Boolean);
  const norm2 = (x2) => String(x2 ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
  for (const [platform, handle] of [["Instagram", found.socials.instagram], ["X", found.socials.x]]) {
    const hit = handle && users.find((u) => norm2(u.unique_id) === norm2(handle));
    if (hit) return { handle: hit.unique_id, reason: `found by search; handle matches their ${platform} @${handle}` };
  }
  const exact = users.find((u) => norm2(u.nickname) === norm2(brand) && u.custom_verify && norm2(u.unique_id).includes(norm2(brand)));
  return exact ? { handle: exact.unique_id, reason: `found by search; verified account named "${exact.nickname}" (weak match \u2014 confirm)` } : null;
}
async function tiktok(ctx, handle, matchedBy) {
  const sc = ctx.sc;
  const [profile, latest, popular] = await Promise.all([
    sc.get("/v1/tiktok/profile", { handle }),
    sc.get("/v3/tiktok/profile/videos", { handle }).catch(() => null),
    sc.get("/v3/tiktok/profile/videos", { handle, sort_by: "popular" }).catch(() => null)
  ]);
  const map = (v) => ({ id: String(v.aweme_id), views: num(v.statistics?.play_count), likes: num(v.statistics?.digg_count), comments: num(v.statistics?.comment_count), shares: num(v.statistics?.share_count), saves: num(v.statistics?.collect_count), created: v.create_time, hook: clip(v.desc, 160), isAd: Boolean(v.is_ads), url: v.share_url?.split("?")[0] ?? `https://www.tiktok.com/@${handle}/video/${v.aweme_id}`, cover: v.video?.cover?.url_list?.[0] ?? v.video?.origin_cover?.url_list?.[0] ?? v.video?.dynamic_cover?.url_list?.[0], play: v.video?.play_addr?.url_list?.[0] });
  const recent = (latest?.aweme_list ?? []).map(map);
  const top = (popular?.aweme_list ?? []).map(map).sort((a, b) => b.views - a.views);
  const te = ctx.store.add({
    source: "tiktok",
    kind: "derivation",
    title: `TikTok @${handle}: ${fmt(profile?.stats?.followerCount)} followers, ${fmt(profile?.stats?.videoCount)} videos, ${perWeek(recent.map((r) => r.created)) ?? "?"} posts/wk, median ${fmt(median(recent.map((r) => r.views)))} views (recent)`,
    url: `https://www.tiktok.com/@${handle}`,
    data: {
      handleSource: matchedBy ?? "linked from website",
      followers: profile?.stats?.followerCount,
      totalLikes: profile?.stats?.heartCount,
      videos: profile?.stats?.videoCount,
      bio: profile?.user?.signature,
      postsPerWeek: perWeek(recent.map((r) => r.created)),
      medianViewsRecent: median(recent.map((r) => r.views)),
      lastPostDaysAgo: recent[0]?.created ? Math.round((Date.now() / 1e3 - Math.max(...recent.map((r) => r.created))) / 86400) : null,
      sparkAdsInRecent: recent.filter((r) => r.isAd).length,
      topVideos: top.slice(0, 6).map(({ cover, play, ...v }) => v),
      recentVideos: recent.slice(0, 6).map(({ cover, play, ...v }) => v)
    }
  });
  const topIds = new Set(top.slice(0, 5).map((v) => v.id));
  addContent(ctx, [...top, ...recent].map((v) => ({ id: `tiktok:${v.id}`, platform: "tiktok", kind: "video", url: v.url, text: v.hook || void 0, thumb: v.cover, video: v.play, author: `@${handle}`, date: v.created ? new Date(v.created * 1e3).toISOString().slice(0, 10) : void 0, metrics: { views: v.views, likes: v.likes, comments: v.comments, shares: v.shares }, tags: [topIds.has(v.id) ? "top" : "", v.isAd ? "spark ad" : ""].filter(Boolean) })), te.id);
}
async function instagram(ctx, handle) {
  const res = await ctx.sc.get("/v2/instagram/user/posts", { handle });
  const posts = (res?.items ?? []).map((p) => ({
    id: String(p.pk ?? p.id ?? p.code),
    thumb: p.display_uri ?? p.image_versions2?.candidates?.[0]?.url ?? p.thumbnail_url,
    video: p.video_url ?? p.video_versions?.[0]?.url,
    type: p.product_type === "clips" ? "reel" : p.product_type === "carousel_container" ? "carousel" : "image",
    likes: num(p.like_count),
    comments: num(p.comment_count),
    views: num(p.play_count ?? p.ig_play_count ?? p.view_count),
    created: num(p.taken_at),
    hook: clip(p.caption?.text, 160),
    url: p.url ?? (p.code ? `https://www.instagram.com/p/${p.code}/` : void 0)
  }));
  const followers = num(res?.user?.follower_count);
  const avatar = res?.user?.hd_profile_pic_url_info?.url ?? res?.user?.profile_pic_url;
  if (avatar) ctx.found.logos.push({ url: avatar, source: "instagram", size: 320 });
  const ie = ctx.store.add({
    source: "instagram",
    kind: "derivation",
    title: `Instagram @${handle}: ${fmt(followers)} followers, ${perWeek(posts.map((p) => p.created)) ?? "?"} posts/wk, median ${fmt(median(posts.map((p) => p.likes)))} likes`,
    url: `https://www.instagram.com/${handle}/`,
    data: {
      followers,
      bio: res?.user?.biography,
      postsPerWeek: perWeek(posts.map((p) => p.created)),
      formatMix: posts.reduce((m, p) => (m[p.type] = (m[p.type] ?? 0) + 1, m), {}),
      medianLikes: median(posts.map((p) => p.likes)),
      engagementRate: followers > 0 ? Math.round((median(posts.map((p) => p.likes + p.comments)) ?? 0) / followers * 1e4) / 100 : null,
      topPosts: [...posts].sort((a, b) => b.likes - a.likes).slice(0, 5).map(({ thumb, video, ...p }) => p)
    }
  });
  const topIg = new Set([...posts].sort((a, b) => b.likes - a.likes).slice(0, 3).map((p) => p.id));
  addContent(ctx, posts.map((p) => ({ id: `ig:${p.id}`, platform: "instagram", kind: p.type === "reel" ? "video" : "post", url: p.url ?? `https://www.instagram.com/${handle}/`, text: p.hook || void 0, thumb: p.thumb, video: p.video, author: `@${handle}`, date: p.created ? new Date(p.created * 1e3).toISOString().slice(0, 10) : void 0, metrics: { views: Number.isFinite(p.views) ? p.views : void 0, likes: p.likes, comments: p.comments }, tags: [p.type, topIg.has(p.id) ? "top" : ""].filter(Boolean) })), ie.id);
}
async function youtube(ctx, ref) {
  const sc = ctx.sc;
  const handle = ref.startsWith("@") ? ref.slice(1) : void 0;
  const channelId = ref.startsWith("channel/") ? ref.slice(8) : void 0;
  const params = channelId ? { channelId } : { handle: handle ?? ref.replace(/^(c|user)\//, "") };
  const ch = await sc.get("/v1/youtube/channel", params);
  const vids = await sc.get("/v1/youtube/channel-videos", { ...params, sort: "popular" }).catch(() => null);
  const top = (vids?.videos ?? []).slice(0, 6).map((v) => ({ title: clip(v.title, 140), views: v.viewCountInt, published: v.publishedTime?.slice(0, 10), lengthSeconds: v.lengthSeconds, url: v.url }));
  const ye = ctx.store.add({
    source: "youtube",
    kind: "observation",
    title: `YouTube ${ch?.handle ?? ref}: ${fmt(num(ch?.subscriberCount))} subscribers, ${fmt(num(ch?.videoCount))} videos, ${fmt(num(ch?.viewCount))} total views`,
    url: ch?.channel ?? `https://www.youtube.com/${ref}`,
    data: { subscribers: ch?.subscriberCount, videos: ch?.videoCount, views: ch?.viewCount, description: clip(ch?.description, 400), topVideos: top }
  });
  addContent(ctx, (vids?.videos ?? []).slice(0, 12).map((v) => ({ id: `yt:${v.id}`, platform: "youtube", kind: "video", url: v.url, title: clip(v.title, 160), thumb: v.thumbnail, author: ch?.handle, date: v.publishedTime?.slice(0, 10), metrics: { views: v.viewCountInt }, tags: [v.lengthSeconds && v.lengthSeconds <= 60 ? "short" : "long-form"] })), ye.id);
}
async function x(ctx, handle) {
  const sc = ctx.sc;
  const [profile, tl] = await Promise.all([sc.get("/v1/twitter/profile", { handle }), sc.get("/v1/twitter/user-tweets", { handle }).catch(() => null)]);
  const tweets = (tl?.tweets ?? []).map((t) => ({
    id: String(t.rest_id ?? t.legacy?.id_str),
    media: t.legacy?.extended_entities?.media?.[0] ?? t.legacy?.entities?.media?.[0],
    text: clip(t.legacy?.full_text, 240),
    likes: num(t.legacy?.favorite_count),
    reposts: num(t.legacy?.retweet_count),
    views: num(t.views?.count),
    created: Date.parse(t.legacy?.created_at) / 1e3,
    url: t.url
  }));
  const xe = ctx.store.add({
    source: "x",
    kind: "derivation",
    title: `X @${handle}: ${fmt(profile?.legacy?.followers_count)} followers, ${perWeek(tweets.map((t) => t.created)) ?? "?"} posts/wk, median ${fmt(median(tweets.map((t) => t.views)))} views`,
    url: `https://x.com/${handle}`,
    data: {
      followers: profile?.legacy?.followers_count,
      bio: profile?.legacy?.description,
      verified: profile?.is_blue_verified,
      postsPerWeek: perWeek(tweets.map((t) => t.created)),
      medianViews: median(tweets.map((t) => t.views)),
      topPosts: [...tweets].sort((a, b) => b.views - a.views).slice(0, 5).map(({ media, ...t }) => t)
    }
  });
  addContent(ctx, tweets.map((t) => ({ id: `x:${t.id}`, platform: "x", kind: "post", url: t.url ?? `https://x.com/${handle}/status/${t.id}`, text: t.text || void 0, thumb: t.media?.media_url_https, video: bestMp4(t.media), author: `@${handle}`, date: Number.isFinite(t.created) ? new Date(t.created * 1e3).toISOString().slice(0, 10) : void 0, metrics: { views: Number.isFinite(t.views) ? t.views : void 0, likes: t.likes, shares: t.reposts } })), xe.id);
}
async function linkedinCompany(ctx, slug) {
  const res = await ctx.sc.get("/v1/linkedin/company", { url: `https://www.linkedin.com/company/${slug}` });
  if (!res) return;
  if (res.logo) ctx.found.logos.push({ url: res.logo, source: "linkedin", size: 200 });
  const n = (x2) => String(x2 ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
  if (res.name && n(res.name) === n(ctx.found.brandName) && res.name !== ctx.found.brandName) ctx.found.brandName = ctx.target.brand = res.name;
  const lie = ctx.store.add({
    source: "linkedin",
    kind: "observation",
    title: `LinkedIn ${res.name}: ${fmt(res.followers)} followers, ${fmt(res.employeeCount)} employees on LinkedIn, founded ${res.founded ?? "?"}`,
    url: res.url,
    data: {
      followers: res.followers,
      employees: res.employeeCount,
      size: res.size,
      founded: res.founded,
      hq: res.headquarters,
      industry: res.industry,
      funding: res.funding,
      similarPages: (res.similarPages ?? []).slice(0, 10).map((p) => p.name),
      employeeSample: (res.employees ?? []).slice(0, 6),
      recentPosts: (res.posts ?? []).slice(0, 5).map((p) => ({ date: p.datePublished?.slice(0, 10), text: clip(p.text, 240), url: p.url }))
    }
  });
  addContent(ctx, (res.posts ?? []).map((p) => ({ id: `li:${p.id ?? p.url}`, platform: "linkedin", kind: "post", url: p.url, text: clip(p.text, 600), author: res.name, date: p.datePublished?.slice(0, 10), tags: ["company page"] })), lie.id);
}
function fmt(n) {
  const v = num(n);
  if (!Number.isFinite(v)) return "?";
  if (v >= 1e6) return `${(v / 1e6).toFixed(1)}M`;
  if (v >= 1e4) return `${Math.round(v / 1e3)}K`;
  return v.toLocaleString("en-US");
}
function bestMp4(media) {
  const variants = media?.video_info?.variants ?? [];
  return variants.filter((v) => v.content_type === "video/mp4").sort((a, b) => (b.bitrate ?? 0) - (a.bitrate ?? 0))[0]?.url;
}

// src/sources/tracking.ts
var SIGNATURES = [
  // Ad pixels → paid channels
  { id: "meta_pixel", name: "Meta Pixel", category: "ads_pixel", implies: "paid_meta", patterns: [/connect\.facebook\.net\/[^"']*fbevents\.js/i, /fbq\(\s*['"]init['"]/], idPattern: /fbq\(\s*['"]init['"]\s*,\s*['"](\d{8,20})['"]/g },
  { id: "google_ads", name: "Google Ads conversion tag", category: "ads_pixel", implies: "paid_google", patterns: [/\bAW-\d{9,11}\b/, /googleadservices\.com\/pagead\/conversion/i], idPattern: /\b(AW-\d{9,11})\b/g },
  { id: "tiktok_pixel", name: "TikTok Pixel", category: "ads_pixel", implies: "paid_tiktok", patterns: [/analytics\.tiktok\.com/i, /ttq\.load\(/], idPattern: /ttq\.load\(\s*['"]([A-Z0-9]{10,30})['"]/g },
  { id: "linkedin_insight", name: "LinkedIn Insight Tag", category: "ads_pixel", implies: "paid_linkedin", patterns: [/snap\.licdn\.com\/li\.lms-analytics/i, /_linkedin_partner_id/], idPattern: /_linkedin_partner_id\s*=\s*['"]?(\d{4,12})/g },
  { id: "x_pixel", name: "X (Twitter) Pixel", category: "ads_pixel", implies: "paid_x", patterns: [/static\.ads-twitter\.com\/uwt\.js/i, /twq\(\s*['"](config|init)['"]/], idPattern: /twq\(\s*['"](?:config|init)['"]\s*,\s*['"]([a-z0-9]{4,10})['"]/gi },
  { id: "reddit_pixel", name: "Reddit Pixel", category: "ads_pixel", implies: "paid_reddit", patterns: [/redditstatic\.com\/ads\/pixel\.js/i, /rdt\(\s*['"]init['"]/], idPattern: /rdt\(\s*['"]init['"]\s*,\s*['"]([at]2_[a-z0-9]+)['"]/gi },
  { id: "pinterest_tag", name: "Pinterest Tag", category: "ads_pixel", implies: "paid_pinterest", patterns: [/s\.pinimg\.com\/ct\/core\.js/i, /pintrk\(\s*['"]load['"]/], idPattern: /pintrk\(\s*['"]load['"]\s*,\s*['"](\d{8,16})['"]/g },
  { id: "snap_pixel", name: "Snap Pixel", category: "ads_pixel", implies: "paid_snapchat", patterns: [/sc-static\.net\/scevent\.min\.js/i, /snaptr\(\s*['"]init['"]/] },
  { id: "bing_uet", name: "Microsoft Ads UET", category: "ads_pixel", implies: "paid_microsoft", patterns: [/bat\.bing\.com\/bat\.js/i] },
  { id: "quora_pixel", name: "Quora Pixel", category: "ads_pixel", implies: "paid_quora", patterns: [/a\.quora\.com\/qevents\.js/i] },
  { id: "google_dv360", name: "Google Floodlight / DV360", category: "ads_pixel", implies: "paid_programmatic", patterns: [/fls\.doubleclick\.net/i, /\bDC-\d{6,10}\b/] },
  { id: "apple_search_ads", name: "Apple Search Ads attribution", category: "attribution", implies: "paid_apple", patterns: [/searchads\.apple\.com/i] },
  // Tag managers (we also fetch GTM containers to see pixels hidden inside)
  { id: "gtm", name: "Google Tag Manager", category: "tag_manager", patterns: [/googletagmanager\.com\/gtm\.js/i, /\bGTM-[A-Z0-9]{4,9}\b/], idPattern: /\b(GTM-[A-Z0-9]{4,9})\b/g },
  { id: "segment", name: "Segment", category: "tag_manager", patterns: [/cdn\.segment\.com\/analytics\.js/i, /analytics\.load\(\s*['"][A-Za-z0-9]{20,}/] },
  { id: "rudderstack", name: "RudderStack", category: "tag_manager", patterns: [/cdn\.rudderlabs\.com/i] },
  // Analytics
  { id: "ga4", name: "Google Analytics 4", category: "analytics", patterns: [/googletagmanager\.com\/gtag\/js\?id=G-/i, /gtag\(\s*['"]config['"]\s*,\s*['"]G-/], idPattern: /\b(G-[A-Z0-9]{6,12})\b/g },
  { id: "posthog", name: "PostHog", category: "analytics", patterns: [/posthog\.init\(/, /[a-z]+\.i\.posthog\.com/i, /app\.posthog\.com/i] },
  { id: "amplitude", name: "Amplitude", category: "analytics", patterns: [/cdn\.amplitude\.com/i, /amplitude\.getInstance\(/] },
  { id: "mixpanel", name: "Mixpanel", category: "analytics", patterns: [/cdn\.mxpnl\.com/i, /mixpanel\.init\(/] },
  { id: "hotjar", name: "Hotjar", category: "analytics", patterns: [/static\.hotjar\.com/i] },
  { id: "clarity", name: "Microsoft Clarity", category: "analytics", patterns: [/clarity\.ms\/tag/i] },
  { id: "plausible", name: "Plausible", category: "analytics", patterns: [/plausible\.io\/js/i] },
  { id: "fathom", name: "Fathom", category: "analytics", patterns: [/cdn\.usefathom\.com/i] },
  { id: "heap", name: "Heap", category: "analytics", patterns: [/cdn\.heapanalytics\.com/i] },
  { id: "vercel_analytics", name: "Vercel Analytics", category: "analytics", patterns: [/\/_vercel\/insights/i] },
  // Mobile attribution → app install campaigns
  { id: "appsflyer", name: "AppsFlyer", category: "attribution", implies: "app_install_ads", patterns: [/onelink\.me/i, /appsflyer/i] },
  { id: "branch", name: "Branch", category: "attribution", implies: "app_install_ads", patterns: [/cdn\.branch\.io/i, /\.app\.link\//i] },
  { id: "adjust", name: "Adjust", category: "attribution", implies: "app_install_ads", patterns: [/\badj\.st\//i, /app\.adjust\.com/i] },
  { id: "singular", name: "Singular", category: "attribution", implies: "app_install_ads", patterns: [/sng\.link/i] },
  // Affiliate / referral programs
  { id: "rewardful", name: "Rewardful", category: "affiliate", implies: "affiliate", patterns: [/r\.wdfl\.co/i, /rewardful/i] },
  { id: "firstpromoter", name: "FirstPromoter", category: "affiliate", implies: "affiliate", patterns: [/firstpromoter/i] },
  { id: "partnerstack", name: "PartnerStack", category: "affiliate", implies: "affiliate", patterns: [/partnerstack/i] },
  { id: "tolt", name: "Tolt", category: "affiliate", implies: "affiliate", patterns: [/cdn\.tolt\.io/i] },
  { id: "impact", name: "impact.com", category: "affiliate", implies: "affiliate", patterns: [/impactradius|impact-ad\.|utt\.impactcdn/i] },
  { id: "dub", name: "Dub Partners", category: "affiliate", implies: "affiliate", patterns: [/dubcdn\.com|@dub\/analytics/i] },
  { id: "growsurf", name: "GrowSurf (referrals)", category: "affiliate", implies: "referral", patterns: [/growsurf/i] },
  { id: "viral_loops", name: "Viral Loops (referrals)", category: "affiliate", implies: "referral", patterns: [/viral-loops|viralloops/i] },
  // Email / lifecycle
  { id: "hubspot", name: "HubSpot", category: "email", implies: "lifecycle", patterns: [/js\.hs-scripts\.com|js\.hsforms\.net|js\.hs-analytics\.net/i] },
  { id: "klaviyo", name: "Klaviyo", category: "email", implies: "lifecycle", patterns: [/static\.klaviyo\.com/i] },
  { id: "mailchimp", name: "Mailchimp", category: "email", implies: "lifecycle", patterns: [/chimpstatic\.com|list-manage\.com/i] },
  { id: "customerio", name: "Customer.io", category: "email", implies: "lifecycle", patterns: [/assets\.customer\.io/i] },
  { id: "kit", name: "Kit (ConvertKit)", category: "email", implies: "lifecycle", patterns: [/convertkit\.com|\.ck\.page/i] },
  { id: "beehiiv", name: "beehiiv", category: "email", implies: "newsletter", patterns: [/embeds\.beehiiv\.com|beehiiv\.com\/subscribe/i] },
  { id: "loops", name: "Loops", category: "email", implies: "lifecycle", patterns: [/app\.loops\.so/i] },
  { id: "braze", name: "Braze", category: "email", implies: "lifecycle", patterns: [/js\.appboycdn\.com|sdk\.iad-\d+\.braze\.com/i] },
  { id: "iterable", name: "Iterable", category: "email", implies: "lifecycle", patterns: [/iterable\.com\/api|js\.iterable\.com/i] },
  // Chat
  { id: "intercom", name: "Intercom", category: "chat", patterns: [/widget\.intercom\.io|js\.intercomcdn\.com/i] },
  { id: "crisp", name: "Crisp", category: "chat", patterns: [/client\.crisp\.chat/i] },
  { id: "drift", name: "Drift", category: "chat", implies: "sales_led", patterns: [/js\.driftt\.com/i] },
  { id: "zendesk", name: "Zendesk", category: "chat", patterns: [/static\.zdassets\.com/i] },
  // Visitor identification → outbound / ABM motion
  { id: "rb2b", name: "RB2B", category: "visitor_id", implies: "sales_led", patterns: [/rb2b\.com/i] },
  { id: "warmly", name: "Warmly", category: "visitor_id", implies: "sales_led", patterns: [/warmly\.ai/i] },
  { id: "koala", name: "Koala", category: "visitor_id", implies: "sales_led", patterns: [/getkoala\.com/i] },
  { id: "clearbit", name: "Clearbit Reveal", category: "visitor_id", implies: "sales_led", patterns: [/tag\.clearbitscripts\.com|reveal\.clearbit\.com/i] },
  { id: "6sense", name: "6sense", category: "visitor_id", implies: "sales_led", patterns: [/j\.6sc\.co/i] },
  { id: "demandbase", name: "Demandbase", category: "visitor_id", implies: "sales_led", patterns: [/tag\.demandbase\.com/i] },
  { id: "leadfeeder", name: "Leadfeeder / Dealfront", category: "visitor_id", implies: "sales_led", patterns: [/lftracker|sc\.lfeeder\.com/i] },
  { id: "apollo", name: "Apollo website visitors", category: "visitor_id", implies: "sales_led", patterns: [/assets\.apollo\.io\/micro\/website-tracker/i] },
  // Sales tooling
  { id: "calendly", name: "Calendly", category: "sales", implies: "sales_led", patterns: [/calendly\.com\//i] },
  { id: "calcom", name: "Cal.com", category: "sales", implies: "sales_led", patterns: [/cal\.com\/[a-z0-9-]+/i] },
  { id: "chilipiper", name: "Chili Piper", category: "sales", implies: "sales_led", patterns: [/chilipiper\.com/i] },
  // Experimentation
  { id: "optimizely", name: "Optimizely", category: "experimentation", patterns: [/cdn\.optimizely\.com/i] },
  { id: "vwo", name: "VWO", category: "experimentation", patterns: [/visualwebsiteoptimizer\.com/i] },
  { id: "statsig", name: "Statsig", category: "experimentation", patterns: [/statsig/i] },
  { id: "growthbook", name: "GrowthBook", category: "experimentation", patterns: [/growthbook/i] },
  // Social proof
  { id: "trustpilot", name: "Trustpilot widget", category: "reviews", patterns: [/widget\.trustpilot\.com/i] },
  { id: "g2", name: "G2 badge", category: "reviews", patterns: [/g2\.com\/products|g2crowd/i] },
  { id: "senja", name: "Senja testimonials", category: "reviews", patterns: [/senja\.io/i] },
  { id: "testimonial_to", name: "Testimonial.to", category: "reviews", patterns: [/testimonial\.to/i] },
  { id: "producthunt_badge", name: "Product Hunt badge", category: "reviews", implies: "launches", patterns: [/api\.producthunt\.com\/widgets\/embed-image/i] },
  // Payments
  { id: "stripe", name: "Stripe", category: "payments", patterns: [/js\.stripe\.com/i, /buy\.stripe\.com/i] },
  { id: "paddle", name: "Paddle", category: "payments", patterns: [/cdn\.paddle\.com/i] },
  { id: "lemonsqueezy", name: "Lemon Squeezy", category: "payments", patterns: [/lemonsqueezy\.com/i] },
  { id: "shopify", name: "Shopify", category: "payments", patterns: [/cdn\.shopify\.com/i] },
  // Site builder
  { id: "webflow", name: "Webflow", category: "site_builder", patterns: [/data-wf-site|assets\.website-files\.com|cdn\.prod\.website-files\.com/i] },
  { id: "framer", name: "Framer", category: "site_builder", patterns: [/framerusercontent\.com|framer\.com\/m\//i] },
  { id: "wordpress", name: "WordPress", category: "site_builder", patterns: [/\/wp-content\//i] },
  { id: "nextjs", name: "Next.js", category: "site_builder", patterns: [/\/_next\/static\//i] },
  { id: "wix", name: "Wix", category: "site_builder", patterns: [/static\.wixstatic\.com/i] },
  { id: "squarespace", name: "Squarespace", category: "site_builder", patterns: [/static1\.squarespace\.com/i] }
];
function detectTags(text, foundIn = "page") {
  const out = [];
  for (const s of SIGNATURES) {
    if (!s.patterns.some((p) => p.test(text))) continue;
    const ids2 = /* @__PURE__ */ new Set();
    if (s.idPattern) {
      for (const m of text.matchAll(s.idPattern)) if (m[1]) ids2.add(m[1]);
    }
    out.push({ id: s.id, name: s.name, category: s.category, implies: s.implies, ids: [...ids2].slice(0, 5), foundIn: [foundIn] });
  }
  return out;
}
function mergeTags(...lists) {
  const by = /* @__PURE__ */ new Map();
  for (const list of lists)
    for (const t of list) {
      const cur = by.get(t.id);
      if (!cur) by.set(t.id, { ...t, ids: [...t.ids], foundIn: [...t.foundIn] });
      else {
        cur.ids = [.../* @__PURE__ */ new Set([...cur.ids, ...t.ids])].slice(0, 5);
        cur.foundIn = [.../* @__PURE__ */ new Set([...cur.foundIn, ...t.foundIn])];
      }
    }
  return [...by.values()];
}

// src/sources/website.ts
var PROOF = [
  /trusted by [^.]{3,60}/i,
  /(?:over|more than|\d[\d,.]*\+?)\s?(?:k|m|million|thousand)?\s?(?:users|customers|teams|companies|creators|founders|downloads|people)[^.]{0,40}/i,
  /as (?:seen|featured) (?:on|in)[^.]{0,80}/i,
  /#1 product of the (?:day|week|month)/i,
  /backed by [^.]{3,60}/i,
  /\d(?:\.\d)?\s?(?:stars?|★)[^.]{0,40}(?:reviews|ratings)/i
];
async function collectWebsite(ctx) {
  const { target, store } = ctx;
  if (!target.url) throw new Error("no website URL for this target");
  const home = await fetchText(target.url);
  if (home.status >= 400) throw new Error(`homepage returned HTTP ${home.status}`);
  const finalUrl = home.finalUrl;
  const finalHost = new URL(finalUrl).hostname.replace(/^www\./, "").toLowerCase();
  if (target.domain && finalHost !== target.domain && !finalHost.endsWith(`.${target.domain}`)) {
    target.aliases = [.../* @__PURE__ */ new Set([...target.aliases ?? [], target.domain])];
    target.domain = finalHost;
    target.url = new URL(finalUrl).origin;
  }
  const facts = pageFacts(home.body, finalUrl);
  const text = visibleText(home.body);
  const titleBrand = facts.title.split(/\s[|–—:-]\s/)[0]?.trim();
  const label = target.domain.split(".")[0];
  const written = `${facts.title} ${facts.siteName ?? ""} ${facts.description} ${text.slice(0, 4e3)}`.match(new RegExp(`(?<![A-Za-z0-9])${label.replace(/[^a-z0-9-]/gi, "")}(?![A-Za-z0-9])`, "i"))?.[0];
  ctx.found.brandName = ctx.found.brandName || facts.siteName || (titleBrand && titleBrand.length <= 30 ? titleBrand : void 0) || (written && /[A-Z]/.test(written) ? written : void 0) || target.brand || brandFromDomain(target.domain);
  target.brand = ctx.found.brandName;
  ctx.found.logos.push(...facts.logos);
  for (const f of facts.jsonLdFounders) ctx.found.founderHints.push({ name: f.name, role: f.role, source: "jsonld", url: finalUrl, linkedin: f.url?.includes("linkedin.com/in/") ? f.url : void 0 });
  for (const f of extractFounderNames(text, ctx.found.brandName)) ctx.found.founderHints.push({ ...f, source: "website_text", url: finalUrl });
  const allLinks = [...facts.links, ...facts.sameAs];
  const scripted = linksInScripts(home.body);
  ctx.found.socials = { ...extractSocials(scripted), ...extractSocials(allLinks), ...ctx.found.socials };
  ctx.found.people = [.../* @__PURE__ */ new Set([...ctx.found.people, ...extractPeople(allLinks)])];
  const apps = extractAppIds([...allLinks, ...scripted]);
  ctx.found.appStoreIds = [.../* @__PURE__ */ new Set([...ctx.found.appStoreIds, ...apps.apple])];
  ctx.found.playIds = [.../* @__PURE__ */ new Set([...ctx.found.playIds, ...apps.play])];
  store.add({
    source: "website",
    kind: "observation",
    title: `Homepage positioning: "${clip(facts.h1[0] || facts.title, 120)}"`,
    url: finalUrl,
    data: {
      title: facts.title,
      metaDescription: facts.description,
      h1: facts.h1,
      h2: facts.h2,
      ctas: facts.ctas,
      lang: facts.lang,
      wordCount: facts.wordCount,
      socialProof: PROOF.map((re) => text.match(re)?.[0]).filter(Boolean).map((s) => clip(s, 120)),
      rating: facts.rating,
      jsonLdTypes: facts.jsonLdTypes
    }
  });
  store.add({
    source: "website",
    kind: "observation",
    title: `Linked channels: ${Object.keys(ctx.found.socials).join(", ") || "none found"}`,
    url: finalUrl,
    data: { socials: ctx.found.socials, people: ctx.found.people, appStoreIds: ctx.found.appStoreIds, playIds: ctx.found.playIds }
  });
  const utms = extractUtms(facts.links);
  if (utms.length)
    store.add({ source: "website", kind: "observation", title: `${utms.length} tagged links (utm/ref) on homepage`, url: finalUrl, data: utms });
  let tags = detectTags(home.body);
  const gtmIds = tags.find((t) => t.id === "gtm")?.ids ?? [];
  const containers = await Promise.allSettled(
    gtmIds.slice(0, 2).map(async (id) => {
      const r = await fetchText(`https://www.googletagmanager.com/gtm.js?id=${id}`, { timeoutMs: 12e3 });
      return r.status === 200 ? detectTags(r.body, id).filter((t) => t.id !== "gtm") : [];
    })
  );
  tags = mergeTags(tags, ...containers.flatMap((c) => c.status === "fulfilled" ? [c.value] : []));
  addTracking(ctx, tags, finalUrl, gtmIds);
  const keyPages = pickKeyPages(finalUrl, facts.links);
  store.add({ source: "website", kind: "observation", title: `Key pages found: ${Object.keys(keyPages).join(", ") || "none"}`, url: finalUrl, data: keyPages });
  const wanted = ["pricing", "about", "affiliate", "demo"].filter((k) => keyPages[k]);
  const pages = await Promise.allSettled(wanted.map((k) => fetchText(keyPages[k], { timeoutMs: 12e3 })));
  let pricingText = /pricing|plans/i.test(finalUrl) ? text : "";
  pages.forEach((p, i) => {
    const kind = wanted[i];
    if (p.status !== "fulfilled" || p.value.status >= 400) return;
    const html = p.value.body;
    const pf = pageFacts(html, p.value.finalUrl);
    const body = visibleText(html);
    if (kind === "pricing") pricingText = body;
    if (kind === "about") {
      ctx.found.people = [.../* @__PURE__ */ new Set([...ctx.found.people, ...extractPeople(pf.links)])];
      for (const f of pf.jsonLdFounders) ctx.found.founderHints.push({ name: f.name, role: f.role, source: "jsonld", url: p.value.finalUrl });
      for (const f of extractFounderNames(body, ctx.found.brandName)) ctx.found.founderHints.push({ ...f, source: "website_text", url: p.value.finalUrl });
      store.add({ source: "website", kind: "observation", title: "About/team page", url: p.value.finalUrl, data: { h1: pf.h1, h2: pf.h2, excerpt: clip(body, 1200), linkedinPeople: extractPeople(pf.links) } });
    }
    if (kind === "affiliate")
      store.add({ source: "website", kind: "observation", title: "Affiliate / partner program page exists", url: p.value.finalUrl, data: { h1: pf.h1, h2: pf.h2, excerpt: clip(body, 800), commission: body.match(/\d{1,2}\s?%[^.]{0,60}(?:commission|recurring|lifetime|revenue)/i)?.[0] } });
    if (kind === "demo")
      store.add({ source: "website", kind: "observation", title: "Demo / contact-sales page exists", url: p.value.finalUrl, data: { h1: pf.h1, ctas: pf.ctas } });
  });
  const pricing = pricingSignals(pricingText || text);
  store.add({
    source: "website",
    kind: "derivation",
    title: `Monetization: ${describePricing(pricing)}`,
    url: keyPages.pricing ?? finalUrl,
    data: { ...pricing, pricingPageFound: Boolean(keyPages.pricing) }
  });
}
function addTracking(ctx, tags, url, gtmIds) {
  const pixels = tags.filter((t) => t.category === "ads_pixel" || t.category === "attribution");
  ctx.store.add({
    source: "tracking",
    kind: "observation",
    title: pixels.length ? `Ad/attribution pixels: ${pixels.map((p) => p.name).join(", ")}` : "No ad pixels detected on homepage (or loaded server-side)",
    url,
    data: { pixels, gtmContainersScanned: gtmIds.slice(0, 2) }
  });
  const rest = tags.filter((t) => !pixels.includes(t));
  if (rest.length) {
    const byCat = {};
    for (const t of rest) (byCat[t.category] ??= []).push(t.name + (t.ids.length ? ` (${t.ids.join(", ")})` : ""));
    ctx.store.add({ source: "tracking", kind: "observation", title: `Marketing stack: ${rest.map((t) => t.name).join(", ")}`, url, data: { byCategory: byCat, tags: rest } });
  }
}
function describePricing(p) {
  const bits = [];
  if (p.freePlan) bits.push("free plan");
  if (p.freeTrial) bits.push(p.trialDays ? `${p.trialDays}-day trial` : "free trial");
  if (p.prices.length) bits.push(`prices ${p.prices.slice(0, 4).join(", ")}`);
  if (p.perSeat) bits.push("per seat");
  if (p.usageBased) bits.push("usage/credits");
  if (p.lifetimeDeal) bits.push("lifetime deal");
  if (p.contactSales) bits.push("sales-assisted tier");
  return bits.join(" \xB7 ") || "no public pricing found";
}

// src/report/markdown.ts
var LABEL = {
  paid_meta: "Paid \xB7 Meta",
  paid_google: "Paid \xB7 Google",
  paid_linkedin: "Paid \xB7 LinkedIn",
  paid_reddit: "Paid \xB7 Reddit",
  paid_tiktok: "Paid \xB7 TikTok",
  paid_apple: "Paid \xB7 Apple Search Ads",
  organic_tiktok: "Organic \xB7 TikTok",
  organic_instagram: "Organic \xB7 Instagram",
  organic_youtube: "Organic \xB7 YouTube",
  organic_x: "Organic \xB7 X",
  organic_linkedin: "Organic \xB7 LinkedIn page",
  seo: "SEO",
  geo: "AI search (GEO)",
  founder_led: "Founder-led",
  reddit_marketing: "Reddit marketing",
  community: "Community",
  launches: "Launches (HN / PH)",
  app_store: "App stores",
  lifecycle: "Lifecycle / email",
  affiliate: "Affiliate / referral",
  sales_led: "Sales-led motion"
};
var DOTS = ["\u25CB\u25CB\u25CB", "\u25CF\u25CB\u25CB", "\u25CF\u25CF\u25CB", "\u25CF\u25CF\u25CF"];
function channelLabel(c) {
  return LABEL[c] ?? c;
}
function scorecardTable(card) {
  const rows = card.filter((c) => c.status !== "unknown" || c.strength > 0);
  return [
    "| Channel | Status | Strength | What we saw | Evidence |",
    "|---|---|---|---|---|",
    ...rows.map((c) => `| ${channelLabel(c.channel)} | ${c.status} | ${DOTS[c.strength]} | ${esc(c.signal)} | ${c.evidence.map((e) => `[${e}]`).join(" ")} |`)
  ].join("\n");
}
function evidenceAppendix(bundle) {
  return [
    "## Evidence",
    "",
    ...bundle.evidence.map((e) => `- **[${e.id}]** ${e.kind === "derivation" ? "_(derived)_ " : ""}${esc(e.title)}${e.url ? ` \u2014 <${e.url}>` : ""}`)
  ].join("\n");
}
function unknownsSection(bundle) {
  if (!bundle.unknowns.length) return "";
  return ["## Unknowns & how to check", "", ...bundle.unknowns.map((u) => `- **${channelLabel(String(u.channel))}**: ${esc(u.reason)}${u.manualCheck ? ` \u2192 <${u.manualCheck}>` : ""}`)].join("\n");
}
function renderMarkdown(bundle, opts = {}) {
  const header = `<sub>Generated by [reverse-engineer-marketing](https://github.com/dansugc/reverse-engineer-marketing), free and open source by [DansUGC](https://dansugc.com/?utm_source=rem&utm_medium=report&utm_campaign=reverse-engineer-marketing) (real-creator UGC for your ads) v${bundle.tool.version} \xB7 harness v${bundle.harness.version} (${bundle.harness.sha}) \xB7 ${bundle.generatedAt.slice(0, 10)}${bundle.credits.scrapecreators != null ? ` \xB7 ${bundle.credits.scrapecreators} Scrape Creators credits` : ""}</sub>`;
  if (opts.narrative) return [opts.narrative.trim(), "", "---", "", evidenceAppendix(bundle), "", header, ""].join("\n");
  const top = engines(bundle.scorecard);
  const ev = (src) => bundle.evidence.filter((e) => e.source === src);
  const section = (title, sources) => {
    const items = sources.flatMap(ev);
    if (!items.length) return "";
    return [`## ${title}`, "", ...items.map((e) => `### ${esc(e.title)} [${e.id}]

${e.url ? `<${e.url}>

` : ""}${details(e.data)}`)].join("\n");
  };
  return [
    `# How ${bundle.brand} gets customers`,
    "",
    header,
    "",
    top.length ? `**Likely engines:** ${top.map((c) => `${channelLabel(c.channel)} (${c.signal})`).join(" \xB7 ")}` : "**Likely engines:** not enough evidence \u2014 see unknowns.",
    "",
    "> Raw evidence report (no AI). Run with `ANTHROPIC_API_KEY` set for the written strategy, or connect the MCP server and let your agent write it.",
    "",
    "## Channel scorecard",
    "",
    scorecardTable(bundle.scorecard),
    "",
    section("Website, offer & funnel", ["website", "tracking"]),
    section("Paid", ["meta_ads", "google_ads", "linkedin_ads", "apple_ads", "reddit_ads"]),
    section("Organic social", ["tiktok", "instagram", "youtube", "x", "linkedin", "threads"]),
    section("SEO & AI search", ["seo"]),
    section("Founders & people", ["founders", "wikidata"]),
    section("Community & launches", ["reddit", "hackernews", "producthunt"]),
    section("Apps", ["appstore"]),
    section("Positioning over time", ["wayback"]),
    unknownsSection(bundle),
    ""
  ].filter((s) => s !== "").join("\n\n");
}
function details(data) {
  const json = JSON.stringify(data, null, 2);
  const body = json.length > 6e3 ? `${json.slice(0, 6e3)}
\u2026` : json;
  return `<details><summary>data</summary>

\`\`\`json
${body}
\`\`\`

</details>`;
}
function esc(s) {
  return s.replace(/\|/g, "\\|").replace(/\n/g, " ");
}

// src/report/validate.ts
var REQUIRED = ["TL;DR", "Channel scorecard", "The engine", "Paid", "Organic social", "SEO", "Founders", "Reddit", "Funnel", "Steal this playbook", "Unknowns"];
function validateReport(markdown, bundle) {
  const ids2 = new Set(bundle.evidence.map((e) => e.id));
  const cited = [...markdown.matchAll(/\[(E\d+(?:\s*,\s*E\d+)*)\]/g)].flatMap((m) => m[1].split(/\s*,\s*/));
  const dangling = [...new Set(cited.filter((c) => !ids2.has(c)))];
  const headings = [...markdown.matchAll(/^#{1,3}\s+(.+)$/gm)].map((m) => m[1].toLowerCase());
  const missing = REQUIRED.filter((r) => !headings.some((h) => h.includes(r.toLowerCase())));
  const playbook = sectionBody(markdown, "steal this playbook");
  const steps = playbook.split("\n").filter((l) => /^\s*\d+\./.test(l));
  const groundedSteps = steps.filter((l) => /\[E\d+/.test(l));
  const tldr = sectionBody(markdown, "tl;dr").split("\n").filter((l) => /^\s*[-*]/.test(l));
  const groundedTldr = tldr.filter((l) => /\[E\d+/.test(l));
  const money = [...markdown.matchAll(/\$\s?\d[\d,.]*\s?(?:k|m)?\s*(?:\/\s?(?:mo|month|day))?\s*(?:in|of)?\s*(?:ad )?spend/gi)].map((m) => m[0]);
  const checks = [
    { name: "citations resolve", ok: dangling.length === 0, detail: dangling.length ? `unknown ids: ${dangling.join(", ")}` : `${cited.length} citations` },
    { name: "required sections", ok: missing.length === 0, detail: missing.length ? `missing: ${missing.join(", ")}` : "all present" },
    { name: "playbook grounded", ok: steps.length >= 5 && groundedSteps.length >= Math.ceil(steps.length * 0.8), detail: `${groundedSteps.length}/${steps.length} steps cite evidence` },
    { name: "tl;dr grounded", ok: tldr.length >= 3 && groundedTldr.length === tldr.length, detail: `${groundedTldr.length}/${tldr.length} bullets cite evidence` },
    { name: "no invented spend", ok: money.length === 0, detail: money.length ? `spend figures: ${money.join("; ")}` : "none" },
    { name: "unknowns reported", ok: bundle.unknowns.length === 0 || /unknowns/i.test(headings.join(" ")), detail: `${bundle.unknowns.length} unknowns in bundle` }
  ];
  const passed = checks.filter((c) => c.ok).length;
  return { ok: passed === checks.length, score: Math.round(passed / checks.length * 100) / 100, checks };
}
function sectionBody(md, heading) {
  const lines = md.split("\n");
  const start = lines.findIndex((l) => /^#{1,3}\s/.test(l) && l.toLowerCase().includes(heading));
  if (start < 0) return "";
  const end = lines.findIndex((l, i) => i > start && /^#{1,2}\s/.test(l));
  return lines.slice(start + 1, end < 0 ? void 0 : end).join("\n");
}

// src/index.ts
var AREAS = ["website", "seo", "history", "apps", "paid", "social", "founders", "community"];
var RUN_LABELS = {
  website: ["website"],
  seo: ["seo"],
  history: ["wayback"],
  apps: ["appstore", "apple_ads", "hackernews"],
  paid: ["paid"],
  social: ["social"],
  founders: ["founders"],
  community: ["community"]
};
var VERSION = "0.1.0";
async function reverseEngineer(input, opts = {}) {
  const accountsOnly = !String(input ?? "").trim() && Object.values(opts.handles ?? {}).some(Boolean);
  const target = accountsOnly ? { input: "", kind: "accounts", brand: opts.brandName?.trim() || String(Object.values(opts.handles ?? {}).find(Boolean)) } : parseTarget(input);
  const store = new EvidenceStore();
  const sc = opts.maxCredits === 0 ? null : scrapeCreatorsFromEnv(opts.maxCredits ?? Number(process.env.REM_MAX_CREDITS ?? 50));
  const log = opts.log ?? (() => {
  });
  const givenName = opts.brandName?.trim() || void 0;
  if (givenName) target.brand = givenName;
  const ctx = { target, store, sc, log, content: [], found: { socials: { ...opts.handles }, people: [], appStoreIds: [], playIds: [], logos: [], founderHints: [], brandName: givenName } };
  const want = (a) => !opts.only?.length || opts.only.includes(a);
  const stage = opts.onStage ?? (() => {
  });
  const timed = async (name, labels, fn) => {
    stage(name, "start");
    const before = store.runs.length;
    await fn();
    const failed = store.runs.slice(before).filter((r) => r.status === "error" && labels.includes(r.source));
    stage(name, failed.length ? "error" : "done", failed.map((f) => f.reason).join("; ") || void 0);
  };
  if (target.kind === "app_store" || target.kind === "play_store") {
    log("\u2192 app store");
    await timed("apps", ["appstore"], () => runSource(ctx, "appstore", collectAppStore));
  }
  if (target.url) {
    log(`\u2192 website ${target.url}`);
    await timed("website", ["website"], () => runSource(ctx, "website", collectWebsite));
  } else skip(ctx, "website", target.kind === "accounts" ? "no website given, only accounts" : "no website found for this app");
  const jobs = [
    ["seo", "seo", () => runSource(ctx, "seo", collectSeo)],
    ["history", "wayback", () => runSource(ctx, "wayback", collectWayback)],
    ["apps", "appstore + apple search ads + hacker news", async () => {
      if (target.kind === "website") await runSource(ctx, "appstore", collectAppStore);
      await Promise.all([runSource(ctx, "apple_ads", collectAppleAds), runSource(ctx, "hackernews", collectHackerNews)]);
    }],
    ["paid", "ad libraries", () => runSource(ctx, "paid", collectPaid)],
    ["social", "social accounts", () => runSource(ctx, "social", collectSocial)],
    ["founders", "founders", () => runSource(ctx, "founders", collectFounders)],
    ["community", "community", () => runSource(ctx, "community", collectCommunity)]
  ];
  await Promise.all(
    jobs.filter(([a]) => want(a) && (target.url || target.kind === "accounts" && ["paid", "social", "founders", "community"].includes(a))).map(([area, label, fn]) => {
      log(`\u2192 ${label}`);
      return timed(area, RUN_LABELS[area], fn);
    })
  );
  const harness = loadHarness();
  const logos = rankLogos(ctx.found.logos, target.domain);
  return {
    tool: { name: "reverse-engineer-marketing", version: VERSION },
    harness: { version: harness.version, sha: harness.sha },
    target,
    generatedAt: (/* @__PURE__ */ new Date()).toISOString(),
    brand: ctx.found.brandName ?? target.brand ?? target.domain ?? input,
    discovered: ctx.found,
    scorecard: scorecard(store),
    evidence: store.items,
    unknowns: store.unknowns,
    sources: store.runs,
    credits: { scrapecreators: sc ? sc.spent : null, usd: sc ? Math.round(sc.costUsd * 1e6) / 1e6 : null, via: sc ? sc.via : null },
    content: ctx.content,
    identity: {
      logo: logos[0]?.url,
      logos,
      founders: store.bySource("founders")[0]?.data ?? mergeFounders(ctx.found.founderHints)
    }
  };
}

// src/report/diff.ts
function metric(b, source, titleStart, key2) {
  const e = b.evidence.find((x2) => x2.source === source && (!titleStart || x2.title.startsWith(titleStart)));
  const v = e?.data?.[key2];
  const n = typeof v === "string" ? Number(v.replace(/,/g, "")) : Number(v);
  return Number.isFinite(n) ? n : null;
}
var METRICS = [
  ["Meta ads in library", "meta_ads", null, "totalInLibrary"],
  ["Meta ads live now", "meta_ads", null, "activeNow"],
  ["Meta ads launched in last 30d", "meta_ads", null, "launchedLast30d"],
  ["Google ads (estimate)", "google_ads", null, "estimate"],
  ["Apple Search Ads (EU, last year)", "apple_ads", "Apple Search Ads: ", "totalAdsLastYear"],
  ["TikTok followers", "tiktok", null, "followers"],
  ["TikTok posts / week", "tiktok", null, "postsPerWeek"],
  ["Instagram followers", "instagram", null, "followers"],
  ["X followers", "x", null, "followers"],
  ["YouTube subscribers", "youtube", null, "subscribers"],
  ["LinkedIn followers", "linkedin", null, "followers"],
  ["Indexed URLs (sitemap)", "seo", "Sitemap", "totalUrls"],
  ["Content updates (90d)", "seo", "Sitemap", "blogPostsLast90d"],
  ["App Store ratings", "appstore", "App Store", "ratingCount"]
];
function diffRuns(a, b) {
  const [older, newer] = a.generatedAt <= b.generatedAt ? [a, b] : [b, a];
  const metrics = METRICS.map(([name, src, title, key2]) => {
    const before = metric(older, src, title, key2);
    const after = metric(newer, src, title, key2);
    return { name, before, after, delta: before != null && after != null ? Math.round((after - before) * 100) / 100 : null };
  }).filter((m) => m.before != null || m.after != null);
  const card = (x2) => Object.fromEntries(x2.scorecard.map((c) => [c.channel, `${c.status} ${c.strength}/3`]));
  const ca = card(older);
  const cb = card(newer);
  const channels = Object.keys({ ...ca, ...cb }).filter((k) => ca[k] !== cb[k]).map((k) => ({ channel: channelLabel(k), before: ca[k] ?? "\u2014", after: cb[k] ?? "\u2014" }));
  const pitch = (x2) => {
    const d2 = x2.evidence.find((e) => e.source === "website" && e.title.startsWith("Homepage positioning"))?.data;
    return d2 ? String(d2.h1?.[0] ?? d2.title ?? "") : void 0;
  };
  const pa = pitch(older);
  const pb = pitch(newer);
  const ids2 = new Set((older.content ?? []).map((c) => c.id));
  const newIds = new Set((newer.content ?? []).map((c) => c.id));
  const platforms = [...new Set([...older.content ?? [], ...newer.content ?? []].map((c) => c.platform))];
  const content = platforms.map((p) => ({
    platform: p,
    added: (newer.content ?? []).filter((c) => c.platform === p && !ids2.has(c.id)).map((c) => ({ title: c.title, text: c.text?.slice(0, 160), url: c.url, date: c.date })),
    removed: (older.content ?? []).filter((c) => c.platform === p && !newIds.has(c.id)).length
  })).filter((x2) => x2.added.length || x2.removed);
  return {
    from: { generatedAt: older.generatedAt, harness: older.harness.sha },
    to: { generatedAt: newer.generatedAt, harness: newer.harness.sha },
    brand: newer.brand,
    metrics,
    channels,
    positioning: pa !== pb ? { before: pa, after: pb } : null,
    content
  };
}
var fmt2 = (n) => n == null ? "\u2014" : n.toLocaleString("en-US");
function renderDiff(d2) {
  const lines = [
    `# What changed at ${d2.brand}`,
    "",
    `${d2.from.generatedAt.slice(0, 10)} \u2192 ${d2.to.generatedAt.slice(0, 10)}`,
    "",
    "## Numbers",
    "",
    "| Metric | Before | After | Change |",
    "|---|---|---|---|",
    ...d2.metrics.map((m) => `| ${m.name} | ${fmt2(m.before)} | ${fmt2(m.after)} | ${m.delta == null ? "\u2014" : `${m.delta > 0 ? "+" : ""}${fmt2(m.delta)}`} |`)
  ];
  if (d2.channels.length) lines.push("", "## Channel changes", "", ...d2.channels.map((c) => `- **${c.channel}**: ${c.before} \u2192 ${c.after}`));
  if (d2.positioning) lines.push("", "## Positioning", "", `- before: "${d2.positioning.before ?? "\u2014"}"`, `- after: "${d2.positioning.after ?? "\u2014"}"`);
  if (d2.content.length) {
    lines.push("", "## New and stopped posts/ads (in the collected samples)");
    for (const c of d2.content) {
      lines.push("", `### ${c.platform}: ${c.added.length} new, ${c.removed} no longer seen`);
      for (const a of c.added.slice(0, 8)) lines.push(`- ${a.date ?? ""} ${a.title ?? a.text ?? ""} \u2014 <${a.url}>`.trim());
    }
  }
  if (lines.length < 10) lines.push("", "_No measurable changes._");
  lines.push("", '_Samples differ between runs; "no longer seen" means not in the newer sample, not necessarily deleted._');
  return lines.join("\n");
}
export {
  AREAS,
  ScrapeCreators,
  VERSION,
  diffRuns,
  extractAppIds,
  extractSocials,
  linksInScripts,
  loadHarness,
  parseTarget,
  renderDiff,
  renderMarkdown,
  reverseEngineer,
  scrapeCreatorsFromEnv,
  validateReport
};
