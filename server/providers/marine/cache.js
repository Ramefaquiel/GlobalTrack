import { fetchGlobalWaves } from './waves.js';

const TTL = 3 * 3600000;
const RETRY_INTERVAL = 60000;

export function createGlobalWaveCache({
  fetchImpl = fetchGlobalWaves,
  now = Date.now
} = {}) {
  let snapshot = null;
  let pending = null;
  let lastAttempt = -Infinity;

  async function getSnapshot() {
    const time = now();

    if (snapshot && time - snapshot.fetchedAt < TTL)
      return { ...snapshot, stale: false };

    if (!pending) {
      if (time - lastAttempt < RETRY_INTERVAL) {
        if (snapshot)
          return { ...snapshot, stale: true };

        throw new Error('Wave refresh cooldown');
      }

      lastAttempt = time;

      pending = Promise.resolve()
        .then(() => fetchImpl())
        .then(result => {
          snapshot = result;
          return result;
        })
        .finally(() => {
          pending = null;
        });
    }

    try {
      const result = await pending;
      return { ...result, stale: false };
    } catch (error) {
      if (snapshot)
        return { ...snapshot, stale: true };

      throw error;
    }
  }

  return { getSnapshot };
}
