import { fetchRegionalJson } from './http.js';

const MARINE_MAX_RESPONSE_BYTES = 512 * 1024;

async function fetchRegionalMarine(point) {
  const latitude = Number(point.latitude);
  const longitude = Number(point.longitude);

  if (
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    Math.abs(latitude) > 90 ||
    Math.abs(longitude) > 180
  ) return null;

  const params = new URLSearchParams({
    latitude: latitude.toFixed(5),
    longitude: longitude.toFixed(5),
    current:
      'wave_height,wave_direction,wave_period,ocean_current_velocity,ocean_current_direction,sea_surface_temperature',
    timezone: 'GMT',
  });

  try {
    const url = `https://marine-api.open-meteo.com/v1/marine?${params}`;
    let payload;

    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        payload = await fetchRegionalJson(url, {
          maxBytes: MARINE_MAX_RESPONSE_BYTES,
          timeoutMs: 5000,
          redirect: 'error',
        });
        break;
      } catch (error) {
        if (
          attempt === 1 ||
          /Upstream returned 4\d\d/.test(error.message)
        ) throw error;
        await new Promise(resolve => setTimeout(resolve, 500));
      }
    }

    if (!payload?.current) return null;

    return {
      latitude: payload.latitude,
      longitude: payload.longitude,
      time: payload.current.time,
      waveHeight: payload.current.wave_height,
      waveDirection: payload.current.wave_direction,
      wavePeriod: payload.current.wave_period,
      currentVelocity: payload.current.ocean_current_velocity,
      currentDirection: payload.current.ocean_current_direction,
      seaSurfaceTemperature: payload.current.sea_surface_temperature,
      units: payload.current_units,
      source: 'open-meteo-marine',
    };
  } catch {
    return null;
  }
}

export { fetchRegionalMarine };

async function fetchRegionalMarineGrid(points) {
  if (!Array.isArray(points) || !points.length || points.length > 100)
    return null;

  if (points.some(p =>
    !Number.isFinite(p.latitude) ||
    !Number.isFinite(p.longitude) ||
    Math.abs(p.latitude) > 90 ||
    Math.abs(p.longitude) > 180
  )) return null;

  const params = new URLSearchParams({
    latitude: points.map(p => p.latitude.toFixed(4)).join(','),
    longitude: points.map(p => p.longitude.toFixed(4)).join(','),
    current:
      'wave_height,wave_direction,wave_period,ocean_current_velocity,ocean_current_direction,sea_surface_temperature',
    timezone: 'GMT',
  });

  try {
    const payload = await fetchRegionalJson(
      `https://marine-api.open-meteo.com/v1/marine?${params}`,
      {
        maxBytes: MARINE_MAX_RESPONSE_BYTES,
        timeoutMs: 9000,
        redirect: 'error',
      },
    );

    const rows = Array.isArray(payload) ? payload : [payload];

    if (rows.length !== points.length) return null;

    const finite = value =>
      Number.isFinite(value) ? value : null;

    return rows.map((row, index) => {
      const c = row?.current ?? {};

      return {
        latitude: points[index].latitude,
        longitude: points[index].longitude,
        modelLatitude: finite(row?.latitude),
        modelLongitude: finite(row?.longitude),
        time: c.time ?? null,
        currentSpeed: Number.isFinite(c.ocean_current_velocity)
          ? c.ocean_current_velocity / 3.6
          : null,
        currentDirection: finite(c.ocean_current_direction),
        seaSurfaceTemperature: finite(c.sea_surface_temperature),
        waveHeight: finite(c.wave_height),
        waveDirection: finite(c.wave_direction),
        wavePeriod: finite(c.wave_period),
      };
    });
  } catch (error) {
    console.warn('[Marine Grid]', error.message);
    return null;
  }
}

export { fetchRegionalMarineGrid };
