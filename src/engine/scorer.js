const cache = require('../cache');
const tmdb = require('../services/tmdb');

const SOURCE_BONUS = {
  'trakt': 0.20,
  'tmdb-rec': 0.10,
  'discover': 0.05,
  'discover-genre': 0.02,
  'trending': 0.01,
};

// Dot product between candidate's feature list and profile score map, normalised
function featureScore(profileMap, featureIds) {
  if (!featureIds.length) return 0;
  const total = featureIds.reduce((sum, id) => sum + (profileMap[id] || 0), 0);
  const maxPossible = Math.max(...Object.values(profileMap), 1);
  return Math.min(total / (maxPossible * featureIds.length), 1);
}

// Fetch or return cached TMDB metadata for scoring
async function getMeta(tmdbId, mediaType) {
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

// Score and sort a candidate list against the user's taste profile
async function scoreAndRank(candidates, profile, watchedSet) {
  // Filter already watched
  const unseen = candidates.filter(c => !watchedSet.has(`${c.tmdbId}-${c.mediaType}`));

  // Enrich candidates with TMDB meta in batches
  const BATCH = 8;
  const scored = [];

  for (let i = 0; i < unseen.length; i += BATCH) {
    const batch = unseen.slice(i, i + BATCH);
    const metas = await Promise.all(batch.map(c => getMeta(c.tmdbId, c.mediaType)));

    for (let j = 0; j < batch.length; j++) {
      const candidate = batch[j];
      const meta = metas[j];

      // Skip low-quality entries
      if (!meta || meta.voteAvg < 6.0) continue;

      const genreScore   = featureScore(profile.genres,    meta.genres)      * 0.30;
      const keywordScore = featureScore(profile.keywords,  meta.keywords)     * 0.25;
      const directorScore= featureScore(profile.directors, meta.directorIds)  * 0.15;
      const actorScore   = featureScore(profile.actors,    meta.castIds)      * 0.10;
      const sourceBonus  = (SOURCE_BONUS[candidate.source] || 0);
      const popularityScore = Math.min(meta.popularity / 200, 1) * 0.05;
      const ratingScore  = ((meta.voteAvg - 6) / 4) * 0.15; // 6→0, 10→1 scaled

      const total = genreScore + keywordScore + directorScore + actorScore
                  + sourceBonus + popularityScore + ratingScore;

      scored.push({ ...candidate, meta, score: total });
    }
  }

  return scored.sort((a, b) => b.score - a.score);
}

// Format a scored item into a Stremio meta object
function toStremioMeta(item) {
  return {
    id: `tt_tmdb_${item.mediaType}_${item.tmdbId}`,
    type: item.mediaType === 'series' ? 'series' : 'movie',
    name: item.title || item.meta?.title || 'Unknown',
    poster: item.poster || null,
    imdbRating: item.meta?.voteAvg?.toFixed(1),
  };
}

module.exports = { scoreAndRank, toStremioMeta };
