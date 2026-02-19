import { formatScaleInfo, galacticRadiusScaleToRadius, galacticSpeedScaleToBoost, worldScaleToUnitsPerMeter } from '../config/cinematic.js';
import { PHYSICAL_RADII_METERS, getGalacticTrailLengthFactor, getSyntheticRadiusMeters } from './visualMath.js';
import {
  getPlanetTrailLengthByMode,
  getSunTrailLengthByMode,
} from './trailLengthPolicy.js';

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
      if (enabled) {
        opts.sun.enableTrail(
          opts.engine.getScene(),
          getSunTrailLengthByMode({
            mode: opts.frameParams?.mode ?? 'cinematic',
            trailLength: opts.cineParams.trailLength,
            orbitSpeedBoost: opts.timeParams.orbitSpeedBoost,
            getGalacticTrailLengthFactor,
          }),
        );
      }
      else opts.sun.disableTrail(opts.engine.getScene());
      opts.planets().forEach((p) => {
        if (
          p.name === 'Moon' ||
          p.name === 'Phobos' ||
          p.name === 'Deimos' ||
          p.name === 'Io' ||
          p.name === 'Europa' ||
          p.name === 'Ganymede' ||
          p.name === 'Callisto' ||
          p.name === 'Mimas' ||
          p.name === 'Enceladus' ||
          p.name === 'Tethys' ||
          p.name === 'Dione' ||
          p.name === 'Rhea' ||
          p.name === 'Titan' ||
          p.name === 'Hyperion' ||
          p.name === 'Iapetus' ||
          p.name === 'Phoebe'
        ) return;
        if (enabled) {
          p.enableTrail(
            opts.engine.getScene(),
            getPlanetTrailLengthByMode({
              mode: opts.frameParams?.mode ?? 'cinematic',
              name: p.name,
              trailLength: opts.cineParams.trailLength,
              orbitSpeedBoost: opts.timeParams.orbitSpeedBoost,
              getGalacticTrailLengthFactor,
            }),
          );
        }
        else p.disableTrail(opts.engine.getScene());
      });
    },
    onTrailLengthChanged: (v: number) => {
      opts.sun.setTrailLength(
        opts.engine.getScene(),
        getSunTrailLengthByMode({
          mode: opts.frameParams?.mode ?? 'cinematic',
          trailLength: v,
          orbitSpeedBoost: opts.timeParams.orbitSpeedBoost,
          getGalacticTrailLengthFactor,
        }),
      );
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
