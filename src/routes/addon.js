const express = require('express');
const db = require('../db');
const logger = require('../logger');
const { buildTasteProfile, getWatchedIds, getTopWatched } = require('../engine/profile');
const { gatherCandidates, gatherSeededCandidates } = require('../engine/candidates');
const { scoreAndRank, toStremioMeta } = require('../engine/scorer');
const cache = require('../cache');
const tmdb = require('../services/tmdb');

const router = express.Router({ mergeParams: true });

const MANIFEST = {
  id: 'community.clivemind',
  version: '1.0.0',
  name: 'CliveMind',
  description: 'Personalised recommendations built from your Trakt watch history.',
  resources: ['catalog'],
  types: ['movie', 'series'],
  catalogs: [
    { type: 'movie',  id: 'cm-recommended', name: '✦ Recommended for You' },
    { type: 'series', id: 'cm-recommended', name: '✦ Recommended for You' },
    { type: 'movie',  id: 'cm-because',     name: 'Because You Watched…' },
    { type: 'movie',  id: 'cm-trending',    name: 'Trending in Your Genres' },
    { type: 'series', id: 'cm-trending',    name: 'Trending in Your Genres' },
  ],
  behaviorHints: { configurable: true, configurationRequired: false },
};

// Resolve user from UUID in URL, return 404 if unknown
function resolveUser(userId) {
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
  if (!user) {
    logger.debug('addon_request_unknown_user', { userId });
    return null;
  }
  return user;
}

// Serve manifest per-user
router.get('/manifest.json', (req, res) => {
  const { userId } = req.params;
  const user = resolveUser(userId);
  if (!user) return res.status(404).json({ error: 'User not found. Please configure the addon.' });

  res.setHeader('Access-Control-Allow-Origin', '*');
  res.json({ ...MANIFEST, name: `CliveMind` });
});

// Main catalog handler
router.get('/catalog/:type/:id.json', async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');

  const { userId, type, id } = req.params;
  const mediaType = type === 'series' ? 'series' : 'movie';

  const user = resolveUser(userId);
  if (!user) return res.status(404).json({ metas: [] });

  logger.info('catalog_request', { userId, type, catalogId: id });

  // Always return cached results immediately while refreshing in background
  const stale = cache.getStaleRecommendationsCache(userId, `${id}-${mediaType}`);
  const fresh = cache.getRecommendationsCache(userId, `${id}-${mediaType}`);

  if (fresh) {
    logger.debug('catalog_cache_hit', { userId, catalogId: id });
    return res.json({ metas: fresh });
  }

  if (stale) {
    logger.debug('catalog_cache_stale_serving', { userId, catalogId: id });
    // Rebuild in background
    buildCatalog(user, id, mediaType).catch(e =>
      logger.error('catalog_background_rebuild_failed', { userId, catalogId: id, error: e.message })
    );
    return res.json({ metas: stale });
  }

  // Cold path — build synchronously on first request
  try {
    const metas = await buildCatalog(user, id, mediaType);
    res.json({ metas });
  } catch (e) {
    logger.error('catalog_build_failed', { userId, catalogId: id, error: e.message });
    res.json({ metas: [] });
  }
});

async function buildCatalog(user, catalogId, mediaType) {
  const watchedSet = new Set(getWatchedIds(user.id));
  const historyCount = watchedSet.size;

  // Cold start — no history yet
  if (historyCount === 0) {
    logger.info('catalog_cold_start', { userId: user.id });
    const trending = await tmdb.getTrending(mediaType);
    const metas = trending.slice(0, 20).map(toStremioMeta);
    cache.setRecommendationsCache(user.id, `${catalogId}-${mediaType}`, metas);
    return metas;
  }

  const profile = await buildTasteProfile(user);
  let scored = [];

  if (catalogId === 'cm-recommended') {
    const candidates = await gatherCandidates(user, profile, mediaType);
    scored = await scoreAndRank(candidates, profile, watchedSet);

  } else if (catalogId === 'cm-because') {
    const topWatched = getTopWatched(user.id, 5);
    const candidates = await gatherSeededCandidates(topWatched, mediaType);
    scored = await scoreAndRank(candidates, profile, watchedSet);

  } else if (catalogId === 'cm-trending') {
    const trending = await tmdb.getTrending(mediaType);
    const unseenTrending = trending.filter(t => !watchedSet.has(`${t.tmdbId}-${mediaType}`));
    scored = await scoreAndRank(unseenTrending, profile, watchedSet);
  }

  const metas = scored.slice(0, 20).map(toStremioMeta);
  cache.setRecommendationsCache(user.id, `${catalogId}-${mediaType}`, metas);
  logger.info('catalog_built', { userId: user.id, catalogId, mediaType, count: metas.length });
  return metas;
}

module.exports = router;
