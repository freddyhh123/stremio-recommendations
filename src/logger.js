const LEVELS = { debug: 0, info: 1, warn: 2, error: 3 };
const MIN_LEVEL = LEVELS[process.env.LOG_LEVEL] ?? LEVELS.info;

function log(level, message, fields = {}) {
  if (LEVELS[level] < MIN_LEVEL) return;
  const entry = { ts: new Date().toISOString(), level, message, ...fields };
  const out = level === 'error' ? process.stderr : process.stdout;
  out.write(JSON.stringify(entry) + '\n');
}

module.exports = {
  debug: (msg, fields) => log('debug', msg, fields),
  info:  (msg, fields) => log('info',  msg, fields),
  warn:  (msg, fields) => log('warn',  msg, fields),
  error: (msg, fields) => log('error', msg, fields),
};
