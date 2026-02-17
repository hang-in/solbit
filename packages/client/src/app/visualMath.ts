import { AU, ORBITAL_DATA } from '@solbit/shared';
import { scaleOrbitRadiusPower } from '../entities/scale.js';
import { shrinkWorldUnits } from '../config/cinematic.js';
const MOON_SEMIMAJOR_METERS = 384_400_000;

export const PLANET_VISUAL_RATIO: Record<string, number> = {
  Sun: 4.08,
  Phobos: 0.158,
  Deimos: 0.145,
  Moon: 0.22,
  Mercury: 0.75,
  Venus: 0.98,
  Earth: 1.0,
  Mars: 0.83,
  Jupiter: 2.06,
  Saturn: 1.96,
  Uranus: 1.52,
  Neptune: 1.5
};

export const PHYSICAL_RADII_METERS: Record<string, number> = {
  Phobos: 11_267,
  Deimos: 6_200,
  Moon: 1.7374e6,
  Mercury: 2.439e6,
  Venus: 6.052e6,
  Earth: 6.371e6,
  Mars: 3.39e6,
  Jupiter: 6.9911e7,
  Saturn: 5.8232e7,
  Uranus: 2.5362e7,
  Neptune: 2.4622e7
};

const ORBIT_SPEED_RATIO: Record<string, number> = {
  Sun: 1.84,
  Phobos: 1.0,
  Deimos: 1.0,
  Moon: 1.0,
  Mercury: 1.15,
  Venus: 1.05,
  Earth: 1.0,
  Mars: 0.94,
  Jupiter: 0.78,
  Saturn: 0.71,
  Uranus: 0.64,
  Neptune: 0.6
};

const PLANET_ORBIT_SPEED_SCALE: Record<string, number> = {
  Phobos: 0.2,
  Deimos: 0.2,
  Moon: 0.2,
  Jupiter: 1.25,
  Saturn: 1.35,
  Uranus: 1.45,
  Neptune: 1.5,
  Pluto: 1.8
};

const PLANET_RENDER_ORBIT_RADIUS: Record<string, number> = {
  Phobos: 190,
  Deimos: 230,
  Moon: 220,
  Mercury: 180,
  Venus: 290,
  Earth: 410,
  Mars: 550,
  Jupiter: 860,
  Saturn: 1220,
  Uranus: 1700,
  Neptune: 2200
};

const PLANET_TRAIL_LENGTH_SCALE: Record<string, number> = {
  Phobos: 0.2,
  Deimos: 0.2,
  Moon: 0.32,
  Mercury: 0.45,
  Venus: 0.6,
  Earth: 0.75,
  Mars: 0.9,
  Jupiter: 7.2,
  Saturn: 19.6,
  Uranus: 198,
  Neptune: 608,
  Pluto: 608
};

const ORBIT_RATIO_EXP = 0.22;

export function getSyntheticRadiusMeters(name: string, earthRadiusMeters: number, sizePower: number) {
  const ratio = PLANET_VISUAL_RATIO[name] ?? 1;
  const p = Math.max(0.2, sizePower);
  return earthRadiusMeters * Math.pow(ratio, 1 / p);
}

export function getOrbitRatioNormalized(name: string, contrast = 1) {
  const ratio = ORBIT_SPEED_RATIO[name] ?? 1;
  const raw = Math.pow(Math.max(0.01, ratio), ORBIT_RATIO_EXP);
  const k = Math.max(0, contrast);
  // k=1 -> original mapping, k<1 -> compressed inner/outer speed gap, k>1 -> expanded gap.
  return 1 + (raw - 1) * k;
}

export function getPlanetOrbitBoost(
  name: string,
  orbitSpeedBoost: number,
  baseVisualSpeed: number,
  orbitSpeedContrast = 1
) {
  const perPlanetScale = PLANET_ORBIT_SPEED_SCALE[name] ?? 1;
  return baseVisualSpeed * getOrbitRatioNormalized(name, orbitSpeedContrast) * orbitSpeedBoost * perPlanetScale;
}

export function getOrbitDistanceMultiplier(name: string, distanceScaleFactor: number) {
  if (name === 'Moon') {
    const baseRenderA = scaleOrbitRadiusPower(MOON_SEMIMAJOR_METERS, distanceScaleFactor);
    return PLANET_RENDER_ORBIT_RADIUS.Moon / Math.max(baseRenderA, 1e-6);
  }
  const el = (ORBITAL_DATA as any)[name];
  if (!el || !PLANET_RENDER_ORBIT_RADIUS[name]) return 1;
  const baseRenderA = scaleOrbitRadiusPower(el.a * AU, distanceScaleFactor);
  return PLANET_RENDER_ORBIT_RADIUS[name] / Math.max(baseRenderA, 1e-6);
}

export function getAdaptiveTrailLength(
  name: string,
  trailLength: number,
  orbitSpeedBoost: number,
  opts?: {
    trailScaleOverride?: Record<string, number>;
  }
) {
  const moonGalacticOverride = name === 'Moon' && opts?.trailScaleOverride?.Moon !== undefined;
  const speed = getOrbitRatioNormalized(name) * (PLANET_ORBIT_SPEED_SCALE[name] ?? 1);
  const speedSafe = Math.max(0.05, speed);
  const slowLongFactor = Math.pow(1 / speedSafe, 0.9);
  const bodyWeight = opts?.trailScaleOverride?.[name] ?? PLANET_TRAIL_LENGTH_SCALE[name] ?? 1;
  const globalSpeedComp = Math.pow(Math.max(orbitSpeedBoost, 0.1), 0.25);
  const raw = (trailLength * slowLongFactor * bodyWeight) / globalSpeedComp;
  if (moonGalacticOverride) {
    // Keep lunar trail around local Earth-Moon motion, not long heliocentric arcs.
    return Math.max(8, Math.min(20, Math.floor(raw)));
  }
  const minLen = Math.max(40, Math.floor(trailLength * 0.35));
  const maxLen = Math.max(
    minLen + 16,
    Math.min(20000, Math.floor(trailLength * Math.max(5.2, bodyWeight * 1.2)))
  );
  return Math.max(minLen, Math.min(maxLen, Math.floor(raw)));
}

export function getGalacticTrailLengthFactor(orbitSpeedBoost: number) {
  if (orbitSpeedBoost >= 1.0) return 0.03; // H
  if (orbitSpeedBoost >= 0.35) return 0.15; // M (x3)
  return 0.07; // L
}

export function computeSunVisualRadius(opts: {
  earthRadiusMeters: number;
  sizeCompressionPower: number;
  baseSizeMultiplier: number;
  sunSizeScale: number;
}) {
  const earthRenderRadius = shrinkWorldUnits(
    Math.pow(opts.earthRadiusMeters, opts.sizeCompressionPower) * opts.baseSizeMultiplier
  );
  return earthRenderRadius * (PLANET_VISUAL_RATIO.Sun ?? 4.08) * Math.max(0.1, opts.sunSizeScale);
}
