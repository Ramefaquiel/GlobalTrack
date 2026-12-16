import { createCellTowerLayer } from '../../layers/celltowers/index.js';
import { openExternal, overlayHost } from './overlayHost.js';
import { inputFor } from '../../input/dispatcher.js';
import * as picking from '../../data/pickRegistry.js';
import {
  cockpitHoldsCamera,
  isPointerFree,
} from '../../data/inputOwnership.js';

export function createApplicationCellTowers(options = {}) {
  return createCellTowerLayer({
    overlayHost,
    input: (viewer) => inputFor(viewer),
    picking,
    pointer: {
      isPointerFree: () => isPointerFree() && !cockpitHoldsCamera(),
    },
    openExternal,
    ...options,
  });
}
