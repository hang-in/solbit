import { getAdaptiveTrailLength } from "./visualMath.js";

export type TrailMode = "cinematic" | "galactic";

const GALACTIC_OUTER_TRAIL_CAP = 3000;
const GALACTIC_OUTER_CAP_BODIES = new Set([
  "Jupiter",
  "Saturn",
  "Uranus",
  "Neptune",
]);

function getGalacticPlanetTrailModeMult(orbitSpeedBoost: number) {
  return orbitSpeedBoost < 0.35 ? 10 : 1; // L only
}

function getGalacticSunTrailModeMult(orbitSpeedBoost: number) {
  return orbitSpeedBoost >= 0.35 && orbitSpeedBoost < 1 ? 5 : 1; // M only
}

export function getPlanetTrailLengthByMode(params: {
  mode: TrailMode;
  name: string;
  trailLength: number;
  orbitSpeedBoost: number;
  getGalacticTrailLengthFactor: (orbitSpeedBoost: number) => number;
}) {
  const { mode, name, trailLength, orbitSpeedBoost, getGalacticTrailLengthFactor } = params;
  if (mode !== "galactic") {
    return getAdaptiveTrailLength(name, trailLength, orbitSpeedBoost);
  }

  const galacticPlanetTrailLength =
    trailLength *
    getGalacticTrailLengthFactor(orbitSpeedBoost) *
    getGalacticPlanetTrailModeMult(orbitSpeedBoost);
  let len = getAdaptiveTrailLength(
    name,
    galacticPlanetTrailLength,
    orbitSpeedBoost,
    {
      orbitCoverageOverride: 0.6,
      speedCompensationOverride: 1.2,
    },
  );
  if (GALACTIC_OUTER_CAP_BODIES.has(name)) {
    len = Math.min(len, GALACTIC_OUTER_TRAIL_CAP);
  }
  return len;
}

export function getSunTrailLengthByMode(params: {
  mode: TrailMode;
  trailLength: number;
  orbitSpeedBoost: number;
  getGalacticTrailLengthFactor: (orbitSpeedBoost: number) => number;
}) {
  const { mode, trailLength, orbitSpeedBoost, getGalacticTrailLengthFactor } = params;
  if (mode !== "galactic") {
    return Math.max(64, Math.floor(trailLength));
  }

  const galacticSunTrailLength =
    trailLength *
    getGalacticTrailLengthFactor(orbitSpeedBoost) *
    getGalacticSunTrailModeMult(orbitSpeedBoost) *
    2;
  return Math.max(64, Math.floor(Math.max(64, Math.floor(galacticSunTrailLength)) * 3));
}
