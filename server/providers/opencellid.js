import { queryCells } from './opencellid/cells.js';

export function openCellIdProxy() {
  async function middleware(req, res, next) {
    const url = new URL(req.url, 'http://localhost');

    if (url.pathname !== '/api/celltowers') return next();

    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', 'no-store');

    function send(status, data) {
      res.statusCode = status;
      res.end(JSON.stringify(data));
    }

    if (req.method !== 'GET') {
      return send(405, { error: 'Method not allowed' });
    }

    const p = url.searchParams;

    function number(key, fallback) {
      const value = p.get(key);
      return value === null ? fallback : Number(value);
    }

    const south = number('south', -90);
    const north = number('north', 90);
    const west = number('west', -180);
    const east = number('east', 180);
    const radio = p.get('radio') || null;
    const mnc = number('mnc', null);
    const minSamples = number('minSamples', 0);
    const limit = number('limit', 3000);

    if (
      ![south, north, west, east].every(Number.isFinite) ||
      south < -90 || north > 90 || south >= north ||
      Math.abs(west) > 180 || Math.abs(east) > 180 ||
      (radio && !['GSM', 'UMTS', 'LTE', 'NR'].includes(radio)) ||
      (mnc !== null && (!Number.isInteger(mnc) || mnc < 0 || mnc > 999)) ||
      !Number.isInteger(minSamples) || minSamples < 0 ||
      !Number.isInteger(limit) || limit < 1 || limit > 10000
    ) {
      return send(400, { error: 'Invalid parameters' });
    }

    try {
      const result = await queryCells({
        south, north, west, east,
        radio, mnc, minSamples, limit
      });

      return send(200, result);
    } catch {
      return send(503, {
        error: 'OpenCellID database unavailable'
      });
    }
  }

  return {
    name: 'opencellid-proxy',
    configureServer(server) {
      server.middlewares.use(middleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware);
    }
  };
}