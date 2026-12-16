import {
  findDraw,
  findFrame,
  findCamera,
} from '../../render/rendererOf.js';

import { fromDegrees } from '../../geo/ellipsoid.js';

import {
  createCellTowerSource,
  cellOperator,
  cellAccent,
  cellTechnology,
} from './source.js';

import {
  selectedCard,
  SELECTED_CARD_SOURCE_OPTIONS,
} from '../../overlays/worldOverlayTokens.js';

const CARD_SOURCE = 'celltower-selected-card';
const REFRESH_MS = 60000;
const DEBOUNCE_MS = 1500;

function antennaIcon(color) {
  return {
    svg: `<svg xmlns="http://www.w3.org/2000/svg"
      width="48" height="48" viewBox="0 0 48 48">
      <circle cx="24" cy="24" r="22"
        fill="#111827" fill-opacity=".85"/>
      <g stroke="${color}" stroke-width="3"
        fill="none" stroke-linecap="round">
        <path d="M16 40 L24 18 L32 40 M19 32 H29"/>
        <path d="M17 10 Q9 18 17 26"/>
        <path d="M31 10 Q39 18 31 26"/>
        <path d="M10 5 Q-2 18 10 31"/>
        <path d="M38 5 Q50 18 38 31"/>
      </g>
      <circle cx="24" cy="18" r="4" fill="${color}"/>
    </svg>`,
  };
}

