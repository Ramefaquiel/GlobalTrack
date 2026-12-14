import { findDraw, findFrame } from '../../render/rendererOf.js';
import { fromDegrees } from '../../geo/ellipsoid.js';
import {
  SPATIAL_FACILITY_SCALE_BY_DISTANCE,
} from '../../data/spatialHierarchy.js';
import {
  createTsunamiSource,
  tsunamiAccent,
} from './source.js';

import {
  selectedCard,
  SELECTED_CARD_SOURCE_OPTIONS,
} from '../../overlays/worldOverlayTokens.js';
import {
  isTrackingClickGesture,
  isTrackingSelectionGesture,
} from '../../data/trackingClickGesture.js';

const CARD_SOURCE = 'tsunami-selected-card';
let instances = 0;

function tsunamiIcon(color) {
  return {
    svg: `<svg xmlns="http://www.w3.org/2000/svg"
      width="48" height="48" viewBox="0 0 48 48">
      <circle cx="24" cy="24" r="21"
        fill="#111827" stroke="${color}" stroke-width="2"/>
      <path d="M7 29 Q14 29 19 15 Q27 5 35 19
        Q26 15 28 24 Q32 30 41 28
        M7 35 Q15 30 24 35 T41 35"
        fill="none" stroke="${color}"
        stroke-width="3" stroke-linecap="round"/>
    </svg>`,
  };
}

export function createTsunamiLayer({
  source = createTsunamiSource(),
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
  let feedStatus = 'waiting';
  let removeClick = null;
  let selectedId = null;
  let expiryTimer = null;

  function scheduleExpiry() {
    clearTimeout(expiryTimer);
    expiryTimer = null;

    if (!enabled) return;

    const now = Date.now();

    const expirations = records
      .filter(row => row.active && !row.cancelled &&
        Number.isFinite(row.expires) && row.expires > now)
      .map(row => row.expires);

    if (!expirations.length) return;

    const delay = Math.min(
      Math.min(...expirations) - now + 100,
      2147483647
    );

    expiryTimer = setTimeout(() => {
      if (!enabled) return;

      render();

      if (selectedId) {
        const selected = records.find(
          row => row.id === selectedId
        );
        if (selected) publishCard(selected);
      }

      scheduleExpiry();
    }, delay);
  }

  function clearSelection() {
    selectedId = null;
    overlayHost?.setEntries(
      CARD_SOURCE, [], SELECTED_CARD_SOURCE_OPTIONS
    );
  }

  function publishCard(event) {
    selectedId = event.id;
    const active = event.active &&
      !event.cancelled && event.expires > Date.now();
    const status = event.cancelled ? 'Cancelled' :
      active ? 'Current bulletin' :
      Number.isFinite(event.expires) &&
      event.expires <= Date.now() ? 'Expired' : 'Not verified';
    const link = 'https://www.tsunami.gov';

    const card = selectedCard({
      id: `tsunami-card:${event.id}`,
      interactive: true,
      title: event.location,
      details: [
        `NOAA · ${event.center}`,
        `${event.category} · ${status}`,
        `Magnitude: ${event.magnitude ?? 'Unknown'}`,
        `Depth: ${event.depth || 'Unknown'}`,
        `Epicenter: ${event.lat.toFixed(3)}, ${event.lon.toFixed(3)}`,
        `Issued: ${Number.isFinite(event.sent) ?
          new Date(event.sent).toISOString().slice(0, 16) + ' UTC' :
          'Unknown'}`,
      ],
      accent: tsunamiAccent(event),
      position: fromDegrees(event.lon, event.lat),
    });

    card.accessibilityLabel = `Open NOAA bulletin: ${event.location}`;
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
            'https://www.tsunami.gov'
          );
        }
        return;
      }

      if (top) return;

      const hit = click.hit;
      if (hit && !hit.surface && hit.set === markers?.id) {
        const event = records.find(
          row => `tsunami:${row.id}` === hit.id
        );
        if (event) {
          publishCard(event);
          return;
        }
      }

      const pickId = picking.resolvePickId(hit);
      if (pickId &&
          picking.isOwnedByOtherLayer('tsunami-alerts', pickId)) return;

      if (clean) clearSelection();
    });
  }

  function render() {
    markers?.set(records.map(event => ({
      id: `tsunami:${event.id}`,
      pos: fromDegrees(event.lon, event.lat, 0),
      image: tsunamiIcon(tsunamiAccent(event)),
      size: [28, 28],
      scale: 1,
      scaleByDistance: SPATIAL_FACILITY_SCALE_BY_DISTANCE,
      color: [1, 1, 1, 1],
      anchor: 'center',
      disableDepthTest: Number.POSITIVE_INFINITY,
      show: true,
    })));

    findFrame(viewer)?.requestRender?.('tsunami-alerts');
  }

  const layer = {
    id: 'tsunami-alerts',
    name: 'Tsunami Alerts',
    icon: '🌊',
    source: 'NOAA',
    updateInterval: 5 * 60_000,

    init(nextViewer) {
      viewer = nextViewer;
      markers = findDraw(viewer).icons({
        id: `tsunami-markers:${++instances}`,
        show: false,
        horizonCull: true,
      });
    },

    enable() {
      enabled = true;
      installClickHandler();
      if (markers) markers.show = true;
      render();
      scheduleExpiry();
    },

    disable() {
      enabled = false;
      clearTimeout(expiryTimer);
      expiryTimer = null;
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
        const snapshot = await source.getSnapshot({
          signal: controller.signal,
        });

        if (!enabled || controller.signal.aborted ||
            request !== controller)
          return false;

        records = snapshot.rows;
        feedStatus = snapshot.status;
        if (selectedId) {
          const selected = records.find(row => row.id === selectedId);
          if (selected) publishCard(selected);
          else clearSelection();
        }
        render();
        scheduleExpiry();
        lastUpdate = Date.now();
        error = null;
        return true;

      } catch (cause) {
        if (controller.signal.aborted ||
            request !== controller)
          return false;

        error = cause?.message || 'NOAA unavailable';
        feedStatus = 'unavailable';
        clearTimeout(expiryTimer);
        expiryTimer = null;
        records = [];
        clearSelection();
        render();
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
        info: error || (feedStatus === 'partial'
          ? 'NOAA: partial coverage'
          : 'NOAA: ' + feedStatus + ' · Gray: expired/cancelled'),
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
