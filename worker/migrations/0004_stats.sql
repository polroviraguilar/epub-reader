CREATE TABLE IF NOT EXISTS library_sessions (
 sub TEXT NOT NULL, id TEXT NOT NULL, hash TEXT NOT NULL,
 duration_ms INTEGER NOT NULL, ended INTEGER NOT NULL, payload TEXT NOT NULL,
 PRIMARY KEY(sub,id), FOREIGN KEY(sub,hash) REFERENCES library_books(sub,hash)
);
