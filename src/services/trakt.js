const axios = require('axios');

const BASE = 'https://api.trakt.tv';

function client(accessToken) {
  return axios.create({
    baseURL: BASE,
    headers: {
      'Content-Type': 'application/json',
      'trakt-api-version': '2',
      'trakt-api-key': process.env.TRAKT_CLIENT_ID,
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    },
    timeout: 10000,
  });
}

// --- OAuth ---

function getAuthUrl(state) {
  const params = new URLSearchParams({
    response_type: 'code',
    client_id: process.env.TRAKT_CLIENT_ID,
    redirect_uri: `${process.env.BASE_URL}/configure/callback`,
    state,
  });
  return `https://trakt.tv/oauth/authorize?${params}`;
}

async function exchangeCode(code) {
  const res = await axios.post(`${BASE}/oauth/token`, {
    code,
    client_id: process.env.TRAKT_CLIENT_ID,
    client_secret: process.env.TRAKT_CLIENT_SECRET,
    redirect_uri: `${process.env.BASE_URL}/configure/callback`,
    grant_type: 'authorization_code',
  });
  return res.data; // { access_token, refresh_token, expires_in }
}

async function refreshToken(refreshTok) {
  const res = await axios.post(`${BASE}/oauth/token`, {
    refresh_token: refreshTok,
    client_id: process.env.TRAKT_CLIENT_ID,
    client_secret: process.env.TRAKT_CLIENT_SECRET,
    redirect_uri: `${process.env.BASE_URL}/configure/callback`,
    grant_type: 'refresh_token',
  });
  return res.data;
}

// --- User data ---

async function getHistory(accessToken, mediaType = 'movies', limit = 200) {
  const type = mediaType === 'series' ? 'shows' : 'movies';
  const res = await client(accessToken).get(`/sync/history/${type}`, {
    params: { limit },
  });
  return res.data;
}

async function getRatings(accessToken, mediaType = 'movies') {
  const type = mediaType === 'series' ? 'shows' : 'movies';
  const res = await client(accessToken).get(`/sync/ratings/${type}`);
  return res.data;
}

async function getRecommendations(accessToken, mediaType = 'movies') {
  const type = mediaType === 'series' ? 'shows' : 'movies';
  const res = await client(accessToken).get(`/recommendations/${type}`, {
    params: { limit: 20, ignore_collected: false },
  });
  return res.data;
}

module.exports = { getAuthUrl, exchangeCode, refreshToken, getHistory, getRatings, getRecommendations };
