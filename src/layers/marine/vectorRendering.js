import { loadLandMask } from './landMask.js';
import {
  canvasOf,
  findQuery,
  findCamera,
} from '../../render/rendererOf.js';

import {
  buildMarineVectorGrid,
  VECTOR_GRID_STYLE as style,
} from './vectorGrid.js';

export function createMarineVectorRendering({ getViewer }) {
  let canvas = null;
  let ctx = null;
  let field = null;
  let vectors = [];
  let paused = false;
  let frame = null;
  let offStart = null;
  let offEnd = null;
  let observer = null;
  let moving = false;
  let clock = 0;
  let previous = 0;

  function rebuild() {
    loadLandMask().then(() => {
      if (canvas && field) rebuildMasked();
    }).catch(error => {
      console.warn('[Marine] Land mask:', error.message);
    });
  }

  function rebuildMasked() {
    const viewer = getViewer();
    const base = canvasOf(viewer);
    if (!canvas || !base || !field) return;

    const width = base.clientWidth;
    const height = base.clientHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    canvas.style.width = width + 'px';
    canvas.style.height = height + 'px';

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    vectors = buildMarineVectorGrid(
      field, findQuery(viewer), width, height
    );
  }

  function draw(now) {
    if (!canvas || !ctx) return;

    const dt = previous
      ? Math.min((now - previous) / 1000, 0.1)
      : 0;

    previous = now;

    if (!paused && !moving) clock += dt;

    ctx.clearRect(0, 0, canvas.clientWidth, canvas.clientHeight);

    if (!moving) {
      ctx.lineWidth = style.widthPx;
      ctx.lineCap = 'round';

      for (const v of vectors) {
        const x = v.x - v.ux * v.length / 2;
        const y = v.y - v.uy * v.length / 2;

        ctx.strokeStyle = style.color;
        ctx.globalAlpha = 0.40;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(
          x + v.ux * v.length,
          y + v.uy * v.length
        );
        ctx.stroke();

        const phase = (
          clock * 0.5
        ) % 1;

        const end = phase * v.length;
        const start = Math.max(
          0, end - v.length * style.leadRatio
        );

        ctx.globalAlpha = 1;
        ctx.strokeStyle = style.leadColor;
        ctx.beginPath();
        ctx.moveTo(
          x + v.ux * start,
          y + v.uy * start
        );
        ctx.lineTo(
          x + v.ux * end,
          y + v.uy * end
        );
        ctx.stroke();
      }
    }

    ctx.globalAlpha = 1;
    frame = requestAnimationFrame(draw);
  }

  function mount() {
    if (canvas) return true;

    const viewer = getViewer();
    const base = canvasOf(viewer);
    const parent = base?.parentElement;

    if (!parent) return false;

    canvas = document.createElement('canvas');

    Object.assign(canvas.style, {
      position: 'absolute',
      top: '0',
      left: '0',
      pointerEvents: 'none',
      zIndex: '2',
    });

    parent.appendChild(canvas);
    ctx = canvas.getContext('2d');

    if (!ctx) {
      canvas.remove();
      canvas = null;
      return false;
    }

    const camera = findCamera(viewer);

    offStart = camera?.on('moveStart', () => {
      moving = true;
    });

    offEnd = camera?.on('moveEnd', () => {
      moving = false;
      rebuild();
    });

    observer = new ResizeObserver(rebuild);
    observer.observe(base);

    frame = requestAnimationFrame(draw);
    return true;
  }

  function clear() {
    field = null;
    vectors = [];
    moving = false;
    previous = 0;

    if (frame !== null)
      cancelAnimationFrame(frame);

    frame = null;

    if (typeof offStart === 'function') offStart();
    if (typeof offEnd === 'function') offEnd();

    offStart = null;
    offEnd = null;

    observer?.disconnect();
    observer = null;

    canvas?.remove();
    canvas = null;
    ctx = null;
  }

  return {
    setField(next) {
      field = next;
      if (mount()) rebuild();
    },

    setPaused(value) {
      paused = Boolean(value);
    },

    clear,
    destroy: clear,
  };
}
