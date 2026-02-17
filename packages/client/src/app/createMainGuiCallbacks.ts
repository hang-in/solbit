import { formatScaleInfo, galacticRadiusScaleToRadius, galacticSpeedScaleToBoost, worldScaleToUnitsPerMeter } from '../config/cinematic.js';
import { PHYSICAL_RADII_METERS, getAdaptiveTrailLength, getGalacticTrailLengthFactor, getSyntheticRadiusMeters } from './visualMath.js';

export function createMainGuiCallbacks(opts: {
  engine: any;
  sun: any;
  planets: () => Map<string, any>;
  state: any;
  timeParams: any;
  cineParams: any;
  frameParams: any;
  galacticParams: any;
  baseVisualRotation: number;
  updateCameraBounds: () => void;
  applySunVisualScale: () => void;
  applyAdaptiveTrailLengths: () => void;
  resetAllTrails: () => void;
  toggleFrameMode: () => void;
  setFrameMode: (mode: 'cinematic' | 'galactic') => void;
}) {
  const getGalacticPlanetTrailModeMult = (orbitSpeedBoost: number) =>
    orbitSpeedBoost < 0.35 ? 10 : 1; // L only
  const getGalacticSunTrailModeMult = (orbitSpeedBoost: number) =>
    orbitSpeedBoost >= 0.35 && orbitSpeedBoost < 1 ? 5 : 1; // M only
  const GALACTIC_TRAIL_SCALE_OVERRIDE: Record<string, number> = {
    Saturn: 12,
    Uranus: 12,
    Neptune: 12,
    Pluto: 25
  };
  const getGalacticTrailScaleOverrideForSpeed = () =>
    opts.timeParams.orbitSpeedBoost >= 0.35 && opts.timeParams.orbitSpeedBoost < 1
      ? {
          ...GALACTIC_TRAIL_SCALE_OVERRIDE,
          Mercury: 4,
          Venus: 4,
          Earth: 4,
          Mars: 4
        }
      : GALACTIC_TRAIL_SCALE_OVERRIDE;
  const getEffectivePlanetTrailLength = () =>
    opts.frameParams?.mode === 'galactic'
      ? opts.cineParams.trailLength *
        getGalacticTrailLengthFactor(opts.timeParams.orbitSpeedBoost) *
        getGalacticPlanetTrailModeMult(opts.timeParams.orbitSpeedBoost)
      : opts.cineParams.trailLength;
  const getEffectiveSunTrailLength = () =>
    opts.frameParams?.mode === 'galactic'
      ? opts.cineParams.trailLength *
        getGalacticTrailLengthFactor(opts.timeParams.orbitSpeedBoost) *
        getGalacticSunTrailModeMult(opts.timeParams.orbitSpeedBoost)
      : opts.cineParams.trailLength;

  return {
    onTimeScaleChanged: (v: number) => {
      opts.engine.setTimeScale(v);
      opts.state.timeScaleX = v;
      opts.state.timeScaleUI = v;
    },
    onWorldScaleChanged: (v: number) => {
      const unitsPerMeter = worldScaleToUnitsPerMeter(v);
      opts.state.sceneScale = unitsPerMeter;
      opts.engine.setSceneScale(unitsPerMeter);
      opts.sun.setSceneScale(unitsPerMeter);
      opts.applySunVisualScale();
      opts.planets().forEach((p) => p.setSceneScale(unitsPerMeter));
      opts.state.sceneScaleInfo = formatScaleInfo(unitsPerMeter);
      const ft: any = (opts.engine as any).getFollowTarget?.();
      if (ft) (opts.engine as any).setFollowTarget(ft);
    },
    onDistanceScaleChanged: () => opts.updateCameraBounds(),
    onSizePowerChanged: (v: number) => {
      opts.planets().forEach((p, name) => p.setRadiusMeters(getSyntheticRadiusMeters(name, PHYSICAL_RADII_METERS.Earth, v)));
      opts.applySunVisualScale();
    },
    onBaseSizeChanged: () => opts.applySunVisualScale(),
    onSunScaleChanged: () => opts.applySunVisualScale(),
    onTrailToggle: (enabled: boolean) => {
      if (enabled) opts.sun.enableTrail(opts.engine.getScene(), Math.max(64, Math.floor(getEffectiveSunTrailLength())));
      else opts.sun.disableTrail(opts.engine.getScene());
      opts.planets().forEach((p) => {
        if (p.name === 'Moon' || p.name === 'Phobos' || p.name === 'Deimos' || p.name === 'Io' || p.name === 'Europa' || p.name === 'Ganymede' || p.name === 'Callisto') return;
        if (enabled) {
          p.enableTrail(
            opts.engine.getScene(),
            getAdaptiveTrailLength(p.name, getEffectivePlanetTrailLength(), opts.timeParams.orbitSpeedBoost, {
              trailScaleOverride: opts.frameParams?.mode === 'galactic' ? getGalacticTrailScaleOverrideForSpeed() : undefined
            })
          );
        }
        else p.disableTrail(opts.engine.getScene());
      });
    },
    onTrailLengthChanged: (v: number) => {
      const sunEffective = opts.frameParams?.mode === 'galactic'
        ? v *
          getGalacticTrailLengthFactor(opts.timeParams.orbitSpeedBoost) *
          getGalacticSunTrailModeMult(opts.timeParams.orbitSpeedBoost)
        : v;
      opts.sun.setTrailLength(opts.engine.getScene(), Math.max(64, Math.floor(sunEffective)));
      opts.applyAdaptiveTrailLengths();
    },
    onOrbitSpeedChanged: () => opts.applyAdaptiveTrailLengths(),
    onOrbitContrastChanged: () => opts.applyAdaptiveTrailLengths(),
    onRotationSpeedChanged: (v: number) => opts.sun.setRotationMultiplier(opts.baseVisualRotation * v),
    onGalacticEnabled: (enabled: boolean) => {
      opts.setFrameMode(enabled ? 'galactic' : 'cinematic');
    },
    onGalacticSpeed: (v: number) => opts.sun.setGalacticParams({ speedBoost: galacticSpeedScaleToBoost(v) }),
    onGalacticRadius: (v: number) => opts.sun.setGalacticParams({ radiusScale: galacticRadiusScaleToRadius(v) }),
    onGalacticTilt: (v: number) => opts.sun.setGalacticParams({ tiltDeg: v }),
    onToggleFrame: () => opts.toggleFrameMode()
  };
}
