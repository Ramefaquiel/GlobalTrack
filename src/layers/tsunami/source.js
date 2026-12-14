const API_URL = '/api/tsunami';

export function tsunamiAccent(event, now = Date.now()) {
  if (!event.active || event.cancelled ||
      !Number.isFinite(event.expires) ||
      event.expires <= now)
    return '#94a3b8';

  return {
    Warning: '#dc2626',
    Advisory: '#f97316',
    Watch: '#eab308',
    Information: '#3b82f6',
  }[event.category] || '#94a3b8';
}

export function createTsunamiSource({
  fetchImpl = (...args) => globalThis.fetch(...args),
} = {}) {
  return {
    async getSnapshot({ signal } = {}) {
      signal?.throwIfAborted();

      const response = await fetchImpl(API_URL, { signal });

      if (!response.ok)
        throw new Error(`NOAA HTTP ${response.status}`);

      const payload = await response.json();

      signal?.throwIfAborted();

      if (!Array.isArray(payload.rows))
        throw new Error('Malformed tsunami response');

      const rows = payload.rows.filter(row =>
        row.id &&
        Number.isFinite(row.lat) &&
        Number.isFinite(row.lon) &&
        Math.abs(row.lat) <= 90 &&
        Math.abs(row.lon) <= 180
      );

      return {
        rows,
        status: payload.status,
        centers: payload.centers,
        fetchedAt: payload.fetchedAt,
        activeAlerts: payload.activeAlerts,
      };
    },
  };
}
