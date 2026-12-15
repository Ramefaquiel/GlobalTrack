import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const exec = promisify(execFile);

export async function decodeMarineGrib(bytes) {
  if (!bytes?.length || bytes.length > 8 * 1024 * 1024)
    throw new Error('Invalid marine GRIB size');

  const dir = await mkdtemp(join(tmpdir(), 'marine-'));
  const file = join(dir, 'field.grib2');

  try {
    await writeFile(file, bytes);

    const { stdout: metadata } = await exec('grib_get', [
      '-p',
      'gridType,Ni,Nj,latitudeOfFirstGridPointInDegrees,longitudeOfFirstGridPointInDegrees,iDirectionIncrementInDegrees,jDirectionIncrementInDegrees,iScansNegatively,jScansPositively,jPointsAreConsecutive,alternativeRowScanning,units',
      file
    ], { timeout: 15000 });

    const [type, ni, nj, la, lo, di, dj,
      scanI, scanJ, consecutive, alternating, units] =
      metadata.trim().split(/\s+/);

    const nx = Number(ni);
    const ny = Number(nj);

    if (
      type !== 'regular_ll' ||
      !Number.isInteger(nx) ||
      !Number.isInteger(ny) ||
      nx < 2 || ny < 2 ||
      nx * ny > 2000000 ||
      [scanI, scanJ, consecutive, alternating]
        .some(v => v !== '0')
    ) throw new Error('Unsupported marine grid');

    const { stdout } = await exec('grib_get_data', [
      '-m', 'NaN', file
    ], {
      timeout: 30000,
      maxBuffer: 128 * 1024 * 1024
    });

    const values = new Float32Array(nx * ny);
    values.fill(NaN);

    const lines = stdout.trim().split(/\r?\n/);

    if (lines.length !== values.length + 1)
      throw new Error('Unexpected marine grid length');

    for (let i = 0; i < values.length; i++) {
      const parts = lines[i + 1].trim().split(/\s+/);
      const value = Number(parts[2]);

      if (Number.isFinite(value))
        values[i] = value;
    }

    return {
      nx,
      ny,
      la1: Number(la),
      lo1: Number(lo),
      dx: Number(di),
      dy: Number(dj),
      units,
      values
    };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
