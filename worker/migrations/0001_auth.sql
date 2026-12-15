-- Phase 04: authentication only. Does not create, change or remove book data.
CREATE TABLE IF NOT EXISTS auth_users (
  sub TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  name TEXT NOT NULL,
  refresh_token_encrypted TEXT,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS auth_flows (
  state_hash TEXT PRIMARY KEY,
  browser_challenge TEXT NOT NULL,
  google_verifier TEXT NOT NULL,
  return_url TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS auth_flows_expiry ON auth_flows(expires_at);
CREATE TABLE IF NOT EXISTS auth_grants (
  code_hash TEXT PRIMARY KEY,
  sub TEXT NOT NULL REFERENCES auth_users(sub) ON DELETE CASCADE,
  browser_challenge TEXT NOT NULL,
  origin TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS auth_grants_expiry ON auth_grants(expires_at);
CREATE TABLE IF NOT EXISTS auth_sessions (
  token_hash TEXT PRIMARY KEY,
  sub TEXT NOT NULL REFERENCES auth_users(sub) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS auth_sessions_expiry ON auth_sessions(expires_at);
