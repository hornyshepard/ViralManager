// The six spaces (rebrand, stage 1, 1 Nov 2026; .claude/board/PLAN-REBRAND.md). Vetto becomes a hub and six spaces,
// each answering one question: Core (who are we?), Lens (what does our audience already see?), Studio (what are we
// making?), Signal (did it work?), Stage (how do we make it bigger?), Atlas (where does it all sit?). The rule, from the
// guide (creative/brand-book/round15/guide.js, chapter 04): a thing belongs to the space whose question it answers; when
// its state changes, it moves on.
//
// Read-only on purpose: nothing here writes, and nothing in the database is renamed, moved or added. Every table has a
// home space (TABLE_SPACE, tested: a new table cannot appear without one), every page has a space (PAGES, tested the
// same way), and a record's "now" space comes from columns that already exist. The team's answers of 1 Nov: concepts are
// Studio (Q4), the umbrella is called "Hub" (Q7), "To post" is Studio until a post is linked (Q6).
//
//   spaceOf(table, row) → { home, now }   home never changes; now is the furthest space its idea has reached
//   threadOf(kind, id)  → one idea across tables: its save, units, productions, posts, "it worked" marks, campaigns, drops
//   pageSpace(path)     → the space of a page ('/radar/12' → 'lens'), or null
//   counts()            → records per space and per table, for /admin/spaces.json
import { one, all, json } from './db.js';
import { B } from './brand-context.js';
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

// Every table, in the space whose question it answers (the plan, §1.3). Hub holds the people, the brands, the settings and the
// machine's own logs (generations is the log of every Claude call, whatever it was for).
const BY_SPACE = {
  hub: ['users', 'login_codes', 'sessions', 'settings', 'generations', 'steps', 'spent_builds', 'text_checks', 'demo_videos', 'board_picks',
    'brands', 'memberships', 'invitations', 'access_requests', 'brand_settings', 'user_settings', 'daily_sets', 'daily_options', 'flows', 'talks', 'attachments', 'outside_costs', 'model_bakeoffs'],
  core: ['brand_rules', 'brand_proposals', 'brand_versions', 'precedents', 'precedent_evidence', 'kb_notes', 'taste_reasons', 'taste_forgotten', 'overrides', 'learning_events', 'decision_log',
    'learning_snapshots', 'learning_proposals', 'learning_prompts', 'brand_scans', 'brand_scan_marks', 'design_reviews', 'brand_stages', 'goals', 'strategy_proposals', 'strategy_ideas', 'brand_page_items'],
  lens: ['radar_items', 'tensions', 'tension_runs', 'brand_comparisons', 'brand_profiles', 'library_pins', 'library_imports',
    'trend_videos', 'trend_snapshots', 'trend_scans'],
  studio: ['board_units', 'board_batches', 'board_angles', 'board_tactics', 'board_days', 'adapt_messages', 'adapt_files', 'remix_sets',
    'productions', 'concepts', 'character_swaps', 'footage', 'picture_jobs', 'image_calls', 'media_jobs', 'method_manifests', 'method_qa', 'method_recipes', 'method_steps',
    'hook_matrices', 'hook_choices', 'cover_drafts', 'judge_runs', 'judge_scores', 'briefs', 'reference_picks', 'figma_jobs'],
  signal: ['posts', 'posts_copied', 'manual_posts', 'piece_posts', 'publications', 'result_checkpoints', 'post_checkpoints', 'metric_snapshots', 'piece_results', 'content_worked', 'daily_downloads', 'goal_days', 'account_days', 'sprints',
    'campaign_lines', 'variants', 'assets', 'gate_votes', 'panel_members', 'panel_rounds', 'test_rules', 'decisions', 'skill_tests',
    'skill_test_items', 'skill_test_votes', 'paid_ad_days', 'paid_choices', 'tracked_links', 'link_clicks', 'ct_downloads',
    'tiktok_videos', 'tiktok_video_snapshots', 'tiktok_account_days', 'tiktok_account_links', 'brand_targets', 'experiments', 'experiment_arms', 'experiment_days', 'coverage_items', 'coverage_counts', 'coverage_score_runs', 'coverage_scores'],
  stage: ['campaigns', 'standing_yes', 'auto_spend', 'campaign_steps', 'ad_suggestions', 'ad_launches', 'drops', 'reservations', 'store_reads', 'store_audits', 'store_choices',
    'boost_tests', 'boost_test_reads', 'outreach_lists', 'outreach_people'],
  atlas: ['social_accounts', 'tiktok_accounts', 'instagram_accounts', 'social_account_picks', 'brand_connections'],
};
export const TABLE_SPACE = Object.fromEntries(Object.entries(BY_SPACE).flatMap(([s, ts]) => ts.map(t => [t, s])));

// Every page has a space: lib/space-pages.js (PAGES, pageSpace), shared with the menu.
export { PAGES, pageSpace } from './space-pages.js';

// ---------------------------------------------------------------- now: how far a record's idea has gone
const RANK = { lens: 1, studio: 2, signal: 3, stage: 4 };
const furthest = list => list.filter(Boolean).sort((a, b) => (RANK[b] || 0) - (RANK[a] || 0))[0] || null;
const columns = table => new Set(all(`PRAGMA table_info(${table})`).map(c => c.name));

// The productions a campaign is built on: campaigns.proof, a JSON list of production ids (the first is the main one).
const inCampaign = id => all('SELECT id, proof FROM campaigns WHERE brand_id = ?', B()).some(c => json(c.proof, []).map(Number).includes(Number(id)));
const isPosted = p => Boolean(p.tiktok_video_id) || Boolean(one('SELECT 1 FROM hand_posts WHERE production_id = ? AND brand_id = ? LIMIT 1', p.id, B()));

