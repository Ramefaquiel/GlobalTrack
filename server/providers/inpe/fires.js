import { parseCsvRows } from '../../../src/library/formats.js';
import { readResponseTextCapped } from '../common/http.js';

const BASE = 'https://dataserver-coids.inpe.br/queimadas/queimadas/focos/csv';
const DAY = 86400000;
const TEN_MIN = 600000;

async function download(path) {
  const signal = AbortSignal.timeout(30000);
  const response = await fetch(`${BASE}/${path}`, {
    signal,
    redirect: 'error',
  });

  if (!response.ok)
    throw new Error(`INPE HTTP ${response.status}`);

  return readResponseTextCapped(
    response, 32 * 1024 * 1024, signal
  );
}

function number(value) {
  if (value == null || !String(value).trim()) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export function parseInpeCsv(text) {
  const [header, ...rows] = parseCsvRows(text);
  if (!header) throw new Error('Empty INPE CSV');

  const columns = header.map(x => x.trim());

  if (!columns.includes('lat') || !columns.includes('lon'))
    throw new Error('Invalid INPE CSV');

  const result = [];

  for (const row of rows) {
    if (row.length !== columns.length) continue;

    const r = Object.fromEntries(
      columns.map((key, i) => [key, row[i]?.trim()])
    );

    const lat = number(r.lat);
    const lon = number(r.lon);
    const date = r.data_hora_gmt || r.data;
    const satellite = r.satelite || '';
    const timestamp = Date.parse(
      String(date).replace(' ', 'T') + 'Z'
    );

    if (
      lat === null || lon === null ||
      Math.abs(lat) > 90 || Math.abs(lon) > 180 ||
      !Number.isFinite(timestamp)
    ) continue;

    result.push({
      id: r.id || `${lat}:${lon}:${satellite}:${timestamp}`,
      lat,
      lon,
      timestamp,
      satellite,
      frp: number(r.frp),
      confidence: null,
      municipality: r.municipio || null,
      state: r.estado || null,
      country: r.pais || null,
      biome: r.bioma || null,
      rainfall: number(r.precipitacao),
      dryDays: number(r.numero_dias_sem_chuva),
      fireRisk: number(r.risco_fogo),
      acqDate: date.slice(0, 10),
      acqTime: date.slice(11, 16).replace(':', ''),
      source: 'INPE',
    });
  }

  return result;
}

export async function fetchInpeFires(now = Date.now()) {
  const dates = [now - DAY, now].map(t =>
    new Date(t).toISOString().slice(0, 10).replaceAll('-', '')
  );

  const paths = dates.map(date =>
    `diario/America_Sul/focos_diario_${date}.csv`
  );

  const slot = Math.floor(now / TEN_MIN) * TEN_MIN;

  for (let i = 0; i < 6; i++) {
    const date = new Date(slot - i * TEN_MIN).toISOString();
    const day = date.slice(0, 10).replaceAll('-', '');
    const time = date.slice(11, 16).replace(':', '');
    paths.push(`10min/focos_10min_${day}_${time}.csv`);
  }

  const records = new Map();
  let successful = 0;

  const results = await Promise.allSettled(
    paths.map(async path => parseInpeCsv(await download(path)))
  );

  for (const result of results) {
    if (result.status !== 'fulfilled') continue;
    successful++;

    for (const fire of result.value) {
      if (fire.timestamp < now - DAY || fire.timestamp > now)
        continue;

      const key = [
        fire.lat.toFixed(4),
        fire.lon.toFixed(4),
        fire.satellite,
        fire.timestamp
      ].join(':');

      if (!records.has(key)) records.set(key, fire);
    }
  }

  if (!successful) throw new Error('INPE unavailable');

  return {
    source: 'INPE',
    fetchedAt: Date.now(),
    partial: successful < paths.length,
    count: records.size,
    fires: [...records.values()],
  };
}
