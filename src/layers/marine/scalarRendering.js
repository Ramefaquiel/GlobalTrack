import {
  findDraw,
  findFrame,
} from '../../render/rendererOf.js';

import { sampleMarineScalar } from './model.js';
import { marineColor } from './palettes.js';

let instances = 0;

export function createMarineTexture(field, kind, size = 256) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;

  const ctx = canvas.getContext('2d');
  const image = ctx.createImageData(size, size);

  const width = (field.nx - 1) * field.dx;
  const height = (field.ny - 1) * field.dy;

  for (let y = 0; y < size; y++) {
    const lat = field.la1 - (y / (size - 1)) * height;

    for (let x = 0; x < size; x++) {
      const lon = field.lo1 + (x / (size - 1)) * width;

      const value = sampleMarineScalar(
        field, lon, lat, kind
      );

      const color = marineColor(value, kind);
      const offset = (y * size + x) * 4;

      image.data.set(color, offset);
    }
  }

  ctx.putImageData(image, 0, 0);
  return canvas;
}

export function createMarineScalarRendering({
  getViewer,
  kind = 'temperature',
}) {
  let handle = null;
  let opacity = 0.65;

  function clear() {
    handle?.dispose();
    handle = null;
  }

  function setField(field) {
    clear();

    const viewer = getViewer();
    const draw = findDraw(viewer);

    if (!field || !draw?.field) return false;

    try {
      const canvas = createMarineTexture(field, kind);

      handle = draw.field({
        kind: 'rasterShell',
        id: `marine-${kind}:${++instances}`,
        image: { canvas },
        rectangle: {
          west: field.lo1,
          east: field.lo1 + (field.nx - 1) * field.dx,
          north: field.la1,
          south: field.la1 - (field.ny - 1) * field.dy,
        },
        heightM: kind === 'temperature' ? 10 : 20,
        alpha: opacity,
      });

      findFrame(viewer)?.requestRender?.('marine-scalar');
      return true;

    } catch (error) {
      console.warn('[Marine Scalar]', error.message);
      clear();
      return false;
    }
  }

  return {
    setField,
    clear,
    destroy: clear,
    setPaused() {},
    setOpacity(value) {
      if (!Number.isFinite(value)) return;
      opacity = Math.max(0, Math.min(1, value));
      handle?.update({ alpha: opacity });
    },
  };
}
