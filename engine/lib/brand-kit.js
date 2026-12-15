// Brand kit: the per-brand text that used to live in code. Pure (no DB, no brand-context import): the schema of the 16
// stored groups, hand-written validators, and the D10 required-minimum check that says whether a brand is ready.
// Writes reject unknown keys; reads drop them, so a field added and later reverted cannot break the brand. Every text field has a length limit.

export class KitError extends Error {
  constructor(message) { super(message); this.name = 'KitError'; }
}

// The seed's Voice row text, copied from lib/db.js (the Voice row of the brain seed, line 233): importing db.js opens the DB.
export const VOICE_PLACEHOLDER = 'How we talk: length, language, slang, emoji.';

const text = (max, extra = {}) => ({ type: 'text', max, desc: '', example: '', ...extra });
const short = (desc, example, extra) => text(120, { desc, example, ...extra });
const sentence = (desc, example, extra) => text(600, { desc, example, ...extra });
const list = (of, max = 20, extra = {}) => ({ type: 'list', of, max, ...extra });
const obj = (fields) => ({ type: 'obj', fields });
const bool = () => ({ type: 'bool' });

// The top-level folders of engine/public/ that are not a brand's own: a brand's logo folder (look.logo.dir) cannot be one of them.
export const RESERVED_ASSET_DIRS = ['brand', 'fonts', 'fx', 'r16', 'vendor'];
const HEX = /^#[0-9A-F]{6}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const AD_ID = /^$|^\d{6,25}$/;
const IMAGE_FILE = /^$|^[\w.-]+\.(png|jpg|webp)$/;
const font = () => obj({ family: short('Font family name', 'Fraunces', { pattern: /^[\w .-]+$/ }), file: short('Font file in public/fonts', 'Fraunces-Regular.ttf', { pattern: /^[\w.-]+\.(ttf|otf|woff2?)$/ }) });

