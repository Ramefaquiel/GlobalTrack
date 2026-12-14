const API_URL =
  'https://eonet.gsfc.nasa.gov/api/v3/events?category=volcanoes&status=open';

export function normalizeVolcanoSnapshot(payload) {
  if (!Array.isArray(payload?.events)) return null;

  const records = new Map();

  for (const event of payload.events) {
    if (!event?.id || !Array.isArray(event.geometry))
      continue;

    const positions = event.geometry
      .filter(g =>
        g.type === 'Point' &&
        Array.isArray(g.coordinates) &&
        g.coordinates.length >= 2 &&
        Number.isFinite(g.coordinates[0]) &&
        Number.isFinite(g.coordinates[1]) &&
        Math.abs(g.coordinates[0]) <= 180 &&
        Math.abs(g.coordinates[1]) <= 90 &&
        Number.isFinite(Date.parse(g.date))
      )
      .sort((a, b) => Date.parse(b.date) - Date.parse(a.date));

    const latest = positions[0];
    if (!latest) continue;

    records.set(String(event.id), {
      id: String(event.id),
      name: String(event.title || 'Unknown volcano'),
      lon: latest.coordinates[0],
      lat: latest.coordinates[1],
      time: Date.parse(latest.date),
      status: 'open',
      sources: Array.isArray(event.sources)
        ? event.sources
        : [],
    });
  }

  return [...records.values()];
}

export function volcanoAccent(time, now = Date.now()) {
  const days = Math.max(0, now - time) / 86_400_000;

  if (days <= 7) return '#ef4444';
  if (days <= 30) return '#f59e0b';
  return '#94a3b8';
}

export function createVolcanoSource({
  fetchImpl = (...args) => globalThis.fetch(...args),
} = {}) {
  return {
    async getSnapshot({ signal } = {}) {
      signal?.throwIfAborted();

      const response = await fetchImpl(API_URL, { signal });

      if (!response.ok)
        throw new Error(`EONET HTTP ${response.status}`);

      const payload = await response.json();

      signal?.throwIfAborted();

      const rows = normalizeVolcanoSnapshot(payload);

      if (!rows)
        throw new Error('Malformed EONET response');

      return rows;
    },
  };
}
