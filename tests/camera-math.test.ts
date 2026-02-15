import test from 'node:test';
import assert from 'node:assert/strict';
import { computeFocusCameraPosition, computeFocusDistance } from '../packages/client/src/core/cameraMath.ts';

test('computeFocusDistance: keeps minimum distance guard', () => {
  const distance = computeFocusDistance(60, 100, 10);
  assert.equal(distance, 200);
});

test('computeFocusDistance: geometric distance when larger than guard', () => {
  const distance = computeFocusDistance(60, 100, 0.6);
  assert.ok(distance > 200);
});

test('computeFocusCameraPosition: keeps direction from target to camera', () => {
  const next = computeFocusCameraPosition({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 10 }, 25);
  assert.equal(next.x, 0);
  assert.equal(next.y, 0);
  assert.equal(next.z, 25);
});

test('computeFocusCameraPosition: uses +z fallback when camera equals target', () => {
  const next = computeFocusCameraPosition({ x: 3, y: -2, z: 7 }, { x: 3, y: -2, z: 7 }, 11);
  assert.equal(next.x, 3);
  assert.equal(next.y, -2);
  assert.equal(next.z, 18);
});
