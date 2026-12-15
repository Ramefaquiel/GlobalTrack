import { findCamera } from '../../render/rendererOf.js';
import { createMarineVectorRendering } from './vectorRendering.js';
import {
  createMarineSource,
  normalizeMarineBounds,
  MARINE_REFRESH_MS,
  MARINE_DEBOUNCE_MS,
} from './source.js';

export function createMarineLayer({
  feed = createMarineSource(),
  createRendering = createMarineVectorRendering,
} = {}) {
  let viewer = null;
  let rendering = null;
  let panel = null;
  let enabled = false;
  let paused = false;
  let loading = false;
  let error = null;
  let field = null;
  let lastUpdate = null;
  let lastKey = null;
  let request = null;
  let timer = null;
  let offMoveStart = null;
  let offMoveEnd = null;
  let moving = false;

  const notify = () => panel?.invalidate();

  let retryTimer = null;
  let budgetBlockedDay = null;

  function cancelRetry() {
    clearTimeout(retryTimer);
    retryTimer = null;
  }

  function scheduleRetry() {
    cancelRetry();
    retryTimer = setTimeout(() => {
      retryTimer = null;
      if (enabled && !moving)
        void layer.update(viewer);
    }, 31_000);
  }


  function cancelRequest() {
    request?.abort();
    request = null;
    loading = false;
  }

  const layer = {
    id: 'ocean-currents',
    name: 'Ocean Currents',
    icon: '🌊',
    source: 'OPEN-METEO MARINE',
    updateInterval: MARINE_REFRESH_MS,

    init(nextViewer, options = {}) {
      viewer = nextViewer;
      panel = options.panel ?? null;
      rendering = createRendering({
        getViewer: () => viewer,
      });
    },

    enable() {
      if (enabled) return;
      enabled = true;

      const camera = findCamera(viewer);

      offMoveStart = camera?.on('moveStart', () => {
        moving = true;
        cancelRetry();
        clearTimeout(timer);
        cancelRequest();
      });

      offMoveEnd = camera?.on('moveEnd', () => {
        moving = false;
        clearTimeout(timer);

        timer = setTimeout(() => {
          if (enabled) void layer.update(viewer);
        }, MARINE_DEBOUNCE_MS);
      });
    },

    disable() {
      enabled = false;
      cancelRetry();
      moving = false;
      clearTimeout(timer);
      cancelRequest();

      offMoveStart?.();
      offMoveEnd?.();

      offMoveStart = null;
      offMoveEnd = null;

      rendering?.clear();
      field = null;
      lastKey = null;
      lastUpdate = null;
      error = null;

      notify();
    },

    async update(nextViewer, { signal } = {}) {
      if (!enabled || moving || signal?.aborted)
        return false;

      const today = new Date().toISOString().slice(0, 10);

      if (budgetBlockedDay === today)
        return true;

      cancelRetry();

      const rect = findCamera(viewer)?.viewRectangle();
      const bounds = normalizeMarineBounds(rect);

      if (!bounds ||
          bounds.east - bounds.west > 360 ||
          bounds.north - bounds.south > 180) {
        cancelRequest();
        rendering?.clear();
        field = null;
        lastKey = null;
        error = 'Zoom in to view ocean currents';
        notify();
        return true;
      }

      const key = JSON.stringify(bounds);

      if (request?.key === key) return true;

      if (field && lastKey === key &&
          Date.now() - lastUpdate < MARINE_REFRESH_MS)
        return true;

      cancelRequest();

      const controller = new AbortController();
      const active = { key, abort: () => controller.abort() };

      request = active;
      loading = true;
      error = null;

      const abort = () => controller.abort();
      signal?.addEventListener('abort', abort, { once: true });

      notify();

      try {
        const snapshot = await feed.getSnapshot(bounds, {
          signal: controller.signal,
        });

        if (!enabled || controller.signal.aborted ||
            request !== active)
          return false;

        if (!snapshot)
          throw new Error('Marine data unavailable');

        field = snapshot;
        lastKey = key;
        lastUpdate = snapshot.stale ? (snapshot.cachedAt ?? 0) : Date.now();

        rendering.setPaused(paused);

        if (!rendering.setField(field))
          error = 'Ocean current rendering unavailable';

        if (snapshot.warning === 'marine_daily_budget') {
          budgetBlockedDay = today;
          error = 'Daily marine budget reached · Cached data';
        } else if (snapshot.stale) {
          lastUpdate = 0;
          error = 'Cached marine data · Refresh pending';
          scheduleRetry();
        }


        return true;
      } catch (cause) {
        if (controller.signal.aborted || request !== active)
          return false;

        if (cause?.code === 'marine_daily_budget') {
          budgetBlockedDay = today;
          error = 'Daily marine budget reached';
        } else if (cause?.code === 'marine_grid_cooldown' ||
                   cause?.code === 'marine_busy') {
          error = 'Marine update queued · Retrying in 31 seconds';
          scheduleRetry();
        } else {
          error = cause?.message || 'Marine source unavailable';
        }
        return true;
      } finally {
        signal?.removeEventListener('abort', abort);

        if (request === active) {
          request = null;
          loading = false;
          notify();
        }
      }
    },

    setParams(params = {}) {
      if (typeof params.paused === 'boolean') {
        paused = params.paused;
        rendering?.setPaused(paused);
        notify();
      }
    },

    getParams() {
      return { paused };
    },

    getStats() {
      return {
        count: field?.mask?.reduce((a, b) => a + b, 0) ?? 0,
        lastUpdate,
        loading,
        error,
        source: 'Open-Meteo Marine',
      };
    },

    getRowControls() {
      return {
        chips: [{
          id: 'motion',
          label: paused ? 'Resume' : 'Pause',
          active: paused,
          params: { paused: !paused },
        }],
        info: error || (loading
          ? 'Loading ocean currents'
          : 'Surface currents · Regional grid · Hourly refresh'),
      };
    },

    destroy() {
      layer.disable();
      rendering?.destroy();
      rendering = null;
      viewer = null;
      panel = null;
    },
  };

  return layer;
}
