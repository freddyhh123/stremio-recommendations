require('dotenv').config();
const express = require('express');
const path = require('path');
const logger = require('./logger');

const configureRouter = require('./routes/configure');
const addonRouter    = require('./routes/addon');

const PORT = process.env.PORT || 11470;

const app = express();

app.use(express.json());
app.use(express.urlencoded({ extended: false }));
app.use(express.static(path.join(__dirname, '..', 'public')));

// Config UI + Trakt OAuth
app.use('/configure', configureRouter);

// Stremio addon routes — each user gets their own namespaced URL
app.use('/:userId', addonRouter);

// Health check
app.get('/health', (_req, res) => res.json({ status: 'ok', service: 'clivemind' }));

// Root redirect
app.get('/', (_req, res) => res.redirect('/configure'));

app.listen(PORT, () => {
  logger.info('server_started', {
    port: PORT,
    configUrl: `http://localhost:${PORT}/configure`,
  });
  console.log(`\nCliveMind running → http://localhost:${PORT}/configure\n`);
});
