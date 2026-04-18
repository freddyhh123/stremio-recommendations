const express = require('express');
const { v4: uuidv4 } = require('uuid');
const db = require('../db');
const trakt = require('../services/trakt');

const router = express.Router();

// Config landing page
router.get('/', (req, res) => {
  res.sendFile('configure.html', { root: require('path').join(__dirname, '../../public') });
});

// Kick off Trakt OAuth — optionally accept a userId to reconnect
router.get('/auth', (req, res) => {
  // state encodes a new or existing userId so we can link the token after callback
  const userId = req.query.userId || uuidv4();
  const letterboxd = req.query.letterboxd || '';

  if (!process.env.TRAKT_CLIENT_ID) {
    return res.status(503).send('TRAKT_CLIENT_ID is not configured in .env');
  }

  // Store pending state so callback can retrieve userId + letterboxd
  db.prepare(`
    INSERT INTO users (id, letterboxd_user) VALUES (?, ?)
    ON CONFLICT(id) DO UPDATE SET letterboxd_user=excluded.letterboxd_user
  `).run(userId, letterboxd || null);

  const state = Buffer.from(JSON.stringify({ userId })).toString('base64url');
  res.redirect(trakt.getAuthUrl(state));
});

// Trakt OAuth callback
router.get('/callback', async (req, res) => {
  const { code, state } = req.query;
  if (!code || !state) return res.status(400).send('Missing code or state');

  let userId;
  try {
    ({ userId } = JSON.parse(Buffer.from(state, 'base64url').toString()));
  } catch {
    return res.status(400).send('Invalid state');
  }

  try {
    const tokens = await trakt.exchangeCode(code);
    const expires = Math.floor(Date.now() / 1000) + tokens.expires_in;

    db.prepare(`
      UPDATE users
      SET trakt_token=?, trakt_refresh=?, trakt_expires=?
      WHERE id=?
    `).run(tokens.access_token, tokens.refresh_token, expires, userId);

    const installUrl = `${process.env.BASE_URL}/${userId}/manifest.json`;
    res.redirect(`/configure/success?installUrl=${encodeURIComponent(installUrl)}&userId=${userId}`);
  } catch (e) {
    console.error('Trakt token exchange failed:', e.message);
    res.status(500).send('Authentication failed. Please try again.');
  }
});

// Success page — shows install URL
router.get('/success', (req, res) => {
  const { installUrl, userId } = req.query;
  if (!installUrl) return res.redirect('/configure');

  res.send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>CliveMind — Connected!</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: system-ui, sans-serif; background: #0f0f13; color: #e8e8f0; min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 2rem; }
    .card { background: #1a1a24; border-radius: 16px; padding: 2.5rem; max-width: 540px; width: 100%; text-align: center; border: 1px solid #2a2a38; }
    h1 { font-size: 1.8rem; margin-bottom: 0.5rem; color: #fff; }
    .subtitle { color: #888; margin-bottom: 2rem; font-size: 0.95rem; }
    .install-btn { display: inline-block; background: #7c5cbf; color: #fff; text-decoration: none; padding: 0.9rem 2rem; border-radius: 10px; font-size: 1rem; font-weight: 600; margin-bottom: 1.5rem; transition: background 0.2s; }
    .install-btn:hover { background: #9370d8; }
    .url-box { background: #111118; border: 1px solid #2a2a38; border-radius: 8px; padding: 0.75rem 1rem; font-family: monospace; font-size: 0.8rem; color: #aaa; word-break: break-all; margin-bottom: 1.5rem; }
    .note { font-size: 0.82rem; color: #666; line-height: 1.5; }
    .tick { font-size: 3rem; margin-bottom: 1rem; }
    .reconnect { display: block; margin-top: 1.5rem; font-size: 0.85rem; color: #666; text-decoration: none; }
    .reconnect:hover { color: #aaa; }
  </style>
</head>
<body>
  <div class="card">
    <div class="tick">✓</div>
    <h1>You're connected!</h1>
    <p class="subtitle">Trakt is linked. Click below to install CliveMind in Stremio.</p>
    <a class="install-btn" href="stremio://${req.headers.host}/${userId}/manifest.json">
      Install in Stremio
    </a>
    <p style="color:#666;font-size:0.8rem;margin-bottom:0.75rem;">Or copy this URL into Stremio → Addons → Install from URL:</p>
    <div class="url-box">${installUrl}</div>
    <p class="note">Your recommendations will build up as you watch more content. The first load may take a moment while we analyse your history.</p>
    <a class="reconnect" href="/configure">← Back to setup</a>
  </div>
</body>
</html>`);
});

module.exports = router;
