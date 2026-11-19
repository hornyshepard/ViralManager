// Test Brand (section 7.2 of the multi-brand plan): a second brand with every field foreign to brand 1 (Germany, USD,
// garden tools), every capability on so every branch runs with other values. No FeedMe word, euro, Amsterdam or approver
// name of brand 1 may appear here (test/brand1-import.test.js checks it with test/brand1-words.js).
export const TESTBRAND = { slug: 'testbrand', name: 'Test Brand', timezone: 'Europe/Berlin' };

export const TESTBRAND_KIT = {
  market: { country: 'DE', country_name: 'Germany', place: 'Berlin', currency: 'USD', locale: 'de-DE', language: 'de-DE' },
  identity: { full_name: 'testbrand', name_forms: ['Test Brand', 'testbrand'], name_play: '', end_card: '', codes: [],
    everyday_name: 'Test Brand', site: 'testbrand.example', default_tags: ['#TestBrand', '#GardenTips'], pronounce: [{ word: 'testbrand', say: 'test brand' }],
    mascot: { name: '', look: '', sheet: '', in_book: false, shot_look: '', draw: '', motion: '', sheet_role: '' } },
  words: { category: 'garden tools', domain: 'gardening', descriptor: 'a shop for garden tools', pitch_kb: 'a garden tools shop in Berlin',
    peers: 'another garden tools shop', competitor: 'garden shop', competitors: 'garden shops', consumer_line: 'a consumer garden shop in Germany',
    ad_search: 'garden tools spring rake', example_style: 'a real photo of the rake on grass, shot at dawn', example_copy: 'say the five-year guarantee',
    example_strategy: 'weekend gardeners, sell the guarantee, BOFU', competitor_names: ['green thumb', 'spade depot'], competitor_codes: ['OBI'],
    own_words: ['rake', 'spade', 'garden'], common_caps: ['rake', 'spade', 'garden', 'tools'],
    claim_patterns: [{ pattern: '\\bfree shipping', label: 'free shipping' }] },
  offer: {
    verified_features: [{ text: 'Every tool has a five-year guarantee.', checked: '2026-11-18' }],
    vouchers: { amounts: [7, 12], terms: 'one voucher per order' },
  },
  audience: { primary: 'People with a small garden', segments: [], not_for: [] },
  content: {
    territories: [{ key: 'spring', label: 'Spring planting', hint: 'Seeds, soil and first tools', short: 'Spring' }, { key: 'autumn', label: 'Autumn tidy-up', hint: 'Rakes, pruning and storage' }],
    native_share: 0.5,
    daily_options: 3,
  },
  hard_rules: { ai_people: 'when_asked', safety: ['No weapons', 'No real child shown'] },
  goal: { primary: 'downloads', kpis: ['downloads'],
    target: { metric: 'vouchers', label: 'Gutscheine eingelöst', room: 'Test Brand Gutscheine', unit: 'Gutscheine', value: 240, from: '2026-11-01', until: '2026-11-30' } },
  capabilities: { vouchers: true, tracked_links: true, downloads: true, drops: true, app_store: true, analytics: true },
  people: { approvers: ['Tess', 'Theo'], team_size: 2 },
  links: { target: 'https://garden.example/l?c={code}' },
  store: {},
  ads: { formats: ['9:16'], advertisers: [], bc: '', app: '', geo_ids: ['2276'], identities: [], min_daily: 15, daily: 30, days: 5, cap: 300, landing: 'the spring rake page' },
  look: {
    colours: [
      { name: 'moss', hex: '#2F5D3A', role: 'ground', note: 'the ground', look: 'deep moss green' },
      { name: 'bark', hex: '#3B2A1E', role: 'structure', note: 'the structure', look: 'dark bark brown' },
      { name: 'poppy', hex: '#E4572E', role: 'impulse', note: 'the impulse', look: 'bright poppy red' },
      { name: 'linen', hex: '#F4EFE6', role: 'lift', note: 'the lift', look: 'soft linen white' },
      { name: 'sun', hex: '#F2B134', role: 'accent', note: '', look: '' },
    ],
    fonts: { display: { family: 'Fraunces', file: 'Fraunces-Bold.ttf' }, reading: { family: 'Karla', file: 'Karla-Regular.ttf' }, reading_bold: { family: 'Karla', file: 'Karla-Bold.ttf' } },
  },
  book: {},
  files: {},
  characters: [{ name: 'Gus', role: 'host', look: 'A friendly gardener in a straw hat', image: '' }],
};

// Puts Test Brand in the database once (brand row, kit rows, the Voice rule) and runs fn as that brand.
export async function withTestBrand(fn) {
  const { db, one, run } = await import('../../lib/db.js');
  const { withBrand } = await import('../../lib/brand-context.js');
  const { importKit } = await import('../../lib/brand-kit-store.js');
  let b = one('SELECT id, slug, name FROM brands WHERE slug = ?', TESTBRAND.slug);
  if (!b) {
    const id = Number(run('INSERT INTO brands (slug, name, timezone) VALUES (?, ?, ?)', TESTBRAND.slug, TESTBRAND.name, TESTBRAND.timezone).lastInsertRowid);
    b = { id, slug: TESTBRAND.slug, name: TESTBRAND.name };
  }
  importKit(db, b.id, TESTBRAND_KIT, { mode: 'missing' });
  if (!one(`SELECT id FROM brand_rules WHERE brand_id = ? AND section = 'Voice'`, b.id)) {
    run(`INSERT INTO brand_rules (brand_id, position, section, rule) VALUES (?, 0, 'Voice', ?)`, b.id, 'Plain and practical.');
  }
  return withBrand(b, fn);
}
