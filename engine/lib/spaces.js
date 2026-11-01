// The six spaces (rebrand, stage 1, 1 Nov 2026; .claude/board/PLAN-REBRAND.md). Vetto becomes a hub and six spaces,
// each answering one question: Core (who are we?), Lens (what does our audience already see?), Studio (what are we
// making?), Signal (did it work?), Stage (how do we make it bigger?), Atlas (where does it all sit?). The rule, from the
// guide (creative/brand-book/round15/guide.js, chapter 04): a thing belongs to the space whose question it answers; when
// its state changes, it moves on.
//
// Read-only on purpose: nothing here writes, and nothing in the database is renamed, moved or added. Every table has a
// home space (TABLE_SPACE, tested: a new table cannot appear without one), every page has a space (PAGES, tested the
// same way), and a record's "now" space comes from columns that already exist. Dumitru's answers of 1 Nov: concepts are
// Studio (Q4), the umbrella is called "Hub" (Q7), "To post" is Studio until a post is linked (Q6).
//
//   spaceOf(table, row) → { home, now }   home never changes; now is the furthest space its idea has reached
//   threadOf(kind, id)  → one idea across tables: its save, units, productions, posts, "it worked" marks, campaigns, drops
//   pageSpace(path)     → the space of a page ('/radar/12' → 'lens'), or null
//   counts()            → records per space and per table, for /admin/spaces.json
import { one, all, json } from './db.js';
import { saveOf } from './board.js';

export const SPACES = {
  hub: { name: 'Hub', q: 'Everything in one place.', color: '#421DFC' },
  core: { name: 'Core', q: 'Who are we?', color: '#5B4BFF' },
  lens: { name: 'Lens', q: 'What does our audience already see?', color: '#1FC8E8' },
  studio: { name: 'Studio', q: 'What are we making?', color: '#F0559F' },
  signal: { name: 'Signal', q: 'Did it work?', color: '#22B51F' },
  stage: { name: 'Stage', q: 'How do we make it bigger?', color: '#F58A1F' },
  atlas: { name: 'Atlas', q: 'Where does it all sit?', color: '#421DFC', spectrum: true },
};

// Every table, in the space whose question it answers (the plan, §1.3). Hub holds the people, the settings and the
// machine's own logs (generations is the log of every Claude call, whatever it was for).
const BY_SPACE = {
  hub: ['users', 'settings', 'generations', 'spent_builds', 'text_checks', 'demo_videos', 'board_picks'],
  core: ['brand_rules', 'brand_proposals', 'brand_versions', 'precedents', 'precedent_evidence', 'kb_notes', 'taste_reasons', 'overrides'],
  lens: ['radar_items', 'tensions', 'tension_runs', 'brand_comparisons', 'brand_profiles', 'library_pins', 'library_imports'],
  studio: ['board_units', 'board_batches', 'board_angles', 'board_tactics', 'board_days', 'adapt_messages', 'adapt_files', 'remix_sets',
    'productions', 'concepts', 'character_swaps', 'footage', 'picture_jobs', 'method_manifests', 'method_qa', 'method_recipes', 'method_steps'],
  signal: ['manual_posts', 'metric_snapshots', 'piece_results', 'content_worked', 'daily_downloads', 'account_days', 'sprints',
    'campaign_lines', 'variants', 'assets', 'gate_votes', 'panel_members', 'panel_rounds', 'test_rules', 'decisions', 'skill_tests',
    'skill_test_items', 'skill_test_votes', 'paid_ad_days', 'paid_choices'],
  stage: ['campaigns', 'campaign_steps', 'ad_suggestions', 'ad_launches', 'drops', 'reservations'],
  atlas: ['social_accounts', 'tiktok_accounts', 'social_account_picks'],
};
export const TABLE_SPACE = Object.fromEntries(Object.entries(BY_SPACE).flatMap(([s, ts]) => ts.map(t => [t, s])));

