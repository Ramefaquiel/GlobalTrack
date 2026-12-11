export function currentVector(speed, direction) {
  if (
    !Number.isFinite(speed) ||
    !Number.isFinite(direction) ||
    speed < 0
  ) return null;

  const angle = direction * Math.PI / 180;

  return {
    u: speed * Math.sin(angle),
    v: speed * Math.cos(angle),
  };
}

export function createMarineField(snapshot) {
  const { grid, rows } = snapshot ?? {};

  if (!grid || !Array.isArray(rows) ||
      rows.length !== grid.nx * grid.ny)
    return null;

  const count = rows.length;
  const u = new Float32Array(count).fill(NaN);
  const v = new Float32Array(count).fill(NaN);
  const temperature = new Float32Array(count).fill(NaN);
  const waves = new Float32Array(count).fill(NaN);
  const mask = new Uint8Array(count);

  rows.forEach((row, i) => {
    const vector = currentVector(
      row.currentSpeed,
      row.currentDirection
    );

    if (vector) {
      u[i] = vector.u;
      v[i] = vector.v;
      mask[i] = 1;
    }

    if (Number.isFinite(row.seaSurfaceTemperature))
      temperature[i] = row.seaSurfaceTemperature;

    if (Number.isFinite(row.waveHeight))
      waves[i] = row.waveHeight;
  });

  return {
    ...grid,
    u,
    v,
    temperature,
    waves,
    mask,
    source: snapshot.source,
  };
}

export function marineCell(field, lon, lat) {
  if (!field ||
      !Number.isFinite(lon) ||
      !Number.isFinite(lat)) return null;

  const { nx, ny, lo1, la1, dx, dy } = field;

  const x = (lon - lo1) / dx;
  const y = (la1 - lat) / dy;

  if (x < 0 || y < 0 ||
      x > nx - 1 || y > ny - 1)
    return null;

  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const x1 = Math.min(x0 + 1, nx - 1);
  const y1 = Math.min(y0 + 1, ny - 1);

  return {
    a: y0 * nx + x0,
    b: y0 * nx + x1,
    c: y1 * nx + x0,
    d: y1 * nx + x1,
    tx: x - x0,
    ty: y - y0,
  };
}

export function interpolateMarine(values, cell) {
  if (!values || !cell) return null;

  const { a, b, c, d, tx, ty } = cell;

  if (![a, b, c, d].every(i =>
    Number.isFinite(values[i])
  )) return null;

  return (
    (values[a] * (1 - tx) + values[b] * tx) * (1 - ty) +
    (values[c] * (1 - tx) + values[d] * tx) * ty
  );
}

export function sampleCurrent(field, lon, lat) {
  const cell = marineCell(field, lon, lat);
  if (!cell) return null;

  const u = interpolateMarine(field.u, cell);
  const v = interpolateMarine(field.v, cell);

  if (u === null || v === null) return null;

  return { u, v, speed: Math.hypot(u, v) };
}

export function sampleMarineScalar(field, lon, lat, kind) {
  if (!['temperature', 'waves'].includes(kind))
    return null;

  return interpolateMarine(
    field?.[kind],
    marineCell(field, lon, lat)
  );
}
