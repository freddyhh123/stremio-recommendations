const db = require('../db');
const tmdb = require('../services/tmdb');
const trakt = require('../services/trakt');
const letterboxd = require('../services/letterboxd');
const cache = require('../cache');

const NOW = () => Math.floor(Date.now() / 1000);
const TWO_YEARS = 2 * 365 * 24 * 3600;

// Weight contribution of a single watched item
function itemWeight(ratingOutOf10, watchedAt, playCount = 1) {
  const ratingW = ratingOutOf10 != null ? ratingOutOf10 / 10 : 0.6;
  const age = NOW() - (watchedAt || NOW());
  const recencyW = Math.exp(-age / TWO_YEARS);
  const rewatchW = 1 + (playCount - 1) * 0.2;
  return ratingW * recencyW * rewatchW;
}

function addWeighted(map, keys, weight) {
  for (const key of keys) {
    map[key] = (map[key] || 0) + weight;
  }
}

// Fetch + cache TMDB metadata for one item
async function enrichItem(tmdbId, mediaType) {
  const cached = cache.getTmdbMeta(tmdbId, mediaType);
  if (cached) return cached;
  try {
    const meta = await tmdb.getItemMeta(tmdbId, mediaType);
    cache.setTmdbMeta(tmdbId, mediaType, meta);
    return meta;
  } catch {
    return null;
  }
}

// Build watched list from Trakt (+ optionally Letterboxd)
async function buildWatchedList(user) {
  const rows = [];

  if (user.trakt_token) {
    try {
      const [movieHistory, showHistory, movieRatings, showRatings] = await Promise.all([
        trakt.getHistory(user.trakt_token, 'movies', 300),
        trakt.getHistory(user.trakt_token, 'series', 300),
        trakt.getRatings(user.trakt_token, 'movies'),
        trakt.getRatings(user.trakt_token, 'series'),
      ]);

      const ratingMap = {};
      for (const r of [...movieRatings, ...showRatings]) {
        const item = r.movie || r.show;
        if (item?.ids?.tmdb) ratingMap[item.ids.tmdb] = r.rating;
      }

      // Deduplicate history by tmdb id, accumulate play count
      const seen = {};
      for (const h of [...movieHistory, ...showHistory]) {
        const item = h.movie || h.show;
        const tmdbId = item?.ids?.tmdb;
        if (!tmdbId) continue;
        const mediaType = h.movie ? 'movie' : 'series';
        const key = `${tmdbId}-${mediaType}`;
        if (seen[key]) {
          seen[key].playCount++;
        } else {
          seen[key] = {
            tmdbId,
            mediaType,
            title: item.title,
            watchedAt: new Date(h.watched_at).getTime() / 1000,
            rating: ratingMap[tmdbId] || null,
            playCount: 1,
          };
        }
      }
      rows.push(...Object.values(seen));
    } catch (e) {
      console.error('Trakt history error:', e.message);
    }
  }

  // Letterboxd supplement — resolve titles to TMDB ids
  if (user.letterboxd_user) {
    try {
      const diary = await letterboxd.getDiary(user.letterboxd_user);
      for (const entry of diary.slice(0, 100)) {
        const found = await tmdb.findByImdbId(`${entry.title} ${entry.year || ''}`).catch(() => null);
        // Only use if not already in list from Trakt
        if (found && !rows.find(r => r.tmdbId === found.tmdbId && r.mediaType === found.mediaType)) {
          rows.push({
            ...found,
            title: entry.title,
            watchedAt: entry.watchedAt,
            rating: entry.rating,
            playCount: 1,
          });
        }
      }
    } catch (e) {
      console.error('Letterboxd error:', e.message);
    }
  }

  // Persist to watched_cache
  const insert = db.prepare(`
    INSERT INTO watched_cache (user_id, tmdb_id, media_type, title, watched_at, rating, play_count)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id, tmdb_id, media_type) DO UPDATE SET
      watched_at=excluded.watched_at, rating=excluded.rating, play_count=excluded.play_count
  `);
  const insertMany = db.transaction(items => {
    for (const i of items) insert.run(user.id, i.tmdbId, i.mediaType, i.title, i.watchedAt, i.rating, i.playCount);
  });
  insertMany(rows);

  return rows;
}

// Core: build scored taste profile from watch history
async function buildTasteProfile(user) {
  const cached = cache.getTasteProfile(user.id);
  if (cached) return cached;

  const watched = await buildWatchedList(user);

  const genres = {};
  const keywords = {};
  const directors = {};
  const actors = {};

  // Enrich in batches of 5 to avoid hammering TMDB
  const BATCH = 5;
  for (let i = 0; i < watched.length; i += BATCH) {
    const batch = watched.slice(i, i + BATCH);
    const metas = await Promise.all(batch.map(w => enrichItem(w.tmdbId, w.mediaType)));

    for (let j = 0; j < batch.length; j++) {
      const w = batch[j];
      const meta = metas[j];
      if (!meta) continue;

      const weight = itemWeight(w.rating, w.watchedAt, w.playCount);
      addWeighted(genres, meta.genres, weight);
      addWeighted(keywords, meta.keywords, weight * 0.8); // keywords slightly less influential
      addWeighted(directors, meta.directorIds, weight * 1.5); // director loyalty bonus
      addWeighted(actors, meta.castIds, weight * 0.6);
    }
  }

  const profile = { genres, keywords, directors, actors };
  cache.setTasteProfile(user.id, profile);
  return profile;
}

function getWatchedIds(userId) {
  return db.prepare('SELECT tmdb_id, media_type FROM watched_cache WHERE user_id = ?')
    .all(userId)
    .map(r => `${r.tmdb_id}-${r.media_type}`);
}

function getTopWatched(userId, limit = 5) {
  return db.prepare(`
    SELECT tmdb_id, media_type FROM watched_cache
    WHERE user_id = ?
    ORDER BY COALESCE(rating, 6) DESC, watched_at DESC
    LIMIT ?
  `).all(userId, limit);
}

module.exports = { buildTasteProfile, buildWatchedList, getWatchedIds, getTopWatched };
