import {
  findDraw,
  findFrame,
  canvasOf,
} from '../../render/rendererOf.js';

let fieldId = 0;

export function createMarineRendering({ getViewer }) {
  let handle = null;
  let paused = false;

  function clear() {
    handle?.dispose();
    handle = null;
  }

  function setField(field) {
    clear();

    const viewer = getViewer();
    const draw = findDraw(viewer);

    if (!field || !draw?.field) return false;

    const width = canvasOf(viewer)?.clientWidth || 800;

    const span = Math.max(
      (field.nx - 1) * field.dx,
      (field.ny - 1) * field.dy
    );

    const distant = span > 60;
    const regional = span > 20;

    try {
      handle = draw.field({
        kind: 'windStreamlines',
        flowType: 'ocean',
        id: `ocean-currents:${++fieldId}`,
        u: field.u,
        v: field.v,
        width: field.nx,
        height: field.ny,
        rectangle: {
          west: field.lo1,
          east: field.lo1 + (field.nx - 1) * field.dx,
          north: field.la1,
          south: field.la1 - (field.ny - 1) * field.dy,
        },
        pathBudget: width < 700
          ? 450
          : distant ? 1200 : regional ? 900 : 600,
        steps: distant ? 40 : regional ? 32 : 24,
        style: {
          color: '#39d98a',
          widthPx: distant ? 6 : regional ? 4.5 : 3.5,
          speedFactor: 1.2,
        },
        heightM: 50,
        alpha: 1,
        paused,
      });

      findFrame(viewer)?.requestRender?.('marine');
      return true;
    } catch (error) {
      console.warn('[Marine] Rendering:', error.message);
      clear();
      return false;
    }
  }

  return {
    setField,
    clear,
    destroy: clear,
    setPaused(value) {
      paused = Boolean(value);
      handle?.update({ paused });
    },
  };
}
