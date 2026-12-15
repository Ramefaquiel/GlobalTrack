import { isLand } from './landMask.js';
import {
  fromDegrees,
  toLonLatH,
} from '../../geo/ellipsoid.js';

import { sampleCurrent } from './model.js';

export const VECTOR_GRID_STYLE = Object.freeze({
  cellSize: 60,
  widthPx: 5,
  maxLengthRatio: 0.85,
  referenceSpeed: 1.5,
  minSpeed: 0.01,
  leadRatio: 0.40,
  color: '#39d98a',
  leadColor: '#edfff4',
});

export function buildMarineVectorGrid(
  field,
  query,
  width,
  height,
  style = VECTOR_GRID_STYLE
) {
  if (!field || !query ||
      !(width > 0) || !(height > 0))
    return [];

  const vectors = [];
  const size = style.cellSize;

  for (let y = size / 2; y < height; y += size) {
    for (let x = size / 2; x < width; x += size) {

      const position = query.pickEllipsoid(x, y);
      if (!position) continue;

      const ground = toLonLatH(position);
      if (!ground) continue;

      const { lon, lat } = ground;
      if (isLand(lat, lon)) continue;
      const current = sampleCurrent(field, lon, lat);

      if (!current || current.speed < style.minSpeed)
        continue;

      const cosLat = Math.cos(lat * Math.PI / 180);

      if (Math.abs(cosLat) < 0.01) continue;

      const ahead = fromDegrees(
        lon + current.u / current.speed * 0.01 / cosLat,
        lat + current.v / current.speed * 0.01,
        0
      );

      const projected = query.project(ahead);
      const center = query.project(position);

      if (!projected || !center) continue;

      const dx = projected.x - center.x;
      const dy = projected.y - center.y;
      const norm = Math.hypot(dx, dy);

      if (!Number.isFinite(norm) || norm < 1e-8)
        continue;

      const length =
        size * style.maxLengthRatio *
        Math.min(1, current.speed / style.referenceSpeed);

      const ux = dx / norm;
      const uy = dy / norm;

      vectors.push({
        x,
        y,
        ux,
        uy,
        length,
        speed: current.speed,
        lon,
        lat,
        phase: ((x + y * 17) * 0.61803398875) % 1,
      });
    }
  }

  return vectors;
}
