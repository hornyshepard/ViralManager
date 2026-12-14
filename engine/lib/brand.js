// Brands (.claude/board/PLAN-CONTURI-BRANDURI.md, section 2): every table the engine makes, in one class.
//   B   belongs to a brand: gets brand_id (lib/brand-migrate.js), and later every query on it names brand_id.
//   PB  a person's preference inside one brand: gets brand_id too.
//   P   belongs to a person, whatever the brand.
//   G   global or machine, shared by all brands.
//   ACCOUNT  the accounts layer itself (brands, who is in which, invitations, settings per brand and per person).
// A table made in lib/, routes/ or server.js and missing here fails test/brand-migrate.test.js.
// No database import here: lib/db.js and lib/brand-migrate.js both read these lists.

// FeedMe, the first brand. Every row made before brands existed belongs to it.
export const FEEDME_BRAND_ID = 1;

// One table per line, so stages that add a table touch one line each.
export const BRAND_TABLES = [
  // lib/steps.js: the step log, one row per request
  'steps',
  'goals',          // lib/goals.js
  'standing_yes',   // lib/standing.js: the owner's standing yes for automatic work, a sum a day
  'auto_spend',     // lib/standing.js: what each automatic start took from the day
  // lib/db.js
  'tiktok_accounts',
  'instagram_accounts', // lib/instagram.js: the connected Instagram accounts (sealed tokens)
  'publications',
  'result_checkpoints',
  'brand_rules',
  'brand_versions',
  'radar_items',
  'tension_runs',
  'tensions',
  'sprints',
  'test_rules',
  'concepts',
  'campaign_lines',
  'panel_members',
  'panel_rounds',
  'gate_votes',
  'assets',
  'variants',
  'metric_snapshots',
  'decisions',
  'drops',          // drops.slug stays unique across brands: it is a public address (/d/<slug>)
  'reservations',
  // other modules
  'account_days',
  'goal_days',      // the custom goal's totals per day (lib/goal-metrics.js)
  'ad_launches',
  'ad_suggestions',
  'adapt_files',
  'adapt_messages',
  'board_angles',   // UNIQUE (brand_id, name)
  'board_tactics',  // UNIQUE (brand_id, level, name)
  'board_batches',
  'board_days',
  'board_units',
  'brand_profiles', // PRIMARY KEY (brand_id, key)
  'brand_comparisons',
  'brand_proposals',
  'campaigns',
  'flows',          // Vetto light (lib/flows.js)
  'talks',          // the talk before a plan (lib/talk.js)
  'attachments',    // what a person sends in the talk (lib/attachments.js)
  'campaign_steps',
  'content_worked',
  'character_swaps',
  'daily_downloads', // PRIMARY KEY (brand_id, day)
  'ct_downloads',    // PRIMARY KEY (brand_id, code, from_day, until_day)
  'link_clicks',
  'tracked_links',   // the code stays unique across brands: it is a public address (/go/<code>)
  'outreach_lists',  // lib/outreach.js: Stage → Outreach, the people a push writes to and its key messages
  'outreach_people',
  'coverage_items',  // lib/coverage.js: Signal → Coverage, what the press wrote, collected daily from free sources
  'coverage_counts', // share of voice: each name's 7-day count per collect day
  'coverage_score_runs', // lib/coverage-score.js: pull-through runs, paid (Workers AI), counted under the brand's cap
  'coverage_scores',  // each mention × key message: verbatim, paraphrase or lost, with the quote and the person's check
  'strategy_proposals', // lib/strategies.js: Core → Test file → Strategies, Vetto's ideas for the goals
  'brand_page_items',   // one row per item of the one brand page: precedents with options and defaults, a batch's picks, cards, pictures, a piece's record (lib/brandpage.js)
  'strategy_ideas',     // each idea, Vetto's or the team's, with its pick or veto
  'demo_videos',
  'footage',
  'generations',    // brand_id NULL allowed: machine work (NULLABLE_BRAND_TABLES)
  'library_pins',
  'manual_posts',    // M3 (9 Dec 2026): not written any more, copied into posts
  'method_manifests',
  'method_qa',
  'method_recipes',
  'method_steps',
  'overrides',
  'paid_ad_days',
  'paid_choices',
  'picture_jobs',
  'image_calls',    // lib/images.js (one row per image try)
  'media_jobs',     // lib/media-gen.js (pictures and clips the platform made for the chat)
  'cover_drafts',   // lib/cover-drafts.js, UNIQUE (brand_id, production_id, round, idx)
  'daily_sets',     // lib/daily-set.js, UNIQUE (brand_id, day)
  'daily_options',  // lib/daily-set.js, UNIQUE (brand_id, set_id, k)
  'judge_runs',     // lib/judge-run.js
  'judge_scores',   // lib/judge-run.js, PRIMARY KEY (run_id, model, video_id)
  'precedents',     // UNIQUE (brand_id, kind, value)
  'precedent_evidence',
  'piece_results',
  'productions',
  'remix_sets',
  'skill_tests',
  'skill_test_items',
  'skill_test_votes',
  'social_accounts', // the unique (platform, handle) stays global: one handle, one brand
  'spent_builds',
  'taste_reasons', 'taste_forgotten',
  // lib/ledger.js
  'learning_events',
  // lib/decisions.js: the one decision log (phase 5, part 3)
  'decision_log',
  // lib/learning/store.js (the learning jobs)
  'learning_snapshots',
  'learning_proposals',
  'learning_prompts',
  // lib/store-page.js, lib/boost-tests.js, lib/hooks.js (the marketing skills, 4 Nov 2026)
  'store_reads',
  'store_audits',
  'store_choices',
  'boost_tests',
  'boost_test_reads',
  'hook_matrices',
  'hook_choices',
  // lib/connections.js, lib/tiktok-store.js (the TikTok dashboard, Nov 2026)
  'brand_connections', // PRIMARY KEY (brand_id, kind)
  'tiktok_videos',     // PRIMARY KEY (brand_id, video_id)
  'tiktok_video_snapshots',
  'tiktok_account_days', // PRIMARY KEY (brand_id, account_ref, day)
  'tiktok_account_links', // lib/followers.js: a pulled account_ref -> the social account it is (M4, 9 Dec 2026)
  'brand_targets',     // PRIMARY KEY (brand_id, metric, month)
  // lib/trends.js (the trend radar)
  'trend_videos',      // PRIMARY KEY (brand_id, id)
  'trend_snapshots',
  'trend_scans',
  // lib/experiments.js (the three tests on one number, 25 Nov 2026)
  'experiments',
  'experiment_arms',
  'experiment_days',   // PRIMARY KEY (arm_id, day)
  // lib/brand-scan.js (what a brand's website and accounts show about its marketing, 25 Nov 2026)
  'brand_scans', 'brand_scan_marks',
  // lib/design-engine.js (the Design MCP's reviews, plans and checks, kept 30 days, 7 Dec 2026)
  'design_reviews',
  // lib/stages.js (the test file, research to content, and what the chat paid for, 26 Nov 2026)
  'brand_stages', 'outside_costs',
  // lib/bakeoffs.js (a bake-off of models at a brand, its winner served there only; model router PR 6, 10 Dec 2026)
  'model_bakeoffs',
  // lib/pieces.js (a piece's posts: from social-mcp, by hand on any channel, or imported, 8 Dec 2026)
  'piece_posts',     // M3 (9 Dec 2026): not written any more, copied into posts
  // lib/post-records.js (one record per post, M3 of phase 6, 9 Dec 2026)
  'posts',
  'posts_copied',
  // lib/post-checkpoints.js (every post's 24 h, 48 h and 7 days checkpoints, typed by hand where not pulled, 8 Dec 2026)
  'post_checkpoints',
  // lib/briefs.js and lib/references.js (the brief before a design piece or an avatar, and the references picked, 9 Dec 2026)
  'briefs', 'reference_picks', 'figma_jobs',
];