// Every page, by its route. A route not listed takes the space of the longest listed route it starts with
// (/productions/:id/file/:n is a file of /productions/:id). Hub also holds the public pages and the machine's own paths.
const PAGES = {
  hub: ['/', '/login', '/account', '/help', '/admin/users', '/admin/doctor', '/admin/spaces.json', '/design', '/legal/privacy',
    '/legal/terms', '/radar/shortcut', '/welcome', '/d/:slug', '/p/:token', '/health', '/search.json', '/files/:name', '/static',
    '/swap-tmp/:name', '/auth/tiktok/start', '/auth/tiktok/callback'],
  core: ['/brand', '/brand/book', '/brand/end-clip', '/brand/method/:id', '/method', '/method/:kind/:id', '/characters', '/characters/:id'],
  lens: ['/radar', '/radar/:id', '/radar/patterns', '/radar/tensions', '/radar/brands', '/radar/brands/:platform/:handle',
    '/radar/brands/compare/:id', '/library', '/radar/download'],
  studio: ['/units', '/ideas', '/ideas/:id', '/units/:id', '/batches', '/batches/:id', '/batches/calendar', '/batches/status',
    '/productions', '/productions/:id', '/footage', '/characters/put', '/characters/swaps/:id', '/concepts/:id', '/to-post', '/posting'], // /posting: the old address of /to-post
  signal: ['/to-post/posted', '/to-post/tonight', '/downloads', '/learnings', '/sprints', '/sprints/new', '/sprints/:id',
    '/sprints/:id/lab', '/variants/:id', '/gates', '/gates/panel', '/skill-tests/:id', '/skill-tests/:id/vote', '/paid'],
  stage: ['/campaigns', '/campaigns/new', '/campaigns/:id', '/drops', '/drops/new', '/units/:id/ad-plan'],
  atlas: ['/to-post/accounts', '/connect', '/account-plans'],
};
const pattern = route => new RegExp(`^${route.replace(/[.]/g, '\\.').replace(/:[a-z]+/gi, '[^/]+')}`);
// The most specific first: a fixed word beats a :param at the same place (/radar/patterns before /radar/:id).
const ROUTES = Object.entries(PAGES).flatMap(([s, rs]) => rs.map(r => ({ r, s, exact: new RegExp(`${pattern(r).source}$`), prefix: new RegExp(`${pattern(r).source}(/|$)`) })))
  .sort((a, b) => b.r.split('/').length - a.r.split('/').length || (a.r.match(/:/g) || []).length - (b.r.match(/:/g) || []).length);

