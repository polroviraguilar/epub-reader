-- Phase 08: independent, account-scoped organization events.
-- A NULL book_hash identifies collections. Collection and bookmark deletions
-- remain as tombstones; no EPUBs, progress, sessions or preferences are changed.
CREATE TABLE IF NOT EXISTS library_organization (
  sub TEXT NOT NULL REFERENCES auth_users(sub),
  record_key TEXT NOT NULL,
  book_hash TEXT,
  event_at INTEGER NOT NULL,
  event_id TEXT NOT NULL,
  payload TEXT NOT NULL,
  PRIMARY KEY (sub, record_key),
  FOREIGN KEY (sub, book_hash) REFERENCES library_books(sub, hash) ON DELETE CASCADE
);
