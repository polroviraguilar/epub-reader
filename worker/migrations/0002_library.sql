-- Phase 05: additive only; authentication and local reading data are unchanged.
CREATE TABLE IF NOT EXISTS library_storage (
  sub TEXT PRIMARY KEY REFERENCES auth_users(sub),
  folder_id TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS library_books (
  sub TEXT NOT NULL REFERENCES auth_users(sub),
  hash TEXT NOT NULL,
  drive_id TEXT NOT NULL,
  file_name TEXT NOT NULL,
  file_size INTEGER NOT NULL,
  title TEXT NOT NULL,
  author TEXT NOT NULL,
  imported_at INTEGER NOT NULL,
  thumbnail TEXT,
  ready INTEGER NOT NULL DEFAULT 0 CHECK (ready IN (0,1)),
  PRIMARY KEY (sub, hash),
  UNIQUE (drive_id)
);
CREATE INDEX IF NOT EXISTS library_books_ready ON library_books(sub, ready, hash);
