const axios = require('axios');
const { XMLParser } = require('fast-xml-parser');

const parser = new XMLParser({ ignoreAttributes: false });

// Fetches a user's public diary RSS and returns watched film titles + dates.
// No API key needed — public RSS feed.
async function getDiary(username) {
  if (!username) return [];
  try {
    const res = await axios.get(`https://letterboxd.com/${username}/rss/`, {
      timeout: 8000,
      headers: { 'User-Agent': 'CliveMind/1.0' },
    });
    const parsed = parser.parse(res.data);
    const items = parsed?.rss?.channel?.item;
    if (!items) return [];

    const list = Array.isArray(items) ? items : [items];
    return list
      .filter(i => i['letterboxd:filmTitle'])
      .map(i => ({
        title: i['letterboxd:filmTitle'],
        year: i['letterboxd:filmYear'] ? parseInt(i['letterboxd:filmYear']) : null,
        rating: i['letterboxd:memberRating'] ? parseFloat(i['letterboxd:memberRating']) * 2 : null, // convert 0-5 → 0-10
        watchedAt: i['letterboxd:watchedDate'] ? new Date(i['letterboxd:watchedDate']).getTime() / 1000 : null,
      }));
  } catch {
    return [];
  }
}

module.exports = { getDiary };
