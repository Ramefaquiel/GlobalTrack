import {
  fetchTsunamiSnapshot,
} from './regional/tsunami.js';

const CACHE_MS = 5 * 60_000;

export function tsunamiProxy() {
  let cache = null;
  let pending = null;

  async function getSnapshot() {
    if (cache && Date.now() - cache.fetchedAt < CACHE_MS)
      return cache;

    if (!pending) {
      pending = fetchTsunamiSnapshot()
        .then(snapshot => {
          cache = snapshot;
          return snapshot;
        })
        .finally(() => {
          pending = null;
        });
    }

    return pending;
  }

  async function middleware(req, res, next) {
    const url = new URL(req.url, 'http://localhost');

    if (url.pathname !== '/api/tsunami')
      return next();

    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', 'no-store');

    if (req.method !== 'GET') {
      res.statusCode = 405;
      res.end(JSON.stringify({ error: 'Method not allowed' }));
      return;
    }

    try {
      const snapshot = await getSnapshot();
      const now = Date.now();

      const rows = snapshot.rows.map(row => ({
        ...row,
        active: row.active && row.expires > now,
      }));

      const available = snapshot.centers.filter(
        center => center.available
      ).length;

      res.statusCode = available ? 200 : 503;

      res.end(JSON.stringify({
        ...snapshot,
        rows,
        status: available === 2 ? 'live' :
          available === 1 ? 'partial' : 'unavailable',
        activeAlerts: rows.filter(row =>
          row.active &&
          ['Warning', 'Advisory', 'Watch'].includes(row.category)
        ).length,
      }));

    } catch {
      res.statusCode = 503;
      res.end(JSON.stringify({
        status: 'unavailable',
        error: 'NOAA feed unavailable',
      }));
    }
  }

  return {
    name: 'tsunami-proxy',
    configureServer(server) {
      server.middlewares.use(middleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware);
    },
  };
}
