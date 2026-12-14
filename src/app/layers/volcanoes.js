import { createVolcanoLayer } from '../../layers/volcanoes/index.js';
import { openExternal, overlayHost } from './overlayHost.js';
import { inputFor } from '../../input/dispatcher.js';
import * as picking from '../../data/pickRegistry.js';
import {
  cockpitHoldsCamera,
  isPointerFree,
} from '../../data/inputOwnership.js';

export function createApplicationVolcanoes(options = {}) {
  return createVolcanoLayer({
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
