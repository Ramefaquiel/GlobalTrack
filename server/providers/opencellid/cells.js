import { readFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';

const STEP = 0.25;
const FILE = '.gev-cache/opencellid/724.csv.gz';
const RADIOS = new Set(['GSM', 'UMTS', 'LTE', 'NR']);

let database = null;
let pending = null;

function bucket(lat, lon) {
  return `${Math.floor(lat / STEP)}:${Math.floor(lon / STEP)}`;
}

export async function loadCells() {
  if (database) return database;
  if (pending) return pending;

  pending = (async () => {
    const compressed = await readFile(FILE);
    const csv = gunzipSync(compressed, {
      maxOutputLength: 64 * 1024 * 1024
    }).toString('utf8');

    const rows = [];
    const index = new Map();

    for (const line of csv.split(/\r?\n/)) {
      const r = line.split(',');
      if (r.length < 14 || !RADIOS.has(r[0])) continue;

      const lon = Number(r[6]);
      const lat = Number(r[7]);

      if (!r[6] || !r[7] ||
          !Number.isFinite(lat) ||
          !Number.isFinite(lon) ||
          Math.abs(lat) > 90 ||
          Math.abs(lon) > 180) continue;

      const cell = {
        id: `${r[0]}:${r[1]}:${r[2]}:${r[3]}:${r[4]}`,
        radio: r[0],
        mcc: Number(r[1]),
        mnc: Number(r[2]),
        lac: Number(r[3]),
        cellId: Number(r[4]),
        lon,
        lat,
        range: Number(r[8]),
        samples: Number(r[9]),
        estimated: r[10] === '1',
        created: Number(r[11]),
        updated: Number(r[12]),
        signal: Number(r[13]) || null
      };

      rows.push(cell);

      const key = bucket(lat, lon);
      if (!index.has(key)) index.set(key, []);
      index.get(key).push(cell);
    }

    database = { rows, index };
    return database;
  })().finally(() => {
    pending = null;
  });

  return pending;
}

export async function queryCells({
  south, north, west, east,
  radio, mnc, minSamples = 0,
  limit = 3000
}) {
  const { index } = await loadCells();
  const matches = [];

  for (const cells of index.values()) {
    for (const c of cells) {
      if (c.lat < south || c.lat > north) continue;

      const inside = west <= east
        ? c.lon >= west && c.lon <= east
        : c.lon >= west || c.lon <= east;

      if (!inside) continue;
      if (radio && c.radio !== radio) continue;
      if (mnc != null && c.mnc !== mnc) continue;
      if (c.samples < minSamples) continue;

      matches.push(c);
    }
  }

  matches.sort((a, b) =>
    b.samples - a.samples || b.updated - a.updated
  );

  return {
    source: 'OpenCellID',
    coverage: 'BR',
    total: matches.length,
    truncated: matches.length > limit,
    cells: matches.slice(0, limit)
  };
}
