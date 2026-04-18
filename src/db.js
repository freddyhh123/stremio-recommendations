require('dotenv').config();
const { DatabaseSync } = require('node:sqlite');
const path = require('path');
const fs = require('fs');

const dataDir = path.join(__dirname, '..', 'data');
if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });

const db = new DatabaseSync(path.join(dataDir, 'clivemind.db'));

db.exec('PRAGMA journal_mode = WAL');
db.exec('PRAGMA foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id              TEXT PRIMARY KEY,
    trakt_token     TEXT,
    trakt_refresh   TEXT,
    trakt_expires   INTEGER,
    letterboxd_user TEXT,
    created_at      INTEGER DEFAULT (unixepoch())
  );

  CREATE TABLE IF NOT EXISTS taste_profiles (
    user_id         TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    genre_scores    TEXT NOT NULL DEFAULT '{}',
    keyword_scores  TEXT NOT NULL DEFAULT '{}',
    director_scores TEXT NOT NULL DEFAULT '{}',
    actor_scores    TEXT NOT NULL DEFAULT '{}',
    updated_at      INTEGER DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS watched_cache (
    user_id    TEXT REFERENCES users(id) ON DELETE CASCADE,
    tmdb_id    INTEGER,
    media_type TEXT,
    title      TEXT,
    watched_at INTEGER,
    rating     INTEGER,
    play_count INTEGER DEFAULT 1,
    PRIMARY KEY (user_id, tmdb_id, media_type)
  );

  CREATE TABLE IF NOT EXISTS tmdb_meta_cache (
    tmdb_id      INTEGER,
    media_type   TEXT,
    keywords     TEXT NOT NULL DEFAULT '[]',
    genres       TEXT NOT NULL DEFAULT '[]',
    cast_ids     TEXT NOT NULL DEFAULT '[]',
    director_ids TEXT NOT NULL DEFAULT '[]',
    popularity   REAL DEFAULT 0,
    vote_avg     REAL DEFAULT 0,
    updated_at   INTEGER DEFAULT 0,
    PRIMARY KEY (tmdb_id, media_type)
  );

  CREATE TABLE IF NOT EXISTS recommendations_cache (
    user_id    TEXT REFERENCES users(id) ON DELETE CASCADE,
    catalog_id TEXT,
    results    TEXT NOT NULL DEFAULT '[]',
    updated_at INTEGER DEFAULT 0,
    PRIMARY KEY (user_id, catalog_id)
  );
`);

// Wrap better-sqlite3-style .transaction() for compatibility
db.transaction = function transaction(fn) {
  return function (...args) {
    db.exec('BEGIN');
    try {
      const result = fn(...args);
      db.exec('COMMIT');
      return result;
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  };
};

module.exports = db;
