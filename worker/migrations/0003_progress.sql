-- Phase 06: independent reading and narration snapshots, keyed by EPUB hash.
-- Additive migration; existing accounts, library and files remain intact.
CREATE TABLE IF NOT EXISTS library_progress (
  sub TEXT NOT NULL,
  hash TEXT NOT NULL,
  position_at INTEGER,
  position_id TEXT,
  position_json TEXT,
  narration_at INTEGER,
  narration_id TEXT,
  narration_json TEXT,
  PRIMARY KEY (sub, hash),
  FOREIGN KEY (sub, hash) REFERENCES library_books(sub, hash) ON DELETE CASCADE
);