export const SCHEMA = {
  market: {
    country: short('ISO-3166 alpha-2 country code', 'US', { required: true, pattern: /^[A-Z]{2}$/ }),
    country_name: short('Country name with its article', 'the United States', { required: true }),
    place: short('City, or empty', 'San Francisco'),
    currency: short('ISO-4217 currency code', 'USD', { required: true, check: 'currency' }),
    locale: short('Locale for numbers and dates', 'en-US', { required: true, check: 'locale' }),
    language: short('BCP-47 language of the posts', 'en', { required: true, check: 'locale' }),
  },
  identity: {
    full_name: short('Full brand name', 'Signal Daily'),
    name_forms: list(short('A way the name is written', 'Signal'), 8),
    name_tails: list(short('A sign-off that written after the name still spells it', 'daily', { pattern: /^[a-z0-9]{1,20}$/ }), 8),
    name_play: short('Wordplay on the name', 'Signal over noise'),
    end_card: short('Text on the closing card', 'Signal Daily: AI news, sourced'),
    codes: list(short('A promo or campaign code', 'SIGNAL'), 8),
    everyday_name: short('The name as people say it every day', 'Signal'),
    site: short('The brand site, without https://', 'signal.example'),
    default_tags: list(short('A hashtag on every post', '#SignalDaily'), 6),
    mascot: obj({
      name: short('Mascot name', 'Sig'),
      look: sentence('Mascot look', 'A small blue robot with a radio antenna'),
      sheet: short('Reference sheet file name (empty: none)', 'sig-sheet.png', { pattern: /^$|^[\w.-]+\.(png|jpg|webp)$/ }),
      in_book: bool(),
      shot_look: sentence('How a shot prompt names the mascot', 'the Signal robot, on-model from its reference sheet'),
      draw: text(1200, { desc: 'How a picture prompt draws the mascot', example: 'The character is Sig, a small blue robot with a radio antenna.' }),
      motion: sentence('How the mascot moves in a video shot', 'Sig moves like a flat drawing; the background stays realistic.'),
      sheet_role: sentence('What the attached reference sheet is, with {n} for its number', 'Attached image {n} is the reference sheet of Sig.'),
    }),
    pronounce: list(obj({ word: short('A word the voice says wrongly', 'SIGNAL', { required: true }), say: short('How to say it', 'signal', { required: true }) }), 20),
  },
  words: {
    category: short('What the brand is, in a few words', 'AI news account', { required: true }),
    domain: short('The field it works in', 'artificial intelligence'),
    descriptor: sentence('One-line description', 'A daily account that explains the three AI stories that matter'),
    pitch_kb: sentence('Pitch used in knowledge-base picks', 'Calm daily AI news with sources linked'),
    peers: short('Peer brands people compare it with', 'other AI newsletters'),
    competitor: short('Main competitor', 'a big AI newsletter'),
    competitors: short('Other competitors', 'AI Twitter threads, podcasts'),
    consumer_line: sentence('How the audience is addressed', 'Stay ahead of AI without the hype'),
    ad_search: short('Words that find fitting winning ads in the library; empty: the category and "sign up"', 'AI news newsletter subscribe'),
    own_words: list(short('A word the brand owns, so a remix using it is not a copy', 'signal'), 40),
    common_caps: list(short('A common word of the brand domain that is wrong with a capital mid-sentence', 'newsletter'), 80),
    competitor_names: list(short('A competitor ad copy must not name, any case; a space also matches no space', 'big ai news'), 40),
    competitor_codes: list(short('A competitor or code word matched in this exact case', 'GPT'), 10),
    example_style: short('Example under the Style direction box (after "e.g. "); empty: a neutral one', 'warm real photo, our colours, shot on a phone at night'),
    example_copy: short('Example under the Copy direction box; empty: a neutral one', 'say the $10 voucher; or our words exactly'),
    example_strategy: short('Example under the Strategy direction box; empty: a neutral one', 'new readers who cannot decide, sell the digest, BOFU'),
    example_brief: sentence('Example under the brief box of Hooks (placeholder, used as written); empty: one made from the strategy example', 'Next ad: new readers who cannot decide. One voucher test at most.'),
    panel_who: short('Who the Gate 2 panel is, one word before "panel" in the glossary; empty: just "panel"', 'reader'),
    panel_note: short('Where the Gate 2 panel members come from, one sentence on the panel page; empty: a neutral one', 'Readers from our newsletter.'),
    claim_patterns: list({ type: 'obj', fields: {
      pattern: short('A claim the Offer section does not verify, as a regular expression (case-insensitive)', '\\bfastest\\b', { check: 'regex' }),
      label: short('What it claims, as the warning says it', 'a speed'),
    } }, 20),
  },
  offer: {
    verified_features: list({ type: 'obj', fields: {
      text: sentence('A claim the brand can make', 'Three AI stories a day, sources linked'),
      checked: short('Date it was last checked, YYYY-MM-DD', '2026-11-18', { pattern: /^\d{4}-\d{2}-\d{2}$/ }),
    } }, 20),
    vouchers: { type: 'obj', fields: {
      amounts: { type: 'list', of: { type: 'number', min: 0, max: 10000 }, max: 5 },
      terms: sentence('Voucher terms', 'One per new subscriber'),
    } },
  },
  audience: {
    primary: sentence('Main audience', 'Product managers who follow AI'),
    segments: list(sentence('An audience segment', 'Founders building on AI APIs')),
    not_for: list(sentence('Who it is not for', 'People who want research papers')),
    // the segment the brand's test aims at, from its approved Profile stage (lib/stage-handoff.js); the prompts name it
    focus: sentence('The segment the current test aims at', 'Founders building on AI APIs, who lose a day a week to news'),
  },
  content: {
    territories: list({ type: 'obj', fields: {
      key: short('Territory key', 'launches'),
      label: short('Territory label', 'Model launches'),
      hint: sentence('What goes in it', 'New models and what they change'),
      short: short('A short label for charts, or empty', 'Launches'),
    } }, 20),
    native_share: { type: 'number', min: 0, max: 1, default: 0.9 },
    watch_terms: list(short('A TikTok search term the trend radar watches, 2-60 characters', 'desk setup', { min: 2, max: 60 }), 10, { default: [] }),
    // 3 Dec 2026: TikTok accounts the radar follows (their latest videos each scan), added by a person, never by themselves.
    watch_accounts: list(short('A TikTok @handle the trend radar follows, without @', 'deskcreator', { pattern: /^[\w.]{2,30}$/ }), 10, { default: [] }),
    daily_options: { type: 'number', min: 0, max: 5, default: 0 },   // carousels in the daily set; 0 is no daily set. Readers use Math.round.
  },
  goal: {
    primary: sentence('Main goal', 'Grow the newsletter list'),
    kpis: list(short('A measure of success', 'Newsletter sign-ups'), 6),
    // The month's target; {} is no goal. A missing goal row reads target {}; a stored goal row without a target reads an object of
    // empty values, so callers test target.metric for "no goal". An empty number (0) under a field's minimum (here value, ads.days)
    // means "not set": readers refuse with a sentence naming the kit field.
    target: { ...obj({
      // the same keys as lib/goal-metrics.js METRICS (test/goal-metrics.test.js)
      metric: { type: 'enum', values: ['downloads', 'signups', 'store_visits', 'vouchers', 'followers', 'link_taps', 'views', 'mentions', 'pull_through', 'custom'] },
      label: short('What the target counts, on the cards', 'Signal downloads'),
      room: short('What the target counts, in the room', 'Signal app downloads'),
      unit: short('The unit after the number', 'downloads'),
      value: { type: 'number', min: 1, max: 1e7 },
      from: short('First day, YYYY-MM-DD', '2026-11-01', { pattern: DAY }),
      until: short('Last day, YYYY-MM-DD', '2026-11-30', { pattern: DAY }),
    }), default: {} },
  },
  capabilities: {
    vouchers: bool(), tracked_links: bool(), downloads: bool(), drops: bool(), app_store: bool(), analytics: bool(),
  },
  people: {
    approvers: list(short('Who approves posts', 'Alex'), 6),
    team_size: { type: 'number', min: 1, max: 50 },
  },
  links: {
    site: short('Website', 'https://signal.example'),
    drop_page: short('Drop page', 'https://signal.example/drop'),
    utm_param: short('UTM parameter', 'utm_source'),
    target: text(300, { desc: 'Where a tracked link without its own address goes, with {code} once', example: 'https://signal.example/l?c={code}', pattern: /^https:\/\/[^\s]+$/, check: 'code' }),
  },
  store: {
    app_store_url: short('App store URL', 'https://apps.apple.com/app/signal'),
    ct_code: short('Campaign token', 'signal'),
    app_id: short('App Store app id', '1234567890', { pattern: /^$|^\d{6,12}$/ }),
    country: short('App Store country, lower case', 'us', { pattern: /^$|^[a-z]{2}$/ }),
    lang: short('App Store page language', 'en-US', { pattern: /^$|^[a-z]{2}-[A-Z]{2}$/ }),
  },
  ads: {
    formats: list(short('An ad format', 'story')),
    advertisers: list(obj({ id: short('TikTok advertiser id', '1234567890123456789', { pattern: /^\d{6,25}$/ }), name: short('Ad account name', 'Signal Ads') }), 6),
    bc: short('TikTok Business Center id', '1234567890123456789', { pattern: AD_ID }),
    app: short('TikTok app id', '1234567890123456789', { pattern: AD_ID }),
    geo_ids: list(short('A TikTok location id', '6252001', { pattern: /^\d{1,12}$/ }), 20),
    identities: list(obj({ handle: short('TikTok @handle, without @', 'signaldaily', { pattern: /^[\w.]{2,30}$/ }), id: short('Its identity id', 'a1b2c3d4-0000-0000-0000-000000000000') }), 10),
    min_daily: { type: 'number', min: 0, max: 1e6 },
    daily: { type: 'number', min: 0, max: 1e6 },
    days: { type: 'number', min: 1, max: 90 },
    cap: { type: 'number', min: 0, max: 1e7 },
    landing: sentence('What the traffic objective links to', 'tracked link: signal.example/l?c=…'),
  },
  look: {
    colours: list(obj({
      name: short('Colour name', 'blue'),
      hex: short('Colour as #RRGGBB, upper case', '#1F6FEB', { pattern: HEX }),
      role: { type: 'enum', values: ['ground', 'structure', 'impulse', 'lift', 'accent'] },
      note: short('What it is for, in the kit text', 'the ground'),
      look: short('How a picture prompt names it', 'warm cream'),
    }), 16, { default: [] }),
    fonts: obj({ display: font(), reading: font(), reading_bold: font() }),
    logo: obj({
      dir: short('Folder of the logo files under engine/public', 'signal', { pattern: /^[a-z0-9-]+$/, check: 'assetdir' }),
      face: short('Logo file in that folder', 'face.svg', { pattern: /^$|^[\w.-]+\.(svg|png|jpg|webp)$/ }),
      app_icon: short('App icon file in that folder', 'app-icon.png', { pattern: /^$|^[\w.-]+\.(svg|png|jpg|webp)$/ }),
      ink: short('Logo ink colour as #RRGGBB', '#010101', { pattern: HEX }),
      accent: short('Logo accent colour as #RRGGBB', '#FF5087', { pattern: HEX }),
      ratio: { type: 'number', min: 0.1, max: 10 },
      alt: short('Alt text of the logo', 'The Signal logo'),
      noun: short('What the kit text calls the logo', 'mark'),
      shows: sentence('What the logo shows, in the kit text', 'a blue S in a circle'),
      accent_name: short('What the kit text calls the accent colour', 'signal blue'),
    }),
    uploaded: bool(),   // true: the logo and font files come from the brand's upload folder
  },
  book: {
    source: sentence('Where the brand book comes from', 'Signal brand book, printed 1 Jan 2026'),
    pages: obj({ colours: short('Pages on colours', '8-9'), typefaces: short('Pages on typefaces', '10-11'), face: short('Pages on the logo', '5'), name: short('Pages on the name', '2') }),
    chapters: list(obj({ title: short('Chapter title', 'The promise'), pages: short('Its pages', '1, 4'), text: text(800, { desc: 'What the chapter says', example: 'Calm news, sourced.' }) }), 20, { default: [] }),
    name_rule: sentence('How the full name is written', 'one word, lowercase'),
    colour_rule: sentence('What the brand book says about using colours, on the book page', 'Colours carry no meaning of their own.'),
    type_samples: obj({ display: short('Sample line in the display face, on the book page', 'Big news.'), reading: short('Sample line in the reading face, on the book page', 'Small print.') }),
  },
  files: {
    characters: short('Folder of the character files under system/', 'characters', { pattern: /^$|^[a-z0-9-]+$/ }),
  },
  // Rules the hard-rule checker flags on a final (it never forbids): AI-made people, and the brand's own safety lines.
  hard_rules: {
    ai_people: { type: 'enum', values: ['when_asked', 'allowed'], default: 'when_asked' },
    safety: list(sentence('A thing a picture must never show', 'No weapons'), 10, { default: [] }),
    // The brand owner's own rules (lib/rules.js, Dec 2026): what Claude and the generators must never, always or prefer to do.
    // The old safety lines are read into it; safety keeps the "never" lines for pictures, for the checker.
    rules: list(obj({
      id: short('The rule\'s id', 'r1a2b3', { pattern: /^[a-z0-9]{2,12}$/ }),
      text: text(300, { desc: 'The rule, in the owner\'s words', example: 'Never show the logo', min: 1 }),
      kind: { type: 'enum', values: ['never', 'always', 'prefer'] },
      applies_to: { type: 'enum', values: ['all', 'image', 'video', 'copy'] },
      set_by: short('Who set it', 'Ana', { pattern: /^.{0,80}$/ }),
      set_at: short('When it was set, as an ISO time', '2026-12-15T10:00:00.000Z'),
    }), 40, { default: [] }),
    // default: nothing set, the old behaviour; on: the brand allows it; off: the brand does not want it.
    switches: obj({
      logo: { type: 'enum', values: ['default', 'on', 'off'], default: 'default' },
      wordmark: { type: 'enum', values: ['default', 'on', 'off'], default: 'default' },
      mascot: { type: 'enum', values: ['default', 'on', 'off'], default: 'default' },
      ai_people: { type: 'enum', values: ['default', 'on', 'off'], default: 'default' },
    }),
  },
  characters: null, // a list group, set below
};
SCHEMA.characters = { _list: list({ type: 'obj', fields: {
  name: short('Character name', 'Sig'), role: short('Role', 'host'),
  look: sentence('How the character looks', 'The realistic look'),
  tag: short('A short tag after the name in the glossary, or empty', 'real look'),
  image: short('Portrait file in public/r16/img', 'sig.jpg', { pattern: /^$|^[\w.-]+\.(jpg|png|webp)$/ }),
} }) };

