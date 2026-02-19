import { AU, ORBITAL_DATA } from '@solbit/shared';
import { scaleOrbitRadiusPower } from '../entities/scale.js';
import { shrinkWorldUnits } from '../config/cinematic.js';
const MOON_SEMIMAJOR_METERS = 384_400_000;

export const PLANET_VISUAL_RATIO: Record<string, number> = {
  Sun: 4.08,
  Phobos: 0.158,
  Deimos: 0.145,
  Moon: 0.22,
  Mimas: 0.031,
  Enceladus: 0.04,
  Tethys: 0.083,
  Dione: 0.088,
  Rhea: 0.12,
  Titan: 0.403,
  Hyperion: 0.021,
  Iapetus: 0.115,
  Phoebe: 0.017,
  Charon: 0.17,
  Pluto: 0.4,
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
  Mimas: 198_200,
  Enceladus: 252_100,
  Tethys: 531_100,
  Dione: 561_400,
  Rhea: 763_800,
  Titan: 2.5747e6,
  Hyperion: 135_000,
  Iapetus: 734_500,
  Phoebe: 106_500,
  Charon: 606_000,
  Pluto: 1.1883e6,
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
  Mimas: 1.0,
  Enceladus: 1.0,
  Tethys: 1.0,
  Dione: 1.0,
  Rhea: 1.0,
  Titan: 1.0,
  Hyperion: 1.0,
  Iapetus: 1.0,
  Phoebe: 1.0,
  Charon: 1.0,
  Pluto: 0.56,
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
  Mimas: 0.2,
  Enceladus: 0.2,
  Tethys: 0.2,
  Dione: 0.2,
  Rhea: 0.2,
  Titan: 0.2,
  Hyperion: 0.2,
  Iapetus: 0.2,
  Phoebe: 0.2,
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
  Charon: 2500,
  Pluto: 2600,
  Mercury: 180,
  Venus: 290,
  Earth: 410,
  Mars: 550,
  Jupiter: 860,
  Saturn: 1220,
  Uranus: 1700,
  Neptune: 2200
};

type PlanetTrailProfile = {
  // target trail length as portion of full orbital circumference
  orbitCoverage: number;
  // point density for converting arc length -> polyline point budget
  pointsPerUnit: number;
  // sub-step trigger threshold = max(renderRadius * factor, minDistance)
  substepThresholdRadiusFactor: number;
  minSubstepDistance: number;
  maxSubSteps: number;
};

const DEFAULT_TRAIL_PROFILE: PlanetTrailProfile = {
  orbitCoverage: 0.9,
  pointsPerUnit: 0.36,
  substepThresholdRadiusFactor: 0.5,
  minSubstepDistance: 0.1,
  maxSubSteps: 10,
};

export const PLANET_TRAIL_PROFILES: Record<string, PlanetTrailProfile> = {
  Mercury: { ...DEFAULT_TRAIL_PROFILE, pointsPerUnit: 0.42, substepThresholdRadiusFactor: 0.4, minSubstepDistance: 0.08 },
  Venus: { ...DEFAULT_TRAIL_PROFILE, pointsPerUnit: 0.4, substepThresholdRadiusFactor: 0.4, minSubstepDistance: 0.08 },
  Earth: { ...DEFAULT_TRAIL_PROFILE, pointsPerUnit: 0.38, substepThresholdRadiusFactor: 0.38, minSubstepDistance: 0.08 },
  Mars: { ...DEFAULT_TRAIL_PROFILE, pointsPerUnit: 0.4, substepThresholdRadiusFactor: 0.34, minSubstepDistance: 0.08 },
  Jupiter: { ...DEFAULT_TRAIL_PROFILE, pointsPerUnit: 0.34, substepThresholdRadiusFactor: 0.28, minSubstepDistance: 0.08 },
  Saturn: { ...DEFAULT_TRAIL_PROFILE, pointsPerUnit: 0.34, substepThresholdRadiusFactor: 0.24, minSubstepDistance: 0.08 },
  Uranus: { ...DEFAULT_TRAIL_PROFILE, pointsPerUnit: 0.32, substepThresholdRadiusFactor: 0.22, minSubstepDistance: 0.08 },
  Neptune: { ...DEFAULT_TRAIL_PROFILE, pointsPerUnit: 0.3, substepThresholdRadiusFactor: 0.2, minSubstepDistance: 0.08 },
  Pluto: { ...DEFAULT_TRAIL_PROFILE, pointsPerUnit: 0.28, substepThresholdRadiusFactor: 0.18, minSubstepDistance: 0.08 },
  Charon: { ...DEFAULT_TRAIL_PROFILE, pointsPerUnit: 0.4, substepThresholdRadiusFactor: 0.2, minSubstepDistance: 0.06 },
};

export function getRenderOrbitRadius(name: string) {
  return PLANET_RENDER_ORBIT_RADIUS[name];
}

export function getTrailSamplingProfile(name: string): PlanetTrailProfile {
  return PLANET_TRAIL_PROFILES[name] ?? DEFAULT_TRAIL_PROFILE;
}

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
    orbitCoverageOverride?: number;
    speedCompensationOverride?: number;
    maxPointsCap?: number | null;
  }
) {
  const orbitRadius = PLANET_RENDER_ORBIT_RADIUS[name];
  if (orbitRadius !== undefined) {
    const profile = getTrailSamplingProfile(name);
    const galacticScaleActive = Boolean(opts?.trailScaleOverride);
    const baseModeScale = Math.max(0.05, opts?.trailScaleOverride?.[name] ?? 1);
    // Galactic mode speed compensation:
    // keep perceived trail length roughly stable when orbit speed increases.
    const speedCompensation =
      opts?.speedCompensationOverride !== undefined
        ? Math.max(0.05, opts.speedCompensationOverride)
        : galacticScaleActive
          ? Math.min(1, Math.max(0.15, 0.8 / Math.max(0.05, orbitSpeedBoost)))
          : 1;
    const modeScale = baseModeScale * speedCompensation;
    const orbitCoverage = Math.min(
      1,
      Math.max(0.05, opts?.orbitCoverageOverride ?? profile.orbitCoverage),
    );
    // Classic mode target: fixed ~90% of orbit circumference.
    // Galactic mode may pass trailScaleOverride to stylize per-planet length.
    const arcLen = 2 * Math.PI * Math.max(1, orbitRadius) * orbitCoverage * modeScale;
    const points = Math.floor(arcLen * profile.pointsPerUnit);
    const maxPointsCap =
      opts?.maxPointsCap === null
        ? Number.POSITIVE_INFINITY
        : Math.max(256, Math.floor(opts?.maxPointsCap ?? 6000));
    return Math.max(256, Math.min(maxPointsCap, points));
  }
  const fallback = Math.floor(Math.max(64, trailLength));
  return Math.max(128, Math.min(3000, fallback));
}

export function getGalacticTrailLengthFactor(orbitSpeedBoost: number) {
  if (orbitSpeedBoost >= 4.0) return 0.036; // UH
  if (orbitSpeedBoost >= 2.0) return 0.045; // H
  if (orbitSpeedBoost >= 0.5) return 0.03; // M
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
