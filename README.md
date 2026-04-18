# CliveMind

A self-hosted Stremio addon that delivers personalised movie and TV recommendations by building a taste profile from your watch history — no paid ML services required.

## How it works

1. You connect your **Trakt** account via OAuth (and optionally your **Letterboxd** username).
2. CliveMind fetches your watch history, ratings, and play counts, then enriches each item with TMDB genre, keyword, director, and cast data.
3. A **weighted taste profile** is built — genres and keywords you watch more and rate higher carry more influence; recent watches decay less than older ones.
4. Three personalised catalogs appear inside Stremio and refresh automatically in the background every two hours.

### Recommendation catalogs

| Catalog | Logic |
|---|---|
| **✦ Recommended for You** | Blended score: Trakt recs + TMDB Discover filtered by your top genres/keywords + TMDB trending, all ranked against your taste profile |
| **Because You Watched…** | TMDB's item-level recommendations seeded from your highest-rated recent watches |
| **Trending in Your Genres** | TMDB weekly trending filtered to your dominant genres, unseen titles only |

### Scoring formula

```
final_score =
  genre_match    × 0.30   — dot product of item genres vs profile
  keyword_match  × 0.25   — dot product of item keywords vs profile
  director_match × 0.15   — loyalty bonus for familiar directors
  actor_match    × 0.10   — bonus for familiar cast
  source_bonus   × 0.20   — Trakt rec > TMDB rec > Discover > Trending
  popularity     × 0.05   — TMDB popularity, normalised
```

Items rated below 6.0 on TMDB are excluded. Already-watched titles are always filtered out.

### Multi-user

Each user gets a unique URL (`/{uuid}/manifest.json`) generated after OAuth. Multiple people can run separate addon instances from the same server.

---

## Prerequisites

- **Node.js v22.5+** (built-in `node:sqlite` required; v24 recommended)
- A free **Trakt** developer app — [register here](https://trakt.tv/oauth/applications/new)
- A free **TMDB** API key — [get one here](https://www.themoviedb.org/settings/api)
- Optionally, a **Letterboxd** username (public diary RSS, no API key needed)

---

## Installation

```bash
git clone https://github.com/your-username/stremio-recommendations
cd stremio-recommendations
npm install
cp .env.example .env
```

### Configure environment variables

Edit `.env`:

```env
PORT=11470
BASE_URL=http://localhost:11470        # Change to your public URL when hosting

TMDB_API_KEY=your_tmdb_api_key
TMDB_READ_TOKEN=your_tmdb_read_access_token

TRAKT_CLIENT_ID=your_trakt_client_id
TRAKT_CLIENT_SECRET=your_trakt_client_secret
```

**Trakt app setup:**
1. Go to [trakt.tv/oauth/applications/new](https://trakt.tv/oauth/applications/new)
2. Name: `CliveMind`
3. Redirect URI: `http://localhost:11470/configure/callback` (or your public URL)
4. Copy the client ID and secret into `.env`

---

## Running

```bash
# Development (auto-restarts on file changes)
npm run dev

# Production
npm start
```

Then open `http://localhost:11470/configure` in your browser.

---

## Setup flow

1. Open `http://localhost:11470/configure`
2. Optionally enter your Letterboxd username
3. Click **Connect with Trakt** — authorise the app on trakt.tv
4. You're redirected back with your personal install URL
5. Click **Install in Stremio** or paste the URL into Stremio → Addons → Install from URL

---

## Caching

| Data | TTL |
|---|---|
| TMDB item metadata (genres, keywords, cast) | 7 days |
| Taste profile | 1 hour |
| Recommendation results | 2 hours |
| Trakt history | Fetched on profile rebuild |

Stale results are served instantly while a fresh build runs in the background — no spinner in Stremio.

---

## Hosting (optional)

To share the addon or access it across devices, deploy to any Node.js host:

- **Railway** — `railway up` after linking the repo
- **Render** — connect the GitHub repo, set env vars in the dashboard
- **VPS** — run with `pm2 start npm -- start` and reverse-proxy with nginx

Update `BASE_URL` in `.env` to your public domain and update the Trakt app's redirect URI to match.

---

## Project structure

```
src/
├── index.js              — Express entry point
├── db.js                 — SQLite setup (node:sqlite)
├── logger.js             — Structured JSON logger
├── cache.js              — TTL cache layer (SQLite-backed)
├── services/
│   ├── tmdb.js           — TMDB API client
│   ├── trakt.js          — Trakt API client + OAuth helpers
│   └── letterboxd.js     — Letterboxd RSS diary parser
├── engine/
│   ├── profile.js        — Taste profile builder
│   ├── candidates.js     — Candidate generation (Trakt + TMDB Discover + Trending)
│   └── scorer.js         — Weighted scoring and ranking
└── routes/
    ├── configure.js      — OAuth flow + config UI routes
    └── addon.js          — Stremio addon protocol routes (/{uuid}/...)
public/
└── configure.html        — Setup UI
```

---

## Third-party services used

| Service | Purpose | Cost |
|---|---|---|
| [TMDB](https://www.themoviedb.org/) | Metadata, keywords, discover, recommendations, trending | Free |
| [Trakt.tv](https://trakt.tv/) | Watch history, ratings, built-in recommendations | Free |
| [Letterboxd](https://letterboxd.com/) | Supplemental watch history via public RSS | Free, optional |

No paid APIs, no ML services, no external databases.

---

## Contributing

Pull requests welcome. Please follow the project's engineering constitution — single-responsibility modules, explicit error handling, structured logging, no silent catch blocks.
