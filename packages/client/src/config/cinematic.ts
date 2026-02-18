export const SECONDS_PER_DAY = 86400;
const KM_PER_METER = 0.001;
const WORLD_UNITS_BASE = 1e-9;
export const WORLD_UNIT_SHRINK = 1000;
const SUN_SIZE_UNIT = 5;
const GALACTIC_SPEED_UNIT = 1e9;
const GALACTIC_RADIUS_UNIT = 1e4;

export function daysPerSecondToTimeScale(daysPerSecond: number) {
  return Math.max(0, daysPerSecond) * SECONDS_PER_DAY;
}

export function formatScaleInfo(unitsPerMeter: number) {
  const safeUnitsPerMeter = Math.max(unitsPerMeter, 1e-18);
  const metersPerUnit = 1 / safeUnitsPerMeter;
  const kmPerUnit = metersPerUnit * KM_PER_METER;

  if (kmPerUnit >= 1e9) return `1 unit = ${(kmPerUnit / 1e9).toFixed(2)} billion km`;
  if (kmPerUnit >= 1e6) return `1 unit = ${(kmPerUnit / 1e6).toFixed(2)} million km`;
  if (kmPerUnit >= 1e3) return `1 unit = ${(kmPerUnit / 1e3).toFixed(2)} thousand km`;
  return `1 unit = ${kmPerUnit.toFixed(2)} km`;
}

export function worldScaleToUnitsPerMeter(worldScale: number) {
  return Math.max(0.01, worldScale) * WORLD_UNITS_BASE;
}

export function unitsPerMeterToWorldScale(unitsPerMeter: number) {
  return unitsPerMeter / WORLD_UNITS_BASE;
}

export function shrinkWorldUnits(value: number) {
  return value / WORLD_UNIT_SHRINK;
}

export function sunSizeScaleToBoost(sunSizeScale: number) {
  return Math.max(1, sunSizeScale) * SUN_SIZE_UNIT;
}

export function boostToSunSizeScale(boost: number) {
  return boost / SUN_SIZE_UNIT;
}

export function galacticSpeedScaleToBoost(speedScale: number) {
  return Math.max(0, speedScale) / 10;
}

export function boostToGalacticSpeedScale(boost: number) {
  return boost * 10;
}

export function galacticRadiusScaleToRadius(radiusScale: number) {
  return Math.max(0, radiusScale) * GALACTIC_RADIUS_UNIT;
}

export function radiusToGalacticRadiusScale(radius: number) {
  return radius / GALACTIC_RADIUS_UNIT;
}

export const CINEMATIC_DEFAULTS = {
  timeScale: 1.0,
  worldScale: 1.0,
  distanceScaleFactor: 360,
  baseSizeMultiplier: 260,
  sizeCompressionPower: 0.3,
  sunSizeScale: 0.75,
  orbitSpeedBoost: 0.125,
  rotationSpeedBoost: 1.0,
  trail: true,
  trailLength: 320,
  trailSunWeight: 0.1,
  trailOrbitBoost: 1.6,
  perspectiveBaseScale: 1.0,
  perspectiveRefDistance: 17000,
  perspectiveContrast: 1.3,
  galacticEnabled: true,
  galacticSpeedScale: 3,
  galacticRadiusScale: 15,
  galacticTiltDeg: 8
} as const;
