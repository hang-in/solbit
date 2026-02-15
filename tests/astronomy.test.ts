import test from 'node:test';
import assert from 'node:assert/strict';
import { AU, EPOCH_MS, getOrbitPosition } from '../shared/src/astronomy.ts';

const DAY_SECONDS = 86400;
const TOLERANCE = AU * 1e-6;

test('getOrbitPosition: circular orbit is aligned to +x at epoch', () => {
  const pos = getOrbitPosition(
    { a: 1, e: 0, i: 0, L: 0, w: 0, period: 365.25 * DAY_SECONDS, rotationPeriod: 24, axialTilt: 0 },
    EPOCH_MS
  );
  assert.ok(Math.abs(pos.x - AU) < TOLERANCE);
  assert.ok(Math.abs(pos.y) < TOLERANCE);
  assert.ok(Math.abs(pos.z) < TOLERANCE);
});

test('getOrbitPosition: circular orbit advances by quarter period to +y', () => {
  const period = 365.25 * DAY_SECONDS;
  const pos = getOrbitPosition(
    { a: 1, e: 0, i: 0, L: 0, w: 0, period, rotationPeriod: 24, axialTilt: 0 },
    EPOCH_MS + (period * 1000) / 4
  );
  assert.ok(Math.abs(pos.x) < TOLERANCE);
  assert.ok(Math.abs(pos.y - AU) < TOLERANCE);
  assert.ok(Math.abs(pos.z) < TOLERANCE);
});
