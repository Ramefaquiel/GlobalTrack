const NX = 7200;
const NY = 3600;
const SIZE = NX * NY / 8;

let mask = null;
let pending = null;

export async function loadLandMask() {
  if (mask) return mask;
  if (pending) return pending;

  pending = (async () => {
    const response = await fetch(
      `${import.meta.env.BASE_URL}data/land-mask.bin`
    );

    if (!response.ok)
      throw new Error('Land mask unavailable');

    const bytes = new Uint8Array(await response.arrayBuffer());

    if (bytes.length !== SIZE)
      throw new Error('Invalid land mask size');

    mask = bytes;
    return mask;
  })();

  try {
    return await pending;
  } finally {
    pending = null;
  }
}

export function isLand(lat, lon) {
  if (!mask) return true;

  if (!Number.isFinite(lat) ||
      !Number.isFinite(lon) ||
      Math.abs(lat) > 90) return true;

  const x = Math.floor(
    (((lon + 180) % 360 + 360) % 360) * 20
  );

  const y = Math.min(NY - 1,
    Math.max(0, Math.floor((lat + 90) * 20)));

  const i = y * NX + x;

  return Boolean(mask[i >> 3] & (1 << (i & 7)));
}
