export function createInpeSource({
  fetchImpl = (...args) => fetch(...args),
} = {}) {
  return {
    async getSnapshot({ signal } = {}) {
      const response = await fetchImpl('/api/inpe', {
        signal,
        cache: 'no-store',
      });

      if (!response.ok)
        throw new Error(`INPE HTTP ${response.status}`);

      const payload = await response.json();

      if (!Array.isArray(payload.fires))
        throw new Error('Invalid INPE payload');

      return payload;
    },
  };
}