export const PERSON_BRAND_TABLES = [
  'board_picks',          // PRIMARY KEY (user_id, brand_id)
  'social_account_picks', // PRIMARY KEY (user_id, brand_id)
];

export const PERSON_TABLES = [
  'users',
];

export const GLOBAL_TABLES = [
  'kb_notes',        // the ADC knowledge base
  'library_imports', // the shared Ads library
  'text_checks',     // a cache keyed by a hash of the text
  'settings',        // machine keys; brand and person keys are copied to brand_settings and user_settings
];

export const ACCOUNT_TABLES = [
  'brands',
  'memberships',
  'invitations',
  'brand_settings',
  'user_settings',
];

// Account tables that carry brand_id; the brand-scope lint scans them too (they stay in ACCOUNT_TABLES: migration counts and the isolation sweep use SCOPED_TABLES).
export const BRAND_KEYED_TABLES = ['brand_settings'];

// Sign-in tables, made by lib/auth.js (stage S2): a person's codes and sessions, not a brand's.
export const LOGIN_TABLES = [
  'login_codes',
  'sessions',
  'access_requests', // asking for access from the sign-in page (lib/access-requests.js): before there is a person or a brand
];

// Tables made by the evaluation scripts in scripts/kb-eval/, not by the app.
export const SCRIPT_TABLES = ['kb_eval_cache', 'kb_notes_en', 'kb_vectors'];

