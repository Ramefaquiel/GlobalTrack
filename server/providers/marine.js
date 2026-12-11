import { fetchRegionalMarine, fetchRegionalMarineGrid } from './regional/marine.js';

export function marineProxy() {
  const cache = new Map();
  const pending = new Map();
  const TTL = 15 * 60_000;
  const MAX_CACHE = 500;
  const MAX_PENDING = 4;

  const configuredBudget = Number(process.env.MARINE_DAILY_BUDGET);
  const DAILY_BUDGET =
    Number.isFinite(configuredBudget) && configuredBudget > 0
      ? Math.floor(configuredBudget)
      : 5000;

  const GRID_MIN_INTERVAL = 30_000;

  let budgetDay = '';
  let usedUnits = 0;
  let lastGridRequest = -Infinity;

  function reserveBudget(units) {
    const day = new Date().toISOString().slice(0, 10);

    if (day !== budgetDay) {
      budgetDay = day;
      usedUnits = 0;
    }

    if (usedUnits + units > DAILY_BUDGET)
      return false;

    usedUnits += units;
    return true;
  }

  function limited(res, cached, reason) {
    if (cached) {
      return json(res, 200, {
        ...cached.data,
        stale: true,
        cachedAt: cached.at,
        warning: reason,
      });
    }

    return json(res, 429, { error: reason });
  }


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

        if (!reserveBudget(2))
          return limited(res, cached, 'marine_daily_budget');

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


  const gridCache = new Map();
  const gridPending = new Map();
  const GRID_TTL = 60 * 60_000;
  const MAX_GRID_CACHE = 100;

  async function gridHandler(req, res) {
    if (req.method !== 'GET')
      return json(res, 405, { error: 'method_not_allowed' });

    try {
      const url = new URL(req.url, 'http://localhost');
      const q = url.searchParams;
      const keys = ['south', 'north', 'west', 'east'];

      if (
        url.pathname !== '/' ||
        req.url.length > 512 ||
        [...q.keys()].some(k => !keys.includes(k)) ||
        keys.some(k => q.getAll(k).length !== 1 || !q.get(k)?.trim())
      ) return json(res, 400, { error: 'invalid_query' });

      const [south, north, west, east] =
        keys.map(k => Number(q.get(k)));

      if (
        ![south, north, west, east].every(Number.isFinite) ||
        south < -90 || north > 90 ||
        west < -180 || east > 180 ||
        south >= north || west >= east
      ) return json(res, 400, { error: 'invalid_bounds' });

      const nx = 10;
      const ny = 10;
      const dx = (east - west) / (nx - 1);
      const dy = (north - south) / (ny - 1);

      const key = [south, north, west, east].join(',');
      const cached = gridCache.get(key);

      if (cached && Date.now() - cached.at < GRID_TTL)
        return json(res, 200, cached.data);

      if (!gridPending.has(key)) {
        if (gridPending.size >= 2)
          return json(res, 429, { error: 'marine_busy' });

        if (Date.now() - lastGridRequest < GRID_MIN_INTERVAL)
          return limited(res, cached, 'marine_grid_cooldown');

        if (!reserveBudget(nx * ny))
          return limited(res, cached, 'marine_daily_budget');

        lastGridRequest = Date.now();

        const points = [];

        for (let y = 0; y < ny; y++) {
          for (let x = 0; x < nx; x++) {
            points.push({
              latitude: north - y * dy,
              longitude: west + x * dx,
            });
          }
        }

        gridPending.set(key,
          fetchRegionalMarineGrid(points)
            .finally(() => gridPending.delete(key))
        );
      }

      const rows = await gridPending.get(key);

      if (!rows)
        return json(res, 503, { error: 'marine_unavailable' });

      const data = {
        source: 'open-meteo-marine',
        grid: { nx, ny, lo1: west, la1: north, dx, dy },
        units: {
          currentSpeed: 'm/s',
          currentDirection: 'degree',
          seaSurfaceTemperature: 'C',
          waveHeight: 'm',
        },
        rows,
      };

      gridCache.delete(key);

      while (gridCache.size >= MAX_GRID_CACHE)
        gridCache.delete(gridCache.keys().next().value);

      gridCache.set(key, { at: Date.now(), data });

      return json(res, 200, data);
    } catch {
      return json(res, 503, { error: 'marine_unavailable' });
    }
  }

  return {
    name: 'marine',
    configureServer({ middlewares }) {
      middlewares.use('/api/marine/grid', gridHandler);
      middlewares.use('/api/marine', handler);
    },
    configurePreviewServer({ middlewares }) {
      middlewares.use('/api/marine/grid', gridHandler);
      middlewares.use('/api/marine', handler);
    },
  };
}