export function pageSpace(path) {
  const p = String(path || '').split(/[?#]/)[0].replace(/\/+$/, '') || '/';
  if (p === '/') return 'hub';
  const hit = ROUTES.find(x => x.exact.test(p)) || ROUTES.filter(x => x.r !== '/').find(x => x.prefix.test(p));
  return hit ? hit.s : null;
}

// ---------------------------------------------------------------- now: how far a record's idea has gone
const RANK = { lens: 1, studio: 2, signal: 3, stage: 4 };
const furthest = list => list.filter(Boolean).sort((a, b) => (RANK[b] || 0) - (RANK[a] || 0))[0] || null;
const columns = table => new Set(all(`PRAGMA table_info(${table})`).map(c => c.name));

// The productions a campaign is built on: campaigns.proof, a JSON list of production ids (the first is the main one).
const inCampaign = id => all('SELECT id, proof FROM campaigns').some(c => json(c.proof, []).map(Number).includes(Number(id)));
const isPosted = p => Boolean(p.tiktok_video_id) || Boolean(one('SELECT 1 FROM manual_posts WHERE production_id = ? LIMIT 1', p.id));

function productionNow(p) {
  if (inCampaign(p.id)) return 'stage';
  return isPosted(p) ? 'signal' : 'studio';
}

function saveNow(r) {
  const made = all('SELECT * FROM productions WHERE radar_item_id = ?', r.id);
  const directed = made.length || r.adapt_status || one('SELECT 1 FROM adapt_messages WHERE radar_item_id = ? LIMIT 1', r.id)
    || one('SELECT 1 FROM remix_sets WHERE radar_item_id = ? LIMIT 1', r.id);
  return furthest(['lens', directed ? 'studio' : null, ...made.map(productionNow)]);
}

function unitNow(u) {
  // board_units.production_id is set by PR 160 when a unit is Posted with its link; older copies lack the column.
  const p = u.production_id ? one('SELECT * FROM productions WHERE id = ?', u.production_id) : null;
  return furthest(['studio', u.status === 'posted' ? 'signal' : null, p ? productionNow(p) : null]);
}

export function spaceOf(table, row = {}) {
  const home = TABLE_SPACE[table] || null;
  if (!home) return { home: null, now: null };
  const now = table === 'radar_items' ? saveNow(row)
    : table === 'productions' ? productionNow(row)
      : table === 'board_units' ? unitNow(row)
        : home;
  return { home, now };
}

// ---------------------------------------------------------------- the thread of one idea
// kind: 'save' (radar_items), 'production', 'unit' (batch id and n: { batch, n }) or 'campaign'. The links that
// exist: productions.radar_item_id, productions.parent_id, manual_posts / content_worked .production_id,
// board_units.production_id and its reference (saveOf), campaigns.proof, drops.campaign_id.
export function threadOf(kind, id) {
  let saveId = null;
  const seed = new Set();
  if (kind === 'save') saveId = Number(id);
  else if (kind === 'production') {
    const p = one('SELECT id, radar_item_id, parent_id FROM productions WHERE id = ?', Number(id));
    if (!p) return null;
    seed.add(p.id); if (p.parent_id) seed.add(p.parent_id);
    saveId = p.radar_item_id;
  } else if (kind === 'unit') {
    const u = one('SELECT * FROM board_units WHERE batch_id = ? AND n = ?', Number(id?.batch), Number(id?.n));
    if (!u) return null;
    if (u.production_id) seed.add(u.production_id);
    saveId = saveOf(u.ref_link)?.id || (u.production_id ? one('SELECT radar_item_id FROM productions WHERE id = ?', u.production_id)?.radar_item_id : null) || null;
  } else if (kind === 'campaign') {
    const c = one('SELECT proof FROM campaigns WHERE id = ?', Number(id));
    if (!c) return null;
    const lead = json(c.proof, []).map(Number)[0];
    return lead ? threadOf('production', lead) : { save: null, units: [], productions: [], posts: [], worked: [], campaigns: [], drops: [] };
  } else return null;

  const save = saveId ? one('SELECT id, url, author_name, title, status, archived_at, adapt_status FROM radar_items WHERE id = ?', saveId) : null;
  const ids = new Set(seed);
  if (save) for (const r of all('SELECT id FROM productions WHERE radar_item_id = ?', save.id)) ids.add(r.id);
  for (const v of all('SELECT id, parent_id FROM productions WHERE parent_id IS NOT NULL')) if (ids.has(v.parent_id)) ids.add(v.id); // its variants
  const productions = [...ids].map(i => one('SELECT * FROM productions WHERE id = ?', i)).filter(Boolean).sort((a, b) => a.id - b.id);
  const pids = new Set(productions.map(p => p.id));

  const hasUnitProduction = columns('board_units').has('production_id');
  const units = all('SELECT * FROM board_units ORDER BY batch_id, n').filter(u => (hasUnitProduction && pids.has(u.production_id))
    || (save && u.ref_link && saveOf(u.ref_link)?.id === save.id));
  const posts = all('SELECT * FROM manual_posts ORDER BY id').filter(m => pids.has(m.production_id));
  const worked = all('SELECT production_id, note, created_at FROM content_worked').filter(w => pids.has(w.production_id));
  const campaigns = all('SELECT id, name, proof, archived_at FROM campaigns ORDER BY id').filter(c => json(c.proof, []).map(Number).some(i => pids.has(i)));
  const cids = new Set(campaigns.map(c => c.id));
  const drops = all('SELECT id, slug, product, status, campaign_id FROM drops ORDER BY id').filter(d => cids.has(d.campaign_id));

  return {
    save: save ? { id: save.id, title: save.author_name || save.title || '', space: spaceOf('radar_items', save) } : null,
    units: units.map(u => ({ batch: u.batch_id, n: u.n, status: u.status, space: spaceOf('board_units', u) })),
    productions: productions.map(p => ({ id: p.id, title: p.title || '', status: p.status, space: spaceOf('productions', p) })),
    posts: posts.map(m => ({ id: m.id, production: m.production_id, platform: m.platform, url: m.url, space: 'signal' })),
    worked: worked.map(w => ({ production: w.production_id, at: w.created_at, space: 'signal' })),
    campaigns: campaigns.map(c => ({ id: c.id, name: c.name, archived: Boolean(c.archived_at), space: 'stage' })),
    drops: drops.map(d => ({ id: d.id, slug: d.slug, product: d.product, status: d.status, space: 'stage' })),
  };
}

// ---------------------------------------------------------------- counts, for checking the plan against live data
export function counts() {
  const tables = all(`SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name`).map(r => r.name);
  const spaces = Object.fromEntries(Object.keys(SPACES).map(k => [k, { name: SPACES[k].name, records: 0, tables: {} }]));
  const unmapped = [];
  for (const t of tables) {
    const n = one(`SELECT COUNT(*) AS n FROM "${t}"`).n;
    const s = TABLE_SPACE[t];
    if (!s) { unmapped.push({ table: t, records: n }); continue; }
    spaces[s].tables[t] = n;
    spaces[s].records += n;
  }
  const missing = Object.keys(TABLE_SPACE).filter(t => !tables.includes(t));
  return { tables: tables.length, records: Object.values(spaces).reduce((a, s) => a + s.records, 0) + unmapped.reduce((a, u) => a + u.records, 0), spaces, unmapped, missing };
}
