export const MARINE_PALETTES = {
  temperature: [
    [-2, 112, 38, 185],
    [5, 22, 71, 219],
    [10, 0, 185, 223],
    [15, 40, 189, 101],
    [20, 245, 223, 50],
    [25, 247, 139, 35],
    [30, 217, 35, 35],
    [35, 139, 0, 60],
  ],
  waves: [
    [0, 22, 59, 156],
    [1, 0, 185, 223],
    [2, 35, 189, 101],
    [4, 245, 223, 50],
    [6, 244, 122, 35],
    [8, 217, 35, 35],
    [10, 200, 32, 101],
  ],
};

export function marineColor(value, kind) {
  const palette = MARINE_PALETTES[kind];

  if (!palette || !Number.isFinite(value))
    return [0, 0, 0, 0];

  if (value <= palette[0][0])
    return [...palette[0].slice(1), 255];

  for (let i = 1; i < palette.length; i++) {
    const a = palette[i - 1];
    const b = palette[i];

    if (value <= b[0]) {
      const t = (value - a[0]) / (b[0] - a[0]);

      return [
        Math.round(a[1] + (b[1] - a[1]) * t),
        Math.round(a[2] + (b[2] - a[2]) * t),
        Math.round(a[3] + (b[3] - a[3]) * t),
        255,
      ];
    }
  }

  return [...palette.at(-1).slice(1), 255];
}
