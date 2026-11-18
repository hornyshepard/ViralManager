// The learning ledger: an append-only, brand-scoped record of what people and Vetto decided (keep, veto, why, pick,
// edit, send, posted…). Rows are never updated or deleted: a correction is a new row that points at the old one
// (parent_id). Schema only for now; writing and reading come later.
import { db } from './db.js';

db.exec(`
CREATE TABLE IF NOT EXISTS learning_events (
  id INTEGER PRIMARY KEY,
  brand_id INTEGER NOT NULL REFERENCES brands(id),          -- no DEFAULT: a default trips defaultDue's rebuild
  kind TEXT NOT NULL CHECK (kind IN ('decide','change','say','ignore','outcome','world','cost','predict')),
  action TEXT NOT NULL,                                      -- keep|veto|why|undo|pick|edit|reorder|repaint|regenerate|send|posted|message|generation|...
  subject_type TEXT NOT NULL,                                -- not "subject": that name is in the isolation test's SHOWN list
  subject_id TEXT NOT NULL,
  actor_type TEXT NOT NULL CHECK (actor_type IN ('person','vetto')),
  actor_id INTEGER,                                          -- users.id when person
  parent_id INTEGER REFERENCES learning_events(id),          -- why/undo -> the keep/veto it belongs to
  payload TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(payload) AND length(payload) <= 16384),
  provenance TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(provenance) AND length(provenance) <= 4096),
  source TEXT NOT NULL DEFAULT 'live' CHECK (source IN ('live','backfill')),
  dedupe_key TEXT,
  at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),          -- when it happened (backfill: original time)
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))   -- when the row was written
);
CREATE INDEX IF NOT EXISTS learning_events_kind ON learning_events (brand_id, kind, at);
CREATE INDEX IF NOT EXISTS learning_events_subject ON learning_events (brand_id, subject_type, subject_id);
CREATE UNIQUE INDEX IF NOT EXISTS learning_events_dedupe ON learning_events (brand_id, dedupe_key) WHERE dedupe_key IS NOT NULL;
CREATE TRIGGER IF NOT EXISTS learning_events_no_update BEFORE UPDATE ON learning_events
  BEGIN SELECT RAISE(ABORT, 'learning_events is append-only'); END;
CREATE TRIGGER IF NOT EXISTS learning_events_no_delete BEFORE DELETE ON learning_events
  BEGIN SELECT RAISE(ABORT, 'learning_events is append-only'); END;
`);
