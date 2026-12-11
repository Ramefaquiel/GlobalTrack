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
        pathBudget: width < 700 ? 400 : 1200,
        steps: 16,
        style: {
          color: '#39d98a',
          widthPx: 2,
          speedFactor: 0.6,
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
