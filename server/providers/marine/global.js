import { createGlobalWaveCache } from './cache.js';
import { MARINE_LEVELS } from './lod.js';

export function globalMarineProxy() {
  const cache = createGlobalWaveCache();

  async function handler(req, res) {
    if (req.method !== 'GET') {
      res.writeHead(405);
      return res.end();
    }

    try {
      const url = new URL(req.url, 'http://localhost');

      const resolution = Number(
        url.searchParams.get('resolution') ?? 2
      );

      if (
        url.pathname !== '/' ||
        !MARINE_LEVELS.includes(resolution)
      ) {
        res.writeHead(400);
        return res.end('Invalid resolution');
      }

      const snapshot = await cache.getSnapshot();
      const field = snapshot.pyramid.get(resolution);

      if (!field)
        throw new Error('Resolution unavailable');

      const metadata = Buffer.from(JSON.stringify({
        source: snapshot.source,
        runTime: snapshot.runTime,
        validTime: snapshot.validTime,
        fetchedAt: snapshot.fetchedAt,
        stale: snapshot.stale,
        nx: field.nx,
        ny: field.ny,
        lo1: field.lo1,
        la1: field.la1,
        dx: field.dx,
        dy: field.dy,
        units: field.units,
        encoding: 'float32-le'
      }));

      const header = Buffer.alloc(4);
      header.writeUInt32LE(metadata.length);

      const values = Buffer.alloc(
        field.values.length * 4
      );

      for (let i = 0; i < field.values.length; i++)
        values.writeFloatLE(field.values[i], i * 4);

      const body = Buffer.concat([
        header,
        metadata,
        values
      ]);

      res.writeHead(200, {
        'Content-Type': 'application/octet-stream',
        'Content-Length': body.length,
        'Cache-Control': 'no-store'
      });

      res.end(body);

    } catch {
      res.writeHead(503, {
        'Content-Type': 'application/json'
      });

      res.end(JSON.stringify({
        error: 'global_waves_unavailable'
      }));
    }
  }

  function register({ middlewares }) {
    middlewares.use('/api/marine/waves', handler);
  }

  return {
    name: 'global-marine',
    configureServer: register,
    configurePreviewServer: register
  };
}
