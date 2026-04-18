const tmdb = require('../services/tmdb');
const trakt = require('../services/trakt');

// Top N keys from a scored map, sorted by score desc
function topKeys(map, n) {
  return Object.entries(map)
    .sort((a, b) => b[1] - a[1])
    .slice(0, n)
    .map(([k]) => parseInt(k));
}

function dedup(items) {
  const seen = new Set();
  return items.filter(i => {
    const key = `${i.tmdbId}-${i.mediaType}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

async function gatherCandidates(user, profile, mediaType) {
  const topGenres = topKeys(profile.genres, 3);
  const topKeywords = topKeys(profile.keywords, 8);

  const sources = await Promise.allSettled([
    // 1. Trakt's own recommendation engine
    user.trakt_token
      ? trakt.getRecommendations(user.trakt_token, mediaType).then(items =>
          items.map(i => {
            const item = i.movie || i.show;
            return {
              tmdbId: item?.ids?.tmdb,
              mediaType,
              title: item?.title,
              source: 'trakt',
            };
          }).filter(i => i.tmdbId)
        )
      : Promise.resolve([]),

    // 2. TMDB discover — genre + keyword match
    tmdb.discover(mediaType, { genreIds: topGenres, keywordIds: topKeywords })
      .then(items => items.map(i => ({ ...i, source: 'discover' }))),

    // 3. TMDB discover — genre only (broader net)
    tmdb.discover(mediaType, { genreIds: topGenres })
      .then(items => items.map(i => ({ ...i, source: 'discover-genre' }))),

    // 4. TMDB trending (ensures freshness)
    tmdb.getTrending(mediaType)
      .then(items => items.map(i => ({ ...i, source: 'trending' }))),
  ]);

  const all = sources
    .filter(r => r.status === 'fulfilled')
    .flatMap(r => r.value);

  return dedup(all);
}

// For "Because you watched X" catalog — seed from top watched items
async function gatherSeededCandidates(topWatched, mediaType) {
  const results = await Promise.allSettled(
    topWatched.slice(0, 3).map(w =>
      tmdb.getRecommendations(w.tmdb_id, mediaType)
        .then(items => items.map(i => ({ ...i, source: 'tmdb-rec' })))
    )
  );

  const all = results
    .filter(r => r.status === 'fulfilled')
    .flatMap(r => r.value);

  return dedup(all);
}

module.exports = { gatherCandidates, gatherSeededCandidates };
