import test from 'node:test';
import assert from 'node:assert/strict';

import {
  currentVector,
  createMarineField,
  sampleCurrent,
  sampleMarineScalar,
} from './model.js';

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6);

function fixture(missing = false) {
  return createMarineField({
    grid: {
      nx: 2, ny: 2,
      lo1: -43, la1: -20,
      dx: 1, dy: 1,
    },
    rows: [0, 1, 2, 3].map(i => ({
      currentSpeed: missing && i === 3 ? null : 1,
      currentDirection: 90,
      seaSurfaceTemperature: 20 + i * 2,
      waveHeight: 1 + i,
    })),
  });
}

test('Current direction: north', () => {
  const v = currentVector(1, 0);
  near(v.u, 0);
  near(v.v, 1);
});

test('Current direction: east', () => {
  const v = currentVector(1, 90);
  near(v.u, 1);
  near(v.v, 0);
});

test('Current direction: south', () => {
  const v = currentVector(1, 180);
  near(v.u, 0);
  near(v.v, -1);
});

test('Current direction: west', () => {
  const v = currentVector(1, 270);
  near(v.u, -1);
  near(v.v, 0);
});

test('Invalid current values', () => {
  assert.equal(currentVector(null, 90), null);
  assert.equal(currentVector(-1, 90), null);
  assert.equal(currentVector(1, null), null);
});

test('Regional current interpolation', () => {
  const v = sampleCurrent(fixture(), -42.5, -20.5);
  near(v.u, 1);
  near(v.v, 0);
  near(v.speed, 1);
});

test('Reject points outside the grid', () => {
  assert.equal(sampleCurrent(fixture(), -45, -20), null);
});

test('Reject missing ocean data', () => {
  assert.equal(
    sampleCurrent(fixture(true), -42.5, -20.5),
    null
  );
});

test('Sea surface temperature interpolation', () => {
  near(
    sampleMarineScalar(fixture(), -42.5, -20.5, 'temperature'),
    23
  );
});

test('Wave height interpolation', () => {
  near(
    sampleMarineScalar(fixture(), -42.5, -20.5, 'waves'),
    2.5
  );
});
