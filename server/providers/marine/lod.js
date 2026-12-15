export const MARINE_LEVELS = [4, 2, 1, 0.5, 0.25];

export function selectMarineResolution(span) {
  if (!Number.isFinite(span) || span > 120) return 4;
  if (span > 60) return 2;
  if (span > 20) return 1;
  if (span > 5) return 0.5;
  return 0.25;
}

export function resampleMarineField(field, resolution) {
  if (!MARINE_LEVELS.includes(resolution))
    throw new Error('Invalid marine resolution');

  const { nx, ny, dx, dy, values } = field;

  if (
    !Number.isFinite(dx) ||
    !Number.isFinite(dy) ||
    dx <= 0 || dy <= 0 ||
    values.length !== nx * ny
  ) throw new Error('Invalid marine field');

  if (resolution === dx && resolution === dy)
    return field;

  const stepX = resolution / dx;
  const stepY = resolution / dy;

  if (
    !Number.isInteger(stepX) ||
    !Number.isInteger(stepY) ||
    stepX < 1 || stepY < 1
  ) throw new Error('Unsupported marine resolution');

  const outNx = Math.ceil(nx / stepX);
  const outNy = Math.floor((ny - 1) / stepY) + 1;

  const output = new Float32Array(outNx * outNy);
  output.fill(NaN);

  for (let y = 0; y < outNy; y++) {
    for (let x = 0; x < outNx; x++) {
      const sx = x * stepX;
      const sy = y * stepY;

      output[y * outNx + x] =
        values[sy * nx + sx];
    }
  }

  return {
    ...field,
    nx: outNx,
    ny: outNy,
    dx: resolution,
    dy: resolution,
    values: output
  };
}

export function createMarinePyramid(field) {
  return new Map(
    MARINE_LEVELS
      .filter(level => level >= Math.max(field.dx, field.dy))
      .map(level => [
        level,
        resampleMarineField(field, level)
      ])
  );
}