export const GROUPS = Object.keys(SCHEMA);

const label = (p) => p || '(value)';

const CURRENCIES = new Set(Intl.supportedValuesOf('currency'));

// drop: unknown object keys are skipped, not rejected (reads); writes stay strict.
function check(spec, value, path, group, drop) {
  const fail = (problem) => { throw new KitError(`kit:${group}: ${label(path)} ${problem}`); };
  switch (spec.type) {
    case 'text': {
      if (typeof value !== 'string') fail('must be text');
      const v = value.trim();
      if (v.length > spec.max) fail(`too long (max ${spec.max})`);
      if (spec.min && v.length < spec.min) fail(`too short (min ${spec.min})`);
      if (spec.required && !v) fail('is required');
      if (v && spec.pattern && !spec.pattern.test(v)) fail('is malformed');
      if (v && spec.check === 'regex') { try { new RegExp(v, 'i'); } catch { fail('is not a valid regular expression'); } }
      if (v && spec.check === 'assetdir' && RESERVED_ASSET_DIRS.includes(v)) fail('is a reserved folder');
      if (v && spec.check === 'code' && v.split('{code}').length !== 2) fail('must hold {code} exactly once');
      if (v && spec.check === 'currency' && !CURRENCIES.has(v)) fail('is not a known currency');
      if (v && spec.check === 'locale') {
        try { if (Intl.getCanonicalLocales(v).length !== 1) fail('is not a locale'); } catch (e) { if (e instanceof KitError) throw e; fail('is not a locale'); }
      }
      return v;
    }
    case 'number':
      if (typeof value !== 'number' || !Number.isFinite(value)) fail('must be a number');
      if (value < spec.min || value > spec.max) fail(`out of range (${spec.min} to ${spec.max})`);
      return value;
    case 'bool':
      if (typeof value !== 'boolean') fail('must be true or false');
      return value;
    case 'enum':
      if (!spec.values.includes(value)) fail(`must be one of ${spec.values.join(', ')}`);
      return value;
    case 'list':
      if (!Array.isArray(value)) fail('must be a list');
      if (value.length > spec.max) fail(`too long (max ${spec.max} items)`);
      return value.map((x, i) => check(spec.of, x, `${path}[${i}]`, group, drop));
    case 'obj': return checkObj(spec.fields, value, path, group, drop);
  }
  throw new KitError(`kit:${group}: ${label(path)} has an unknown spec type`);
}

