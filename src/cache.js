const db = require('./db');

const NOW = () => Math.floor(Date.now() / 1000);

// TTLs in seconds
const TTL = {
  tmdbMeta: 7 * 24 * 3600,   // 7 days
  tasteProfile: 3600,          // 1 hour
  recommendations: 7200,       // 2 hours
};

// --- TMDB metadata cache ---

function getTmdbMeta(tmdbId, mediaType) {
  const row = db.prepare(
    'SELECT * FROM tmdb_meta_cache WHERE tmdb_id = ? AND media_type = ?'
  ).get(tmdbId, mediaType);
  if (!row || NOW() - row.updated_at > TTL.tmdbMeta) return null;
  return {
    genres: JSON.parse(row.genres),
    keywords: JSON.parse(row.keywords),
    castIds: JSON.parse(row.cast_ids),
    directorIds: JSON.parse(row.director_ids),
    popularity: row.popularity,
    voteAvg: row.vote_avg,
  };
}

function setTmdbMeta(tmdbId, mediaType, data) {
  db.prepare(`
    INSERT INTO tmdb_meta_cache (tmdb_id, media_type, genres, keywords, cast_ids, director_ids, popularity, vote_avg, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(tmdb_id, media_type) DO UPDATE SET
      genres=excluded.genres, keywords=excluded.keywords,
      cast_ids=excluded.cast_ids, director_ids=excluded.director_ids,
      popularity=excluded.popularity, vote_avg=excluded.vote_avg,
      updated_at=excluded.updated_at
  `).run(
    tmdbId, mediaType,
    JSON.stringify(data.genres || []),
    JSON.stringify(data.keywords || []),
    JSON.stringify(data.castIds || []),
    JSON.stringify(data.directorIds || []),
    data.popularity || 0,
    data.voteAvg || 0,
    NOW()
  );
}

// --- Taste profile cache ---

function getTasteProfile(userId) {
  const row = db.prepare('SELECT * FROM taste_profiles WHERE user_id = ?').get(userId);
  if (!row || NOW() - row.updated_at > TTL.tasteProfile) return null;
  return {
    genres: JSON.parse(row.genre_scores),
    keywords: JSON.parse(row.keyword_scores),
    directors: JSON.parse(row.director_scores),
    actors: JSON.parse(row.actor_scores),
  };
}

function setTasteProfile(userId, profile) {
  db.prepare(`
    INSERT INTO taste_profiles (user_id, genre_scores, keyword_scores, director_scores, actor_scores, updated_at)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id) DO UPDATE SET
      genre_scores=excluded.genre_scores, keyword_scores=excluded.keyword_scores,
      director_scores=excluded.director_scores, actor_scores=excluded.actor_scores,
      updated_at=excluded.updated_at
  `).run(
    userId,
    JSON.stringify(profile.genres || {}),
    JSON.stringify(profile.keywords || {}),
    JSON.stringify(profile.directors || {}),
    JSON.stringify(profile.actors || {}),
    NOW()
  );
}

// --- Recommendations cache ---

function getRecommendationsCache(userId, catalogId) {
  const row = db.prepare(
    'SELECT * FROM recommendations_cache WHERE user_id = ? AND catalog_id = ?'
  ).get(userId, catalogId);
  if (!row || NOW() - row.updated_at > TTL.recommendations) return null;
  return JSON.parse(row.results);
}

function setRecommendationsCache(userId, catalogId, results) {
  db.prepare(`
    INSERT INTO recommendations_cache (user_id, catalog_id, results, updated_at)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(user_id, catalog_id) DO UPDATE SET
      results=excluded.results, updated_at=excluded.updated_at
  `).run(userId, catalogId, JSON.stringify(results), NOW());
}

function getStaleRecommendationsCache(userId, catalogId) {
  const row = db.prepare(
    'SELECT * FROM recommendations_cache WHERE user_id = ? AND catalog_id = ?'
  ).get(userId, catalogId);
  if (!row) return null;
  return JSON.parse(row.results);
}

module.exports = {
  getTmdbMeta, setTmdbMeta,
  getTasteProfile, setTasteProfile,
  getRecommendationsCache, setRecommendationsCache, getStaleRecommendationsCache,
};
