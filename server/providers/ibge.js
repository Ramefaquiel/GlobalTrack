import { fetchIbgeMunicipalities } from './ibge/municipalities.js';

const TTL = 24 * 60 * 60 * 1000;
const cache = new Map();
const pending = new Map();

export function ibgeProxy() {
  async function middleware(req, res, next) {
    const url = new URL(req.url, 'http://localhost');

    if (url.pathname !== '/api/ibge/municipios') {
      return next();
    }

    function send(status, data) {
      res.statusCode = status;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(data));
    }

    if (req.method !== 'GET') {
      return send(405, { error: 'method_not_allowed' });
    }

    const uf = Number(url.searchParams.get('uf'));
    const states = [
      11,12,13,14,15,16,17,
      21,22,23,24,25,26,27,28,29,
      31,32,33,35,41,42,43,50,51,52,53
    ];

    if (!states.includes(uf)) {
      return send(400, { error: 'invalid_state' });
    }

    const saved = cache.get(uf);

    if (saved && Date.now() - saved.time < TTL) {
      return send(200, saved.data);
    }

    try {
      if (!pending.has(uf)) {
        if (pending.size >= 3) {
          return send(429, { error: 'ibge_busy' });
        }

        pending.set(uf,
          fetchIbgeMunicipalities(uf)
            .then(data => {
              cache.set(uf, { data, time: Date.now() });
              return data;
            })
            .finally(() => pending.delete(uf))
        );
      }

      return send(200, await pending.get(uf));
    } catch (error) {
      console.warn('[IBGE]', error.message);

      if (saved) return send(200, saved.data);

      return send(503, { error: 'ibge_unavailable' });
    }
  }

  return {
    name: 'ibge-proxy',
    configureServer(server) {
      server.middlewares.use(middleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware);
    }
  };
}