function checkObj(fields, value, path, group, drop) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new KitError(`kit:${group}: ${label(path)} must be an object`);
  if (!drop) for (const k of Object.keys(value)) {
    if (!Object.hasOwn(fields, k)) throw new KitError(`kit:${group}: ${path ? `${path}.` : ''}${k} unknown`);
  }
  const out = {};
  for (const [k, spec] of Object.entries(fields)) {
    const p = path ? `${path}.${k}` : k;
    if (value[k] === undefined) {
      if (spec.default !== undefined) out[k] = structuredClone(spec.default);
      else if (spec.required) throw new KitError(`kit:${group}: ${p} is required`);
      continue;
    }
    out[k] = check(spec, value[k], p, group, drop);
  }
  return out;
}

export function validateGroup(group, value, { drop = false } = {}) {
  if (!Object.hasOwn(SCHEMA, group)) throw new KitError(`kit:${group}: unknown group`);
  const s = SCHEMA[group];
  if (s._list) return check(s._list, value, '', group, drop);
  return checkObj(s, value, '', group, drop);
}

export function validateKit(kit) {
  if (!kit || typeof kit !== 'object' || Array.isArray(kit)) throw new KitError('kit: must be an object');
  for (const g of Object.keys(kit)) if (!GROUPS.includes(g)) throw new KitError(`kit:${g}: unknown group`);
  const out = {};
  for (const g of GROUPS) if (kit[g] !== undefined) out[g] = validateGroup(g, kit[g]);
  return out;
}

