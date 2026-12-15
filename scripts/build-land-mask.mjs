import { readFileSync, writeFileSync } from 'node:fs';
import { decodeRing } from '../src/data/adminBoundaries.js';

const STEP = 0.05;
const NX = 7200;
const NY = 3600;

const pack = JSON.parse(readFileSync(
  'src/data/local_data/natural_earth/countries.json',
  'utf8'
));

const mask = new Uint8Array(NX * NY / 8);

function rasterize(rings) {
  const rows = Array.from({ length: NY }, () => []);

  for (const ring of rings) {
    for (let i = 0; i < ring.length; i++) {
      const [x1, y1] = ring[i];
      const [x2, y2] = ring[(i + 1) % ring.length];

      if (y1 === y2) continue;

      const first = Math.max(0,
        Math.ceil((Math.min(y1, y2) + 90) / STEP - 0.5));
      const last = Math.min(NY,
        Math.ceil((Math.max(y1, y2) + 90) / STEP - 0.5));

      for (let y = first; y < last; y++) {
        const lat = -90 + (y + 0.5) * STEP;
        const lon = x1 + (lat - y1) *
          (x2 - x1) / (y2 - y1);

        rows[y].push(lon);
      }
    }
  }

  for (let y = 0; y < NY; y++) {
    const xs = rows[y].sort((a, b) => a - b);

    for (let i = 0; i + 1 < xs.length; i += 2) {
      const first = Math.ceil((xs[i] + 180) / STEP - 0.5);
      const last = Math.ceil((xs[i + 1] + 180) / STEP - 0.5);

      for (let x = first; x < last; x++) {
        const col = ((x % NX) + NX) % NX;
        const index = y * NX + col;
        mask[index >> 3] |= 1 << (index & 7);
      }
    }
  }
}

console.time('Rasterizacao');

for (const feature of pack.features) {
  for (const polygon of feature.polygons ?? []) {
    rasterize(polygon.map(ring =>
      decodeRing(ring, feature.d ?? pack.meta.decimals)
    ));
  }
}

writeFileSync('public/data/land-mask.bin', mask);

console.timeEnd('Rasterizacao');
console.log('Resolucao:', STEP);
console.log('Dimensoes:', NX, NY);
console.log('Bytes:', mask.byteLength);
console.log('MiB:', mask.byteLength / 1048576);
