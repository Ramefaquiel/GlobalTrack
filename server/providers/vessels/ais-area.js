export const AIS_MAX_AREA = 225;
export const AIS_MIN_UPDATE_MS = 30000;

export function parseAisArea(params) {
  const keys = ['lat', 'lon', 'radius_km'];

  if (keys.some(key => !params.get(key)?.trim()))
    return null;

  const lat = Number(params.get('lat'));
  const lon = Number(params.get('lon'));
  const radiusKm = Number(params.get('radius_km'));

  if (
    ![lat, lon, radiusKm].every(Number.isFinite) ||
    Math.abs(lat) > 90 ||
    Math.abs(lon) > 180 ||
    radiusKm < 10 ||
    radiusKm > 1500
  ) return null;

  return { lat, lon, radiusKm };
}

export function aisAreaToBoxes(area) {
  const { lat, lon, radiusKm } = area;

  let dLat = radiusKm / 111.32;
  let dLon = Math.min(
    180,
    dLat / Math.max(0.01, Math.cos(lat * Math.PI / 180))
  );

  const scale = Math.min(
    1,
    Math.sqrt(AIS_MAX_AREA / (4 * dLat * dLon))
  );

  dLat *= scale;
  dLon *= scale;

  const south = Math.max(-90, lat - dLat);
  const north = Math.min(90, lat + dLat);
  const west = lon - dLon;
  const east = lon + dLon;

  if (west < -180) {
    return [
      [[south, west + 360], [north, 180]],
      [[south, -180], [north, east]]
    ];
  }

  if (east > 180) {
    return [
      [[south, west], [north, 180]],
      [[south, -180], [north, east - 360]]
    ];
  }

  return [[[south, west], [north, east]]];
}

export function aisAreaMovedEnough(previous, next) {
  if (!previous) return true;

  const dLat = (next.lat - previous.lat) * 111.32;
  const deltaLon =
    ((next.lon - previous.lon + 540) % 360) - 180;

  const dLon = deltaLon * 111.32 *
    Math.cos((next.lat + previous.lat) * Math.PI / 360);

  return (
    Math.hypot(dLat, dLon) >= previous.radiusKm * 0.25 ||
    Math.abs(next.radiusKm - previous.radiusKm) >=
      previous.radiusKm * 0.25
  );
}
