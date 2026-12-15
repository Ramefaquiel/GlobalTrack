import { createMarineField } from './model.js';

export const MARINE_REFRESH_MS = 60 * 60_000;
export const MARINE_DEBOUNCE_MS = 5000;

export function normalizeMarineBounds(rect) {
  if (!rect) return null;

  const { west, east, south, north } = rect;

  if (![west, east, south, north].every(Number.isFinite))
    return null;

  if (north <= south)
    return null;

  const bounds = {
    west: east <= west ? -180 : Math.max(-180, Math.floor(west)),
    east: east <= west ? 180 : Math.min(180, Math.ceil(east)),
    south: Math.max(-80, Math.floor(south)),
    north: Math.min(89, Math.ceil(north)),
  };

  if (bounds.east <= bounds.west ||
      bounds.north <= bounds.south)
    return null;

  return bounds;
}

export function createMarineSource({
  fetchImpl = globalThis.fetch,
} = {}) {
  async function getSnapshot(rect, { signal } = {}) {
    const bounds = normalizeMarineBounds(rect);
    if (!bounds) return null;

    const params = new URLSearchParams(bounds);

    const response = await fetchImpl(
      `/api/marine/grid?${params}`,
      { signal }
    );

    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      const error = new Error(body.error || `Marine HTTP ${response.status}`);
      error.status = response.status;
      error.code = body.error;
      throw error;
    }

    const snapshot = await response.json();
    const field = createMarineField(snapshot);

    if (!field)
      throw new Error('Invalid marine grid');

    return {
      ...field,
      stale: snapshot.stale === true,
      warning: snapshot.warning ?? null,
      cachedAt: snapshot.cachedAt ?? null,
    };
  }

  return { getSnapshot };
}