// Brand tables where a row may have no brand: the log of every Claude call holds the machine's own work too (PR1f).
// Every other brand table refuses a row without one.
export const NULLABLE_BRAND_TABLES = ['generations'];

// Every table that gets brand_id (B and PB).
export const SCOPED_TABLES = [...BRAND_TABLES, ...PERSON_BRAND_TABLES];

export const CLASS_OF = Object.fromEntries([
  ...BRAND_TABLES.map(t => [t, 'B']),
  ...PERSON_BRAND_TABLES.map(t => [t, 'PB']),
  ...PERSON_TABLES.map(t => [t, 'P']),
  ...GLOBAL_TABLES.map(t => [t, 'G']),
  ...ACCOUNT_TABLES.map(t => [t, 'ACCOUNT']),
  ...LOGIN_TABLES.map(t => [t, 'ACCOUNT']),
  ...SCRIPT_TABLES.map(t => [t, 'SCRIPT']),
]);

// The roles a person can have in a brand (decision of 3 Nov 2026: no fourth role; money and people stay with the owner).
export const ROLES = ['owner', 'editor', 'viewer'];

// The keys of `settings` that belong to a brand, copied to brand_settings (brand 1) under the same name.
export const BRAND_SETTING_KEYS = ['brand_end_clip', 'paid_measurement'];

// The keys of `settings` that belong to a person, copied to user_settings (brand 1) without the person's id:
// layout:<uid>:<space> (routes/dashboards.js) → layout:<space>; r16:seen:<uid> (lib/r16-data.js) → r16:seen;
// last_seen:<uid> (routes/core.js, /hub) → last_seen.
export const PERSON_SETTING_KEYS = [
  { re: /^layout:(\d+):(.+)$/, key: m => `layout:${m[2]}` },
  { re: /^r16:seen:(\d+)$/, key: () => 'r16:seen' },
  { re: /^last_seen:(\d+)$/, key: () => 'last_seen' },
];

// The machine's own keys, which stay in settings only. The first three were brand 1's scheduler record; since PR1f each
// brand keeps its own in brand_settings (lib/scheduler.js), and brand 1's old ones are read until its first write there.
// last_dashboard_pull is one timer for the machine: each brand's pull records its own sync.
export const MACHINE_SETTING_KEYS = ['last_metrics_pull', 'last_metrics_error', 'last_dashboard_pull', 'last_tensions_week', 'last_kb_sync',
  'kb_commit', 'kb_error', 'kb_last_sync', 'last_backup_day', 'backup', 'brand_cap_default_200'];