export function createCellTowerLayer({
  source = createCellTowerSource(),
  overlayHost = null,
  input = null,
  picking = null,
  pointer = null,
} = {}) {
  let viewer = null;
  let panel = null;
  let markers = null;
  let enabled = false;
  let moving = false;
  let loading = false;
  let records = [];
  let total = 0;
  let lastUpdate = null;
  let error = null;
  let request = null;
  let timer = null;
  let offStart = null;
  let offEnd = null;
  let offClick = null;
  let radio = null;
  let minSamples = 0;

  const notify = () => panel?.invalidate();

  function clearSelection() {
    overlayHost?.setEntries(
      CARD_SOURCE, [], SELECTED_CARD_SOURCE_OPTIONS
    );
  }

  function publishCard(c) {
    const card = selectedCard({
      id: `celltower-card:${c.id}`,
      title: `${cellOperator(c)} · ${cellTechnology(c.radio)}`,
      interactive: false,
      accent: cellAccent(c),
      position: fromDegrees(c.lon, c.lat),
      details: [
        'OpenCellID · Cellular record',
        `Cell ID: ${c.cellId}`,
        `MCC/MNC: ${c.mcc}/${c.mnc}`,
        `Range estimate: ${c.range} m`,
        `Samples: ${c.samples}`,
        `Updated: ${new Date(c.updated * 1000)
          .toISOString().slice(0, 10)}`,
        `${c.lat.toFixed(4)}, ${c.lon.toFixed(4)}`,
        'Location and coverage not guaranteed',
      ],
    });

    overlayHost?.setEntries(
      CARD_SOURCE, [card], SELECTED_CARD_SOURCE_OPTIONS
    );
    overlayHost?.setVisible(CARD_SOURCE, true);
  }

  function render() {
    markers?.set(records.map(c => ({
      id: `celltower:${c.id}`,
      pos: fromDegrees(c.lon, c.lat, 0),
      image: antennaIcon(cellAccent(c)),
      size: [22, 22],
      scale: 1,
      color: [1, 1, 1, 1],
      anchor: 'center',
      disableDepthTest: Infinity,
      show: true,
    })));

    findFrame(viewer)?.requestRender?.('celltowers');
  }

  function cancelRequest() {
    request?.abort();
    request = null;
    loading = false;
  }

  const layer = {
    id: 'celltowers',
    name: 'Cell Towers',
    icon: '📡',
    source: 'OpenCellID',
    updateInterval: REFRESH_MS,

    init(nextViewer, options = {}) {
      viewer = nextViewer;
      panel = options.panel ?? null;

      markers = findDraw(viewer).icons({
        id: 'celltower-markers',
        show: false,
        horizonCull: true,
      });
    },

    enable() {
      if (enabled) return;
      enabled = true;
      markers.show = true;

      const camera = findCamera(viewer);

      offStart = camera?.on('moveStart', () => {
        moving = true;
        clearTimeout(timer);
        cancelRequest();
      });

      offEnd = camera?.on('moveEnd', () => {
        moving = false;
        clearTimeout(timer);

        timer = setTimeout(() => {
          if (enabled) void layer.update(viewer);
        }, DEBOUNCE_MS);
      });

      if (input && picking) {
        offClick = input(viewer).onClick(click => {
          if (!enabled ||
              (pointer && !pointer.isPointerFree()))
            return;

          if (picking.clickCard(click)) return;

          const hit = click.hit;

          if (hit && !hit.surface &&
              hit.set === markers?.id) {
            const c = records.find(
              r => `celltower:${r.id}` === hit.id
            );

            if (c) publishCard(c);
            return;
          }

          clearSelection();
        });
      }

      void layer.update(viewer);
    },

    disable() {
      enabled = false;
      moving = false;
      clearTimeout(timer);
      cancelRequest();

      offStart?.();
      offEnd?.();
      offClick?.();

      offStart = offEnd = offClick = null;

      clearSelection();
      records = [];
      total = 0;
      markers?.set([]);
      if (markers) markers.show = false;

      notify();
    },

    async update(nextViewer, { signal } = {}) {
      if (!enabled || moving || signal?.aborted)
        return false;

      const bounds = findCamera(viewer)?.viewRectangle();
      if (!bounds) return false;

      let width = bounds.east - bounds.west;
      if (width < 0) width += 360;

      const span = Math.max(
        width, bounds.north - bounds.south
      );

      const limit =
        span > 30 ? 500 :
        span > 5 ? 1500 :
        span > 0.5 ? 3000 : 10000;

      cancelRequest();

      const controller = new AbortController();
      request = controller;
      loading = true;
      error = null;

      const abort = () => controller.abort();
      signal?.addEventListener('abort', abort, {
        once: true,
      });

      notify();

      try {
        const data = await source.getSnapshot({
          bounds,
          radio,
          minSamples,
          limit,
          signal: controller.signal,
        });

        if (!enabled || controller.signal.aborted ||
            request !== controller)
          return false;

        records = data.cells;
        total = data.total;
        lastUpdate = Date.now();

        clearSelection();
        render();

        return true;
      } catch (cause) {
        if (!controller.signal.aborted &&
            request === controller) {
          error = cause?.message || 'OpenCellID unavailable';
        }

        return false;
      } finally {
        signal?.removeEventListener('abort', abort);

        if (request === controller) {
          request = null;
          loading = false;
          notify();
        }
      }
    },

    setParams(params = {}) {
      if ('radio' in params) radio = params.radio;
      if ('minSamples' in params)
        minSamples = params.minSamples;

      notify();
      if (enabled) void layer.update(viewer);
    },

    getParams() {
      return { radio, minSamples };
    },

    getStats() {
      return {
        count: records.length,
        lastUpdate,
        loading,
        error,
      };
    },

    getRowControls() {
      return {
        chips: [
          ...[
            [null, 'All'],
            ['GSM', '2G'],
            ['UMTS', '3G'],
            ['LTE', '4G'],
            ['NR', '5G'],
          ].map(([value, label]) => ({
            id: label,
            label,
            active: radio === value,
            params: { radio: value },
          })),
          {
            id: 'quality',
            label: '10+ samples',
            active: minSamples === 10,
            params: {
              minSamples: minSamples === 10 ? 0 : 10,
            },
          },
        ],
        info: error || (
          loading ? 'Loading cellular records' :
          `${records.length}/${total} cells · Brazil`
        ),
      };
    },

    destroy() {
      layer.disable();
      markers?.dispose();
      markers = null;
      viewer = null;
      panel = null;
    },
  };

  return layer;
}