import {
  fetchText,
  fetchRange,
  parseGfsIdx
} from '../wind/gfs.js';

import {
  GFS_BUCKET,
  selectLatestGfsCycle
} from '../wind/catalog.js';

import { decodeMarineGrib } from './decode.js';
import { createMarinePyramid } from './lod.js';

export async function fetchGlobalWaves({
  now = Date.now()
} = {}) {
  let lastError;

  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const cycle = selectLatestGfsCycle(
        now - attempt * 6 * 3600000
      );

      const hh = String(cycle.hour).padStart(2, '0');

      const runMs = Date.UTC(
        Number(cycle.date.slice(0, 4)),
        Number(cycle.date.slice(4, 6)) - 1,
        Number(cycle.date.slice(6, 8)),
        cycle.hour
      );

      const forecastHour = Math.max(
        0,
        Math.round((now - runMs) / 3600000 / 3) * 3
      );

      const ff = String(forecastHour).padStart(3, '0');

      const url =
        `https://${GFS_BUCKET}.s3.amazonaws.com/` +
        `gfs.${cycle.date}/${hh}/wave/gridded/` +
        `gfswave.t${hh}z.global.0p25.f${ff}.grib2`;

      const index = await fetchText({
        url: `${url}.idx`,
        signal: AbortSignal.timeout(15000)
      });

      const { messages } = parseGfsIdx(index.toString());

      const i = messages.findIndex(
        m => m.variable === 'HTSGW' &&
             m.level === 'surface'
      );

      if (i < 0 || !messages[i + 1])
        throw new Error('Wave field unavailable');

      const bytes = await fetchRange({
        url,
        start: messages[i].offset,
        end: messages[i + 1].offset - 1,
        signal: AbortSignal.timeout(20000)
      });

      const field = await decodeMarineGrib(bytes);

      if (
        field.units !== 'm' ||
        field.nx !== 1440 ||
        field.ny !== 721 ||
        field.dx !== 0.25 ||
        field.dy !== 0.25 ||
        field.lo1 !== 0 ||
        field.la1 !== 90
      ) throw new Error('Unexpected wave geometry');

      return {
        source: 'NOAA GFS-Wave',
        runTime: new Date(runMs).toISOString(),
        validTime: new Date(
          runMs + forecastHour * 3600000
        ).toISOString(),
        fetchedAt: Date.now(),
        bytes: bytes.length,
        pyramid: createMarinePyramid(field)
      };
    } catch (error) {
      lastError = error;
    }
  }

  throw lastError;
}
