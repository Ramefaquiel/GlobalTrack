import { findDraw, findFrame } from '../../render/rendererOf.js';
import { fromDegrees } from '../../geo/ellipsoid.js';
import {
  SPATIAL_FACILITY_SCALE_BY_DISTANCE,
} from '../../data/spatialHierarchy.js';
import {
  createVolcanoSource,
  volcanoAccent,
} from './source.js';

import {
  selectedCard,
  SELECTED_CARD_SOURCE_OPTIONS,
} from '../../overlays/worldOverlayTokens.js';
import {
  isTrackingClickGesture,
  isTrackingSelectionGesture,
} from '../../data/trackingClickGesture.js';

const CARD_SOURCE = 'volcano-selected-card';
let instances = 0;

function volcanoIcon(color) {
  return {
    svg: `<svg xmlns="http://www.w3.org/2000/svg"
      width="48" height="48" viewBox="0 0 48 48">
      <path d="M24 5 L44 41 H4 Z"
        fill="${color}" stroke="#111827"
        stroke-width="3" stroke-linejoin="round"/>
      <path d="M19 16 L24 22 L29 16"
        fill="none" stroke="#ffffff"
        stroke-width="2.5"/>
    </svg>`,
  };
}

export function createVolcanoLayer({
  source = createVolcanoSource(),
  overlayHost = null,
  input = null,
  picking = null,
  pointer = null,
  openExternal = null,
} = {}) {
  let viewer = null;
  let markers = null;
  let enabled = false;
  let request = null;
  let records = [];
  let lastUpdate = null;
  let error = null;
  let removeClick = null;
  let selectedId = null;

  function clearSelection() {
    selectedId = null;
    overlayHost?.setEntries(
      CARD_SOURCE, [], SELECTED_CARD_SOURCE_OPTIONS
    );
  }

  function publishCard(event) {
    selectedId = event.id;
    const days = Math.max(0,
      Math.floor((Date.now() - event.time) / 86400000));
    const link = 'https://eonet.gsfc.nasa.gov/api/v3/events/' +
      encodeURIComponent(event.id);

    const card = selectedCard({
      id: `volcano-card:${event.id}`,
      interactive: true,
      title: event.name,
      details: [
        'NASA EONET · Open event',
        `Last report: ${new Date(event.time).toISOString().slice(0, 10)}`,
        `${days} days since last report`,
        `${event.lat.toFixed(4)}, ${event.lon.toFixed(4)}`,
        'Current eruption not confirmed',
      ],
      accent: volcanoAccent(event.time),
      position: fromDegrees(event.lon, event.lat),
    });

    card.accessibilityLabel = `Open EONET report: ${event.name}`;
    card.activate = () => {
      openExternal?.(link);
      return true;
    };

    overlayHost?.setEntries(
      CARD_SOURCE, [card], SELECTED_CARD_SOURCE_OPTIONS
    );
    overlayHost?.setVisible(CARD_SOURCE, true);
  }

  function installClickHandler() {
    if (!input || !picking || !overlayHost || removeClick) return;

    removeClick = input(viewer).onClick(click => {
      if (!enabled || (pointer && !pointer.isPointerFree())) return;
      if (!isTrackingSelectionGesture(click.gesture)) return;

      const clean = isTrackingClickGesture(click.gesture);
      const top = picking.clickCard(click);

      if (top?.sourceId === CARD_SOURCE) {
        if (clean && selectedId) {
          openExternal?.(
            'https://eonet.gsfc.nasa.gov/api/v3/events/' +
            encodeURIComponent(selectedId)
          );
        }
        return;
      }

      if (top) return;

      const hit = click.hit;
      if (hit && !hit.surface && hit.set === markers?.id) {
        const event = records.find(
          row => `volcano:${row.id}` === hit.id
        );
        if (event) {
          publishCard(event);
          return;
        }
      }

      const pickId = picking.resolvePickId(hit);
      if (pickId &&
          picking.isOwnedByOtherLayer('volcanoes', pickId)) return;

      if (clean) clearSelection();
    });
  }

  function render() {
    markers?.set(records.map(event => ({
      id: `volcano:${event.id}`,
      pos: fromDegrees(event.lon, event.lat, 0),
      image: volcanoIcon(volcanoAccent(event.time)),
      size: [28, 28],
      scale: 1,
      scaleByDistance: SPATIAL_FACILITY_SCALE_BY_DISTANCE,
      color: [1, 1, 1, 1],
      anchor: 'center',
      disableDepthTest: Number.POSITIVE_INFINITY,
      show: true,
    })));

    findFrame(viewer)?.requestRender?.('volcanoes');
  }

  const layer = {
    id: 'volcanoes',
    name: 'Volcanic Activity',
    icon: '🌋',
    source: 'NASA EONET',
    updateInterval: 60 * 60_000,

    init(nextViewer) {
      viewer = nextViewer;
      markers = findDraw(viewer).icons({
        id: `volcano-markers:${++instances}`,
        show: false,
        horizonCull: true,
      });
    },

    enable() {
      enabled = true;
      installClickHandler();
      if (markers) markers.show = true;
      render();
    },

    disable() {
      enabled = false;
      removeClick?.();
      removeClick = null;
      clearSelection();
      request?.abort();
      request = null;
      if (markers) markers.show = false;
    },

    async update(nextViewer, { signal } = {}) {
      if (!enabled || signal?.aborted) return false;

      request?.abort();

      const controller = new AbortController();
      request = controller;

      const abort = () => controller.abort();
      signal?.addEventListener('abort', abort, { once: true });

      try {
        const rows = await source.getSnapshot({
          signal: controller.signal,
        });

        if (!enabled || controller.signal.aborted ||
            request !== controller)
          return false;

        records = rows;
        if (selectedId) {
          const selected = records.find(row => row.id === selectedId);
          if (selected) publishCard(selected);
          else clearSelection();
        }
        render();
        lastUpdate = Date.now();
        error = null;
        return true;

      } catch (cause) {
        if (controller.signal.aborted ||
            request !== controller)
          return false;

        error = cause?.message || 'EONET unavailable';
        return false;

      } finally {
        signal?.removeEventListener('abort', abort);
        if (request === controller) request = null;
      }
    },

    getStats() {
      return {
        count: records.length,
        lastUpdate,
        error,
      };
    },

    getRowControls() {
      return {
        info: error || 'Red: 0–7d · Orange: 7–30d · Gray: >30d',
      };
    },

    destroy() {
      layer.disable();
      markers?.dispose();
      markers = null;
      records = [];
      viewer = null;
    },
  };

  return layer;
}
