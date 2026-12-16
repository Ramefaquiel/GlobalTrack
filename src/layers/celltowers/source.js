const COLORS = {
  Vivo: '#9333ea',
  Claro: '#ef4444',
  TIM: '#2563eb',
  Oi: '#eab308',
  Other: '#9ca3af',
};

export function cellOperator(cell) {
  if (cell.mcc !== 724) return `MNC ${cell.mnc}`;

  if ([6, 10, 11, 23].includes(cell.mnc)) return 'Vivo';
  if ([5].includes(cell.mnc)) return 'Claro';
  if ([2, 3, 4].includes(cell.mnc)) return 'TIM';
  if ([16, 31].includes(cell.mnc)) return 'Oi';

  return `MNC ${cell.mnc}`;
}

export function cellAccent(cell) {
  return COLORS[cellOperator(cell)] || COLORS.Other;
}

export function cellTechnology(radio) {
  return {
    GSM: '2G',
    UMTS: '3G',
    LTE: '4G',
    NR: '5G',
  }[radio] || radio;
}

export function createCellTowerSource({
  fetchImpl = (...args) => fetch(...args),
} = {}) {
  return {
    async getSnapshot({
      bounds,
      radio,
      mnc,
      minSamples = 0,
      limit = 3000,
      signal,
    } = {}) {
      const params = new URLSearchParams({
        south: bounds.south,
        north: bounds.north,
        west: bounds.west,
        east: bounds.east,
        minSamples,
        limit,
      });

      if (radio) params.set('radio', radio);
      if (mnc != null) params.set('mnc', mnc);

      const response = await fetchImpl(
        `/api/celltowers?${params}`,
        { signal, cache: 'no-store' }
      );

      if (!response.ok) {
        throw new Error(`OpenCellID HTTP ${response.status}`);
      }

      const data = await response.json();

      if (!Array.isArray(data.cells)) {
        throw new Error('Invalid OpenCellID response');
      }

      return data;
    },
  };
}
