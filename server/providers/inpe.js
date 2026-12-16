import { fetchInpeFires } from './inpe/fires.js';

const TTL = 10 * 60 * 1000;
const DAY = 24 * 60 * 60 * 1000;

export function inpeProxy() {
  let cache = null;
  let pending = null;
  let retryAt = 0;

  function snapshot(stale = false) {
    const now = Date.now();
    const fires = cache.fires.filter(
      f => f.timestamp >= now - DAY && f.timestamp <= now
    );

    return {
      ...cache,
      fires,
      count: fires.length,
      ttlMs: TTL,
      stale,
    };
  }

  async function handler(req, res, next) {
    const url = new URL(req.url, 'http://localhost');

    if (url.pathname !== '/api/inpe') return next();

    function send(status, data) {
      if (res.destroyed) return;
      res.writeHead(status, {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
      });
      res.end(JSON.stringify(data));
    }

    if (req.method !== 'GET')
      return send(405, { error: 'method_not_allowed' });

    if (cache && Date.now() - cache.fetchedAt < TTL)
      return send(200, snapshot());

    if (Date.now() < retryAt)
      return cache
        ? send(200, snapshot(true))
        : send(503, { error: 'inpe_unavailable' });

    try {
      if (!pending) {
        pending = fetchInpeFires()
          .then(data => {
            cache = data;
            return data;
          })
          .catch(error => {
            retryAt = Date.now() + 60000;
            throw error;
          })
          .finally(() => {
            pending = null;
          });
      }

      await pending;
      return send(200, snapshot());
    } catch (error) {
      console.warn('[INPE]', error.message);

      if (cache) return send(200, snapshot(true));

      return send(503, { error: 'inpe_unavailable' });
    }
  }

  return {
    name: 'inpe-fires',
    configureServer({ middlewares }) {
      middlewares.use(handler);
    },
    configurePreviewServer({ middlewares }) {
      middlewares.use(handler);
    },
  };
}