function productionNow(p) {
  if (inCampaign(p.id)) return 'stage';
  return isPosted(p) ? 'signal' : 'studio';
}

function saveNow(r) {
  const made = all('SELECT * FROM productions WHERE radar_item_id = ? AND brand_id = ?', r.id, B());
  const directed = made.length || r.adapt_status || one('SELECT 1 FROM adapt_messages WHERE radar_item_id = ? AND brand_id = ? LIMIT 1', r.id, B())
    || one('SELECT 1 FROM remix_sets WHERE radar_item_id = ? AND brand_id = ? LIMIT 1', r.id, B());
  return furthest(['lens', directed ? 'studio' : null, ...made.map(productionNow)]);
}

function unitNow(u) {
  // board_units.production_id is set by PR 160 when a unit is Posted with its link; older copies lack the column.
  const p = u.production_id ? one('SELECT * FROM productions WHERE id = ? AND brand_id = ?', u.production_id, B()) : null;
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
// exist: productions.radar_item_id, productions.parent_id, posts / content_worked .production_id,
// board_units.production_id and its reference (saveOf), campaigns.proof, drops.campaign_id.
export function threadOf(kind, id) {
  let saveId = null;
  const seed = new Set();
  if (kind === 'save') saveId = Number(id);
  else if (kind === 'production') {
    const p = one('SELECT id, radar_item_id, parent_id FROM productions WHERE id = ? AND brand_id = ?', Number(id), B());
    if (!p) return null;
    seed.add(p.id); if (p.parent_id) seed.add(p.parent_id);
    saveId = p.radar_item_id;
  } else if (kind === 'unit') {
    const u = one('SELECT * FROM board_units WHERE batch_id = ? AND n = ? AND brand_id = ?', Number(id?.batch), Number(id?.n), B());
    if (!u) return null;
    if (u.production_id) seed.add(u.production_id);
    saveId = saveOf(u.ref_link)?.id || (u.production_id ? one('SELECT radar_item_id FROM productions WHERE id = ? AND brand_id = ?', u.production_id, B())?.radar_item_id : null) || null;
  } else if (kind === 'campaign') {
    const c = one('SELECT proof FROM campaigns WHERE id = ? AND brand_id = ?', Number(id), B());
    if (!c) return null;
    const lead = json(c.proof, []).map(Number)[0];
    return lead ? threadOf('production', lead) : { save: null, units: [], productions: [], posts: [], worked: [], campaigns: [], drops: [] };
  } else return null;

  const save = saveId ? one('SELECT id, url, author_name, title, status, archived_at, adapt_status FROM radar_items WHERE id = ? AND brand_id = ?', saveId, B()) : null;
  const ids = new Set(seed);
  if (save) for (const r of all('SELECT id FROM productions WHERE radar_item_id = ? AND brand_id = ?', save.id, B())) ids.add(r.id);
  for (const v of all('SELECT id, parent_id FROM productions WHERE brand_id = ? AND parent_id IS NOT NULL', B())) if (ids.has(v.parent_id)) ids.add(v.id); // its variants
  const productions = [...ids].map(i => one('SELECT * FROM productions WHERE id = ? AND brand_id = ?', i, B())).filter(Boolean).sort((a, b) => a.id - b.id);
  const pids = new Set(productions.map(p => p.id));

  const hasUnitProduction = columns('board_units').has('production_id');
  const units = all('SELECT * FROM board_units WHERE brand_id = ? ORDER BY batch_id, n', B()).filter(u => (hasUnitProduction && pids.has(u.production_id))
    || (save && u.ref_link && saveOf(u.ref_link)?.id === save.id));
  const posts = all('SELECT * FROM hand_posts WHERE brand_id = ? ORDER BY id', B()).filter(m => pids.has(m.production_id));
  const worked = all('SELECT production_id, note, created_at FROM content_worked WHERE brand_id = ?', B()).filter(w => pids.has(w.production_id));
  const campaigns = all('SELECT id, name, proof, archived_at FROM campaigns WHERE brand_id = ? ORDER BY id', B()).filter(c => json(c.proof, []).map(Number).some(i => pids.has(i)));
  const cids = new Set(campaigns.map(c => c.id));
  const drops = all('SELECT id, slug, product, status, campaign_id FROM drops WHERE brand_id = ? ORDER BY id', B()).filter(d => cids.has(d.campaign_id));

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
// The machine's own check (/admin/spaces.json): every table's rows, of every brand.
export function counts() {
  const tables = all(`SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name`).map(r => r.name);
  const spaces = Object.fromEntries(Object.keys(SPACES).map(k => [k, { name: SPACES[k].name, records: 0, tables: {} }]));
  const unmapped = [];
  for (const t of tables) {
    const n = one(`SELECT COUNT(*) AS n FROM "${t}" /* every brand */`).n;
    const s = TABLE_SPACE[t];
    if (!s) { unmapped.push({ table: t, records: n }); continue; }
    spaces[s].tables[t] = n;
    spaces[s].records += n;
  }
  const missing = Object.keys(TABLE_SPACE).filter(t => !tables.includes(t));
  return { tables: tables.length, records: Object.values(spaces).reduce((a, s) => a + s.records, 0) + unmapped.reduce((a, u) => a + u.records, 0), spaces, unmapped, missing };
}