const blank = (v) => typeof v !== 'string' || !v.trim();

// The fields a prompt cannot be built without (SYSTEM, the money and language helpers). Voice and verified features are
// not here: a prompt builds without them, a brand just cannot post (requiredMissing).
export function promptMissing(ctx) {
  const c = ctx || {};
  const miss = [];
  if (blank(c.core?.name)) miss.push('core.name');
  if (blank(c.words?.category)) miss.push('words.category');
  for (const f of ['country', 'currency', 'language']) if (blank(c.market?.[f])) miss.push(`market.${f}`);
  return miss;
}

// Throws a KitError naming the brand and the missing fields. Called before anything is sent to the LLM.
export function needKit(ctx) {
  const miss = promptMissing(ctx);
  if (miss.length) throw new KitError(`brand ${ctx?.core?.id}: kit incomplete, missing ${miss.join(', ')}`);
  return ctx;
}

// The talk thinks on an incomplete kit (10 Dec 2026): the system prompt gets plain words where a field is blank ("this
// brand", "a brand"), never a guess; the missing facts are said to the model in the talk's own prompt (lib/talk.js).
export function softKit(ctx) {
  const c = ctx || {};
  const name = blank(c.core?.name) ? 'this brand' : c.core.name;
  return { ...c, core: { ...(c.core || {}), name }, identity: { ...(c.identity || {}), full_name: blank(c.identity?.full_name) ? name : c.identity.full_name },
    words: { ...(c.words || {}), descriptor: blank(c.words?.descriptor) ? 'brand' : c.words.descriptor }, market: { ...(c.market || {}) } };
}

// D10: the fields a brand needs before it can post. Returns their dotted paths when empty, [] when ready.
export function requiredMissing(ctx) {
  const c = ctx || {};
  const miss = promptMissing(c);
  const voice = c.brain?.voice;
  if (blank(voice) || voice.trim() === VOICE_PLACEHOLDER || voice.includes('___')) miss.push('brain.voice');
  const feats = c.offer?.verified_features;
  if (!Array.isArray(feats) || !feats.some((f) => f && !blank(f.text))) miss.push('offer.verified_features');
  return miss;
}

export function deepFreeze(o) {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    Object.freeze(o);
    for (const v of Object.values(o)) deepFreeze(v);
  }
  return o;
}
