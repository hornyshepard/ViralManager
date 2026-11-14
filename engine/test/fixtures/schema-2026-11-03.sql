-- The engine's schema on 3 Nov 2026 (main at 3d59e77), before brands: every table as a fresh start made it.
-- test/brand-migrate.test.js migrates a database of this shape. Made with sqlite3 .schema --nosys.
CREATE TABLE users (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, role TEXT NOT NULL, api_token TEXT NOT NULL UNIQUE
, password_hash TEXT, password_set_at TEXT, session_version INTEGER NOT NULL DEFAULT 0);
CREATE TABLE tiktok_accounts (
  id INTEGER PRIMARY KEY, mode TEXT NOT NULL, open_id TEXT, display_name TEXT, avatar_url TEXT,
  access_token TEXT, refresh_token TEXT, expires_at INTEGER, refresh_expires_at INTEGER, scope TEXT,
  connected_at TEXT DEFAULT CURRENT_TIMESTAMP
, added_by INTEGER, disconnected_at TEXT);
CREATE TABLE brand_rules (
  id INTEGER PRIMARY KEY, position INTEGER NOT NULL, section TEXT NOT NULL, rule TEXT NOT NULL DEFAULT '',
  yes_example TEXT NOT NULL DEFAULT '', no_example TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT ''
, guide TEXT, summary TEXT, summary_of TEXT);
CREATE TABLE brand_versions (
  id INTEGER PRIMARY KEY, snapshot TEXT NOT NULL, created_by INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE radar_items (
  id INTEGER PRIMARY KEY, url TEXT NOT NULL, video_id TEXT, author_name TEXT, author_url TEXT, title TEXT,
  thumbnail_url TEXT, territory TEXT, mechanism TEXT, why TEXT, signal TEXT NOT NULL DEFAULT 'save',
  analysis TEXT, analysis_status TEXT NOT NULL DEFAULT 'pending', analysis_error TEXT, analysis_mode TEXT,
  status TEXT NOT NULL DEFAULT 'new', saved_by INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP
, pack TEXT, analysis_stage TEXT, duplicate_of INTEGER, platform TEXT NOT NULL DEFAULT 'tiktok', recording TEXT, manual_stats TEXT, adapt_status TEXT, adapt_stage TEXT, adapt_error TEXT, chat_status TEXT, chat_error TEXT, parts_status TEXT, parts_error TEXT, auto_remix INTEGER, archived_at TEXT, archived_from TEXT, archived_by INTEGER, library_id TEXT);
CREATE TABLE tension_runs (
  id INTEGER PRIMARY KEY, status TEXT NOT NULL DEFAULT 'pending', error TEXT, mode TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE tensions (
  id INTEGER PRIMARY KEY, run_id INTEGER NOT NULL REFERENCES tension_runs(id), label TEXT NOT NULL,
  summary TEXT, item_ids TEXT NOT NULL DEFAULT '[]', strength INTEGER
);
CREATE TABLE sprints (
  id INTEGER PRIMARY KEY, number INTEGER NOT NULL, core_message TEXT NOT NULL, tension_id INTEGER,
  hypothesis TEXT NOT NULL DEFAULT '', angles TEXT NOT NULL DEFAULT '[]', budget_cap REAL NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'draft', learning TEXT, concepts_status TEXT, concepts_error TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP, closed_at TEXT
, lines_status TEXT, lines_error TEXT);
CREATE TABLE test_rules (
  id INTEGER PRIMARY KEY, sprint_id INTEGER NOT NULL REFERENCES sprints(id), version INTEGER NOT NULL,
  primary_metric TEXT NOT NULL, threshold_rel REAL NOT NULL, min_sample INTEGER NOT NULL, kill_rule TEXT NOT NULL,
  rung TEXT NOT NULL, locked_at TEXT, locked_by INTEGER
, decide_on TEXT);
CREATE TABLE concepts (
  id INTEGER PRIMARY KEY, sprint_id INTEGER NOT NULL REFERENCES sprints(id), parent_id INTEGER,
  angle TEXT, hook TEXT NOT NULL, mechanism TEXT, format TEXT, codes_used TEXT, radar_item_ids TEXT DEFAULT '[]',
  prescore INTEGER, prescore_reason TEXT, brand_version INTEGER, source TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'proposed', round_id INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP
, kb_refs TEXT NOT NULL DEFAULT '[]', angle_type TEXT, hook_type TEXT, awareness_stage TEXT, hook_checks TEXT, changed TEXT, kept TEXT, playbook_version TEXT, script TEXT, script_status TEXT, script_error TEXT, hook_audit TEXT, message_link TEXT, rules_used TEXT, swap_test TEXT, anchor TEXT, anchor_words TEXT, swap_rewrite TEXT);
CREATE TABLE panel_members (
  id INTEGER PRIMARY KEY, first_name TEXT NOT NULL, email TEXT, consent_at TEXT NOT NULL,
  token TEXT NOT NULL UNIQUE, created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE panel_rounds (
  id INTEGER PRIMARY KEY, sprint_id INTEGER NOT NULL REFERENCES sprints(id), status TEXT NOT NULL DEFAULT 'open',
  opened_at TEXT DEFAULT CURRENT_TIMESTAMP, closes_at TEXT NOT NULL, pass_share REAL NOT NULL
);
CREATE TABLE gate_votes (
  id INTEGER PRIMARY KEY, concept_id INTEGER NOT NULL REFERENCES concepts(id), gate INTEGER NOT NULL,
  user_id INTEGER, panel_member_id INTEGER, vote INTEGER NOT NULL, score INTEGER, reason TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (concept_id, gate, user_id), UNIQUE (concept_id, gate, panel_member_id)
);
CREATE TABLE assets (
  id INTEGER PRIMARY KEY, concept_id INTEGER NOT NULL REFERENCES concepts(id), kind TEXT NOT NULL,
  filename TEXT NOT NULL, original_name TEXT, mime TEXT, size INTEGER, is_ai INTEGER NOT NULL DEFAULT 0,
  provider TEXT, cost_eur REAL NOT NULL DEFAULT 0, created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE variants (
  id INTEGER PRIMARY KEY, sprint_id INTEGER NOT NULL REFERENCES sprints(id),
  concept_id INTEGER NOT NULL REFERENCES concepts(id), asset_id INTEGER REFERENCES assets(id),
  channel TEXT NOT NULL, label TEXT NOT NULL, caption TEXT, publish_id TEXT, publish_status TEXT,
  publish_error TEXT, tiktok_video_id TEXT, tiktok_share_url TEXT, rules_version INTEGER,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
, tiktok_account_id INTEGER, publish_by INTEGER, publish_at TEXT, ai_label_by INTEGER, ai_label_at TEXT, ai_label_tick INTEGER);
CREATE TABLE metric_snapshots (
  id INTEGER PRIMARY KEY, variant_id INTEGER REFERENCES variants(id), production_id INTEGER, source TEXT NOT NULL,
  impressions INTEGER, views INTEGER, views_2s INTEGER, likes INTEGER, comments INTEGER, shares INTEGER,
  saves INTEGER, clicks INTEGER, results INTEGER, spend REAL, taken_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE decisions (
  id INTEGER PRIMARY KEY, sprint_id INTEGER NOT NULL REFERENCES sprints(id), variant_id INTEGER,
  outcome TEXT NOT NULL, evaluation TEXT, note TEXT, decided_by INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE reservations (
  id INTEGER PRIMARY KEY, drop_id INTEGER NOT NULL REFERENCES drops(id), email TEXT NOT NULL, size TEXT,
  utm TEXT, consent_at TEXT NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP, UNIQUE (drop_id, email)
);
CREATE TABLE campaign_lines (
  id INTEGER PRIMARY KEY, sprint_id INTEGER NOT NULL REFERENCES sprints(id), family TEXT NOT NULL, text TEXT NOT NULL,
  hook_type TEXT, angle_type TEXT, why TEXT, playbook_version TEXT, source TEXT NOT NULL,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
, angle TEXT, message_link TEXT, rules_used TEXT, kb_refs TEXT NOT NULL DEFAULT '[]', swap_test TEXT, anchor TEXT, anchor_words TEXT, swap_rewrite TEXT);
CREATE INDEX metric_snapshots_production ON metric_snapshots (production_id);
CREATE TABLE demo_videos (
  id TEXT PRIMARY KEY, title TEXT NOT NULL, publish_id TEXT, posted INTEGER NOT NULL DEFAULT 0,
  created_ms INTEGER NOT NULL
);
CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE paid_ad_days (
  id INTEGER PRIMARY KEY, platform TEXT NOT NULL, ad_id TEXT NOT NULL, day TEXT NOT NULL,
  ad_name TEXT, account TEXT, campaign TEXT, platform_objective TEXT, objective TEXT NOT NULL,
  impressions INTEGER NOT NULL DEFAULT 0, clicks INTEGER NOT NULL DEFAULT 0, spend REAL NOT NULL DEFAULT 0, currency TEXT,
  conversions REAL, conversion_value REAL, pattern TEXT, post_id TEXT,
  source TEXT NOT NULL, file TEXT, imported_by INTEGER, imported_at TEXT DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (platform, ad_id, day)
);
CREATE TABLE paid_choices (
  id INTEGER PRIMARY KEY, ad_key TEXT NOT NULL, queue TEXT NOT NULL, verdict TEXT NOT NULL, note TEXT NOT NULL DEFAULT '',
  user_id INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX paid_choices_ad ON paid_choices (ad_key, id);
CREATE TABLE taste_reasons (
  id INTEGER PRIMARY KEY, kind TEXT NOT NULL, ref_id INTEGER, verdict TEXT NOT NULL DEFAULT 'no',
  what TEXT NOT NULL DEFAULT '', reason TEXT NOT NULL DEFAULT '', user_id INTEGER,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP, reason_at TEXT
);
CREATE INDEX taste_reasons_ref ON taste_reasons (kind, ref_id);
CREATE TABLE generations (
  id INTEGER PRIMARY KEY, task TEXT NOT NULL, arm TEXT, sprint_id INTEGER, ref_id INTEGER, test_id INTEGER,
  model TEXT, stop_reason TEXT, error TEXT, input_tokens INTEGER, output_tokens INTEGER, cache_read_tokens INTEGER,
  cache_write_tokens INTEGER, cost_usd REAL, ms INTEGER, attempts INTEGER, images INTEGER NOT NULL DEFAULT 0,
  kb_offered TEXT NOT NULL DEFAULT '[]', kb_cited TEXT NOT NULL DEFAULT '[]', playbook_version TEXT,
  playbook_notes TEXT NOT NULL DEFAULT '[]', items INTEGER, prompt TEXT, response TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE kb_notes (
  id TEXT PRIMARY KEY, type TEXT NOT NULL, title TEXT NOT NULL, skill TEXT, also TEXT NOT NULL DEFAULT '[]',
  kind TEXT, level TEXT, tags TEXT NOT NULL DEFAULT '[]', status TEXT, idea TEXT, application TEXT, example TEXT,
  body TEXT NOT NULL, path TEXT NOT NULL
);
CREATE TABLE spent_builds (
  id INTEGER PRIMARY KEY, production_id INTEGER, build_id TEXT, usd REAL NOT NULL, outcome TEXT NOT NULL,
  approved_at TEXT, kept_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE adapt_files (
  id INTEGER PRIMARY KEY, radar_item_id INTEGER NOT NULL, message_id INTEGER, n INTEGER NOT NULL, kind TEXT NOT NULL,
  file TEXT NOT NULL, name TEXT, mime TEXT, meta TEXT, user_id INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE text_checks (key TEXT PRIMARY KEY, warnings TEXT NOT NULL, model TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE precedents (
  id INTEGER PRIMARY KEY, kind TEXT NOT NULL, value TEXT NOT NULL, description TEXT NOT NULL DEFAULT '',
  strength TEXT NOT NULL DEFAULT 'experiment', source TEXT NOT NULL, set_by INTEGER, set_at TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP, updated_at TEXT DEFAULT CURRENT_TIMESTAMP, UNIQUE (kind, value)
);
CREATE TABLE precedent_evidence (
  id INTEGER PRIMARY KEY, precedent_id INTEGER NOT NULL REFERENCES precedents(id), production_id INTEGER,
  reaction TEXT, source TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', measure REAL, recorded_by INTEGER,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP, updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX precedent_evidence_piece ON precedent_evidence (precedent_id, production_id) WHERE production_id IS NOT NULL;
CREATE INDEX precedent_evidence_production ON precedent_evidence (production_id);
CREATE TABLE piece_results (
  production_id INTEGER PRIMARY KEY, posts TEXT NOT NULL DEFAULT '[]', numbers TEXT NOT NULL DEFAULT '{}',
  note TEXT NOT NULL DEFAULT '', updated_by INTEGER, updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE overrides (
  id INTEGER PRIMARY KEY, kind TEXT NOT NULL, ref_id INTEGER, user_id INTEGER, note TEXT NOT NULL DEFAULT '',
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX overrides_ref ON overrides (kind, ref_id);
CREATE TABLE productions (
  id INTEGER PRIMARY KEY, kind TEXT NOT NULL, radar_item_id INTEGER, adaptation INTEGER, title TEXT, brief TEXT,
  mascot INTEGER NOT NULL DEFAULT 0, duration REAL, auto INTEGER NOT NULL DEFAULT 0,
  script TEXT, script_status TEXT, script_error TEXT,
  upload TEXT, upload_kind TEXT, upload_meta TEXT, overlay TEXT,
  status TEXT NOT NULL DEFAULT 'draft', stage TEXT, error TEXT, build_id TEXT, outputs TEXT NOT NULL DEFAULT '[]',
  estimate_usd REAL, cost_usd REAL, created_by INTEGER, approved_by INTEGER, approved_at TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP, finished_at TEXT
, song_kind TEXT, song_title TEXT, song_url TEXT, song_file TEXT, qa TEXT, song_start REAL, song_gain REAL, song_rights_by INTEGER, voice_id TEXT, voice TEXT, upload_source TEXT, character_id TEXT, is_ai INTEGER, ai_label_default INTEGER, end_clip TEXT, branding TEXT, end_clip_on INTEGER, look TEXT, looks TEXT, layers TEXT, step TEXT, pictures TEXT, paid TEXT, attempts TEXT, paid_usd REAL, parent_id INTEGER, variant_axis TEXT, variant_note TEXT, swap_test TEXT, swap_rewrite TEXT, tiktok_account_id INTEGER, publish_by INTEGER, publish_at TEXT, account_id INTEGER, queue_note TEXT, ai_label_by INTEGER, ai_label_at TEXT, ai_label_tick INTEGER, publish_id TEXT, publish_status TEXT, publish_error TEXT, tiktok_video_id TEXT, tiktok_share_url TEXT, tiktok_linked_at TEXT, concept_id INTEGER, slides TEXT, frame TEXT, design TEXT, ad_set_id INTEGER, ad_n INTEGER);
CREATE TABLE adapt_messages (
  id INTEGER PRIMARY KEY, radar_item_id INTEGER NOT NULL, role TEXT NOT NULL, user_id INTEGER, text TEXT NOT NULL DEFAULT '',
  plan TEXT, needs TEXT, mode TEXT, saved_as INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP
, parts TEXT, remix TEXT);
CREATE TABLE social_accounts (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, platform TEXT NOT NULL DEFAULT 'tiktok', handle TEXT,
  tiktok_account_id INTEGER, ct TEXT, daily_target INTEGER, defaults TEXT, plan TEXT, position INTEGER,
  created_by INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP, archived_at TEXT, provisional INTEGER);
CREATE UNIQUE INDEX social_accounts_handle ON social_accounts (platform, handle) WHERE handle IS NOT NULL;
CREATE TABLE social_account_picks (user_id INTEGER PRIMARY KEY, pick TEXT NOT NULL, at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE remix_sets (
  id INTEGER PRIMARY KEY, radar_item_id INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'pending', error TEXT,
  note TEXT NOT NULL DEFAULT '', account_id INTEGER, remixes TEXT, used TEXT NOT NULL DEFAULT '[]', mode TEXT,
  created_by INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP, finished_at TEXT
, auto INTEGER NOT NULL DEFAULT 0);
CREATE INDEX remix_sets_item ON remix_sets (radar_item_id, id);
CREATE TABLE library_pins (
  id INTEGER PRIMARY KEY, radar_item_id INTEGER NOT NULL, example_id TEXT NOT NULL, example TEXT NOT NULL,
  created_by INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP, UNIQUE (radar_item_id, example_id)
);
CREATE TABLE library_imports (
  id INTEGER PRIMARY KEY, file TEXT, replace INTEGER NOT NULL DEFAULT 0, report TEXT NOT NULL,
  created_by INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE ad_suggestions (
  id INTEGER PRIMARY KEY, radar_item_id INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'pending', error TEXT, count INTEGER,
  data TEXT, swap TEXT, mode TEXT, created_by INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP, finished_at TEXT
);
CREATE TABLE manual_posts (
  id INTEGER PRIMARY KEY, production_id INTEGER NOT NULL, platform TEXT NOT NULL, post_id TEXT, url TEXT,
  posted_by INTEGER, posted_at TEXT DEFAULT CURRENT_TIMESTAMP, account_id INTEGER);
CREATE INDEX manual_posts_production ON manual_posts (production_id);
CREATE TABLE account_days (
  account_id INTEGER NOT NULL, day TEXT NOT NULL, followers INTEGER, link_clicks INTEGER, vouchers INTEGER,
  entered_by INTEGER, entered_at TEXT DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY (account_id, day));
CREATE TABLE daily_downloads (
  day TEXT PRIMARY KEY, store_visits INTEGER, downloads INTEGER NOT NULL, signups INTEGER, vouchers INTEGER,
  source TEXT, note TEXT, entered_by INTEGER, entered_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS "drops" (
  id INTEGER PRIMARY KEY, concept_id INTEGER REFERENCES concepts(id), slug TEXT NOT NULL UNIQUE,
  product TEXT NOT NULL, headline TEXT NOT NULL, image TEXT, sizes TEXT NOT NULL DEFAULT 'S,M,L,XL',
  status TEXT NOT NULL DEFAULT 'live', created_at TEXT DEFAULT CURRENT_TIMESTAMP
, campaign_id INTEGER, unlock_code TEXT, logo INTEGER NOT NULL DEFAULT 0);
CREATE TABLE content_worked (
  production_id INTEGER PRIMARY KEY, parts TEXT NOT NULL DEFAULT '[]', note TEXT NOT NULL DEFAULT '', comments TEXT NOT NULL DEFAULT '',
  user_id INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE campaigns (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, proof TEXT NOT NULL DEFAULT '[]', skipped TEXT NOT NULL DEFAULT '{}', made TEXT NOT NULL DEFAULT '[]',
  created_by INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP, updated_at TEXT DEFAULT CURRENT_TIMESTAMP, archived_at TEXT);
CREATE TABLE campaign_steps (
  id INTEGER PRIMARY KEY, campaign_id INTEGER NOT NULL REFERENCES campaigns(id), step TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending',
  data TEXT, note TEXT NOT NULL DEFAULT '', kb_offered TEXT NOT NULL DEFAULT '[]', kb_refs TEXT NOT NULL DEFAULT '[]', risk TEXT NOT NULL DEFAULT '',
  cost_usd REAL NOT NULL DEFAULT 0, mode TEXT, error TEXT, proposed_by INTEGER, edited_by INTEGER, approved_by INTEGER, approved_at TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP, updated_at TEXT DEFAULT CURRENT_TIMESTAMP, UNIQUE (campaign_id, step));
CREATE TABLE brand_proposals (
  id INTEGER PRIMARY KEY, rule_id INTEGER, section TEXT NOT NULL DEFAULT '', text TEXT NOT NULL DEFAULT '',
  yes_example TEXT NOT NULL DEFAULT '', no_example TEXT NOT NULL DEFAULT '', why TEXT, evidence TEXT, source TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending', created_at TEXT DEFAULT CURRENT_TIMESTAMP, decided_by INTEGER, decided_at TEXT
, decided_how TEXT, kind TEXT);
CREATE TABLE board_batches (
  id INTEGER PRIMARY KEY, account_id INTEGER NOT NULL, letter TEXT NOT NULL DEFAULT 'P', level TEXT NOT NULL DEFAULT 'TOFU',
  subject TEXT NOT NULL DEFAULT '', angle TEXT NOT NULL DEFAULT '', copied_from INTEGER, copied_from_account INTEGER,
  created_by INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP, updated_at TEXT DEFAULT CURRENT_TIMESTAMP, deleted_at TEXT
, film_on TEXT, film_at TEXT, film_place TEXT NOT NULL DEFAULT '', film_by TEXT NOT NULL DEFAULT '');
CREATE TABLE board_units (
  batch_id INTEGER NOT NULL REFERENCES board_batches(id), n INTEGER NOT NULL, tactic TEXT NOT NULL DEFAULT '',
  type TEXT NOT NULL DEFAULT '', format TEXT NOT NULL DEFAULT '',
  ref_link TEXT NOT NULL DEFAULT '', ref_file TEXT, script TEXT NOT NULL DEFAULT '', final_link TEXT NOT NULL DEFAULT '', final_file TEXT,
  owner_id INTEGER, status TEXT NOT NULL DEFAULT 'idea', posted_on TEXT, plan_on TEXT, production_id INTEGER, counted_link TEXT, post_made INTEGER NOT NULL DEFAULT 0, on_camera TEXT NOT NULL DEFAULT '', prep TEXT NOT NULL DEFAULT '', caption TEXT NOT NULL DEFAULT '', post_at TEXT, removed_at TEXT, PRIMARY KEY (batch_id, n)
);
CREATE TABLE board_angles (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE COLLATE NOCASE, created_by INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE board_tactics (
  id INTEGER PRIMARY KEY, level TEXT NOT NULL, name TEXT NOT NULL COLLATE NOCASE, created_by INTEGER,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP, deleted_at TEXT, UNIQUE (level, name)
);
CREATE TABLE board_days (
  id INTEGER PRIMARY KEY, day TEXT NOT NULL, account_id INTEGER NOT NULL, videos INTEGER NOT NULL DEFAULT 1, batch_id INTEGER,
  created_by INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX board_days_day ON board_days (day);
CREATE INDEX board_batches_account ON board_batches (account_id, deleted_at);
CREATE TABLE board_picks (user_id INTEGER PRIMARY KEY, tab TEXT, who TEXT);
CREATE TABLE skill_tests (
  id INTEGER PRIMARY KEY, sprint_id INTEGER NOT NULL REFERENCES sprints(id), task TEXT NOT NULL, arms TEXT NOT NULL,
  runs INTEGER NOT NULL DEFAULT 1, hours INTEGER NOT NULL DEFAULT 48, status TEXT NOT NULL DEFAULT 'pending', stage TEXT, error TEXT,
  closes_at TEXT, created_by INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP, closed_at TEXT
);
CREATE TABLE skill_test_items (
  id INTEGER PRIMARY KEY, test_id INTEGER NOT NULL REFERENCES skill_tests(id), arm TEXT NOT NULL, run INTEGER NOT NULL,
  kind TEXT NOT NULL, text TEXT NOT NULL, detail TEXT NOT NULL DEFAULT '{}', flags TEXT NOT NULL DEFAULT '[]',
  kb_refs TEXT NOT NULL DEFAULT '[]'
, swap_test TEXT);
CREATE TABLE skill_test_votes (
  id INTEGER PRIMARY KEY, item_id INTEGER NOT NULL REFERENCES skill_test_items(id), user_id INTEGER, panel_member_id INTEGER,
  vote INTEGER NOT NULL, reason TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (item_id, user_id), UNIQUE (item_id, panel_member_id)
);
CREATE TABLE footage (
  id INTEGER PRIMARY KEY, batch TEXT NOT NULL, file TEXT NOT NULL, poster TEXT, name TEXT, mime TEXT, kind TEXT NOT NULL,
  meta TEXT, size INTEGER, note TEXT, sent_by INTEGER, via TEXT, status TEXT NOT NULL DEFAULT 'new', production_id INTEGER,
  done_by INTEGER, done_at TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE character_swaps (
  id INTEGER PRIMARY KEY, character_id TEXT NOT NULL, source_kind TEXT NOT NULL, source_ref TEXT, source_title TEXT,
  other_creator INTEGER NOT NULL DEFAULT 0, file TEXT, input TEXT, media TEXT, meta TEXT, cuts TEXT, prompt TEXT,
  real_person INTEGER NOT NULL DEFAULT 1, prefer TEXT, route TEXT, plan TEXT, status TEXT NOT NULL DEFAULT 'preparing', stage TEXT,
  error TEXT, suggest TEXT, estimate_usd REAL, paid_usd REAL NOT NULL DEFAULT 0, calls TEXT NOT NULL DEFAULT '[]', anchor TEXT,
  parts TEXT, raw TEXT, result TEXT, compare TEXT, start_strip TEXT, qa TEXT, manifest TEXT, production_id INTEGER,
  created_by INTEGER, approved_by INTEGER, approved_at TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP, finished_at TEXT
, background TEXT);
CREATE TABLE method_recipes (
  production_id INTEGER PRIMARY KEY, playbook TEXT, hidden INTEGER NOT NULL DEFAULT 0, chosen_by INTEGER, chosen_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE method_steps (
  production_id INTEGER NOT NULL, playbook TEXT NOT NULL, step INTEGER NOT NULL, done_by INTEGER, done_at TEXT DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (production_id, playbook, step));
CREATE TABLE method_qa (
  id INTEGER PRIMARY KEY, production_id INTEGER NOT NULL, record TEXT NOT NULL, reviewer_id INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX method_qa_production ON method_qa (production_id);
CREATE TABLE method_manifests (
  production_id INTEGER PRIMARY KEY, manifest TEXT NOT NULL, signature TEXT, recorded_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE picture_jobs (
  id INTEGER PRIMARY KEY, production_id INTEGER NOT NULL, target TEXT NOT NULL, mode TEXT NOT NULL DEFAULT 'new',
  note TEXT, prompt TEXT, run_file TEXT, status TEXT NOT NULL DEFAULT 'queued', stage TEXT, error TEXT, build_id TEXT,
  usd REAL NOT NULL, file TEXT, approved_by INTEGER, approved_at TEXT DEFAULT CURRENT_TIMESTAMP, finished_at TEXT
);
CREATE TABLE brand_profiles (
  key TEXT PRIMARY KEY, status TEXT NOT NULL, error TEXT, profile TEXT, item_ids TEXT NOT NULL DEFAULT '[]', mode TEXT,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE brand_comparisons (
  id INTEGER PRIMARY KEY, keys TEXT NOT NULL, status TEXT NOT NULL, error TEXT, result TEXT, mode TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE ad_launches (
  id INTEGER PRIMARY KEY, radar_item_id INTEGER NOT NULL, set_id INTEGER, plan_key TEXT NOT NULL, advertiser_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'creating', campaign_id TEXT, adgroup_ids TEXT, ad_ids TEXT, portfolio_id TEXT, buttons TEXT,
  currency TEXT, daily REAL, days INTEGER, ceiling REAL, plan TEXT, log TEXT, error TEXT,
  created_by INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  turned_on_by INTEGER, turned_on_at TEXT, paused_by INTEGER, paused_at TEXT);
CREATE INDEX ad_launches_unit ON ad_launches (radar_item_id, id);
