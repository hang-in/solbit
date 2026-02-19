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
  return orbitSpeedBoost < 0.5 ? 10 : 1; // L only
}

function getGalacticSunTrailModeMult(orbitSpeedBoost: number) {
  return orbitSpeedBoost >= 0.5 && orbitSpeedBoost < 2 ? 5 : 1; // M only
}

function getGalacticHighSpeedHalfMult(orbitSpeedBoost: number) {
  return orbitSpeedBoost >= 2 ? 0.5 : 1;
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
    let len = getAdaptiveTrailLength(name, trailLength, orbitSpeedBoost);
    const isMercuryMSpeed =
      name === "Mercury" &&
      Math.abs(orbitSpeedBoost - 0.5) <= 0.14;
    if (isMercuryMSpeed) {
      len = Math.max(64, Math.floor(len * 1.2));
    }
    return len;
  }

  const galacticPlanetTrailLength =
    trailLength *
    getGalacticTrailLengthFactor(orbitSpeedBoost) *
    getGalacticPlanetTrailModeMult(orbitSpeedBoost) *
    getGalacticHighSpeedHalfMult(orbitSpeedBoost);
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
    getGalacticHighSpeedHalfMult(orbitSpeedBoost) *
    2;
  return Math.max(64, Math.floor(Math.max(64, Math.floor(galacticSunTrailLength)) * 3));
}
