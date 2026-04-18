const axios = require('axios');

const client = axios.create({
  baseURL: 'https://api.themoviedb.org/3',
  headers: { Authorization: `Bearer ${process.env.TMDB_READ_TOKEN}` },
  timeout: 10000,
});

async function getItemMeta(tmdbId, mediaType) {
  const type = mediaType === 'series' ? 'tv' : 'movie';
  const [details, keywords, credits] = await Promise.all([
    client.get(`/${type}/${tmdbId}`),
    client.get(`/${type}/${tmdbId}/keywords`),
    client.get(`/${type}/${tmdbId}/credits`),
  ]);

  const d = details.data;
  const kw = keywords.data;

  const genreIds = (d.genres || []).map(g => g.id);
  const keywordList = (kw.keywords || kw.results || []).map(k => k.id);
  const topCast = (credits.data.cast || []).slice(0, 8).map(c => c.id);
  const director = (credits.data.crew || [])
    .filter(c => c.job === 'Director' || c.job === 'Creator')
    .map(c => c.id);

  return {
    tmdbId,
    mediaType,
    genres: genreIds,
    keywords: keywordList,
    castIds: topCast,
    directorIds: director,
    popularity: d.popularity || 0,
    voteAvg: d.vote_average || 0,
    title: d.title || d.name,
  };
}

async function getRecommendations(tmdbId, mediaType) {
  const type = mediaType === 'series' ? 'tv' : 'movie';
  const res = await client.get(`/${type}/${tmdbId}/recommendations`);
  return (res.data.results || []).map(r => ({
    tmdbId: r.id,
    mediaType,
    title: r.title || r.name,
    poster: r.poster_path ? `https://image.tmdb.org/t/p/w500${r.poster_path}` : null,
    voteAvg: r.vote_average || 0,
    popularity: r.popularity || 0,
  }));
}

async function discover(mediaType, { genreIds = [], keywordIds = [], page = 1 } = {}) {
  const type = mediaType === 'series' ? 'tv' : 'movie';
  const params = {
    sort_by: 'vote_average.desc',
    'vote_count.gte': 200,
    'vote_average.gte': 6.5,
    page,
  };
  if (genreIds.length) params.with_genres = genreIds.slice(0, 3).join(',');
  if (keywordIds.length) params.with_keywords = keywordIds.slice(0, 6).join('|');

  const res = await client.get(`/discover/${type}`, { params });
  return (res.data.results || []).map(r => ({
    tmdbId: r.id,
    mediaType,
    title: r.title || r.name,
    poster: r.poster_path ? `https://image.tmdb.org/t/p/w500${r.poster_path}` : null,
    voteAvg: r.vote_average || 0,
    popularity: r.popularity || 0,
  }));
}

async function getTrending(mediaType) {
  const type = mediaType === 'series' ? 'tv' : 'movie';
  const res = await client.get(`/trending/${type}/week`);
  return (res.data.results || []).map(r => ({
    tmdbId: r.id,
    mediaType,
    title: r.title || r.name,
    poster: r.poster_path ? `https://image.tmdb.org/t/p/w500${r.poster_path}` : null,
    voteAvg: r.vote_average || 0,
    popularity: r.popularity || 0,
  }));
}

// Resolve IMDB id → TMDB id
async function findByImdbId(imdbId) {
  const res = await client.get(`/find/${imdbId}`, { params: { external_source: 'imdb_id' } });
  const movie = (res.data.movie_results || [])[0];
  const tv = (res.data.tv_results || [])[0];
  if (movie) return { tmdbId: movie.id, mediaType: 'movie' };
  if (tv) return { tmdbId: tv.id, mediaType: 'series' };
  return null;
}

module.exports = { getItemMeta, getRecommendations, discover, getTrending, findByImdbId };
