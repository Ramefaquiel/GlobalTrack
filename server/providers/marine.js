import { fetchRegionalMarine } from './regional/marine.js';

export function marineProxy() {
  const cache = new Map();
  const pending = new Map();
  const TTL = 15 * 60_000;
  const MAX_CACHE = 500;
  const MAX_PENDING = 4;

  function json(res, status, body) {
    res.writeHead(status, {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    });
    res.end(JSON.stringify(body));
  }

  async function handler(req, res) {
    if (req.method !== 'GET')
      return json(res, 405, { error: 'method_not_allowed' });

    try {
      const url = new URL(req.url, 'http://localhost');

      if (url.pathname !== '/')
        return json(res, 404, { error: 'not_found' });

      const params = url.searchParams;

      if (
        req.url.length > 256 ||
        [...params.keys()].some(k => !['lat', 'lon'].includes(k)) ||
        params.getAll('lat').length !== 1 ||
        params.getAll('lon').length !== 1 ||
        !params.get('lat')?.trim() ||
        !params.get('lon')?.trim()
      ) return json(res, 400, { error: 'invalid_query' });

      const lat = Number(params.get('lat'));
      const lon = Number(params.get('lon'));

      if (
        !Number.isFinite(lat) ||
        !Number.isFinite(lon) ||
        Math.abs(lat) > 90 ||
        Math.abs(lon) > 180
      ) return json(res, 400, { error: 'invalid_coordinates' });

      const latitude = Number(lat.toFixed(2));
      const longitude = Number(lon.toFixed(2));
      const key = `${latitude},${longitude}`;
      const cached = cache.get(key);

      if (cached && Date.now() - cached.at < TTL)
        return json(res, 200, cached.data);

      if (!pending.has(key)) {
        if (pending.size >= MAX_PENDING)
          return json(res, 429, { error: 'marine_busy' });

        pending.set(key,
          fetchRegionalMarine({ latitude, longitude })
            .finally(() => pending.delete(key))
        );
      }

      const data = await pending.get(key);

      if (!data)
        return json(res, 503, { error: 'marine_unavailable' });

      cache.delete(key);
      while (cache.size >= MAX_CACHE)
        cache.delete(cache.keys().next().value);

      cache.set(key, { at: Date.now(), data });
      return json(res, 200, data);

    } catch {
      return json(res, 503, { error: 'marine_unavailable' });
    }
  }

  return {
    name: 'marine',
    configureServer({ middlewares }) {
      middlewares.use('/api/marine', handler);
    },
    configurePreviewServer({ middlewares }) {
      middlewares.use('/api/marine', handler);
    },
  };
}
