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
