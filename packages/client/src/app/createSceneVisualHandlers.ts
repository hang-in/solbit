import { ORBITAL_DATA } from '@solbit/shared';
import { scaleOrbitRadiusPower } from '../entities/scale.js';
import { PHYSICAL_RADII_METERS, computeSunVisualRadius, getGalacticTrailLengthFactor } from './visualMath.js';
import {
  getPlanetTrailLengthByMode,
  getSunTrailLengthByMode,
} from './trailLengthPolicy.js';

export function createSceneVisualHandlers(opts: {
  engine: any;
  sun: any;
  planets: () => Map<string, any>;
  cineParams: any;
  timeParams: any;
  frameParams: any;
}) {

  const updateCameraBounds = () => {
    const controls: any = (opts.engine as any).getControls?.();
    const cam: any = opts.engine.getCamera();
    const neptuneOrbit = scaleOrbitRadiusPower(ORBITAL_DATA.Neptune.a * 149_597_870_700, opts.cineParams.distanceScaleFactor);
    if (controls) {
      controls.minDistance = 0.05;
      controls.maxDistance = Math.max(4000, neptuneOrbit * 4.5);
    }
    cam.far = Math.max(250000, Math.max(4000, neptuneOrbit * 4.5) * 2.5);
    cam.updateProjectionMatrix();
  };

  const applySunVisualScale = () => {
    const targetSunRadius = computeSunVisualRadius({
      earthRadiusMeters: PHYSICAL_RADII_METERS.Earth,
      sizeCompressionPower: opts.cineParams.sizeCompressionPower,
      baseSizeMultiplier: opts.cineParams.baseSizeMultiplier,
      sunSizeScale: opts.cineParams.sunSizeScale
    });
    const sunBaseRadiusAtSceneScale = 6.9634e8 * opts.engine.getSceneScale();
    opts.sun.setSizeBoost(targetSunRadius / Math.max(1e-9, sunBaseRadiusAtSceneScale));
    updateCameraBounds();
  };

  const applyAdaptiveTrailLengths = () => {
    if (!opts.cineParams.trail) return;
    opts.planets().forEach((p, name) => {
      if (name === 'Moon' || name === 'Phobos' || name === 'Deimos' || name === 'Io' || name === 'Europa' || name === 'Ganymede' || name === 'Callisto') return;
      p.setTrailLength(
        opts.engine.getScene(),
        getPlanetTrailLengthByMode({
          mode: opts.frameParams?.mode ?? 'cinematic',
          name,
          trailLength: opts.cineParams.trailLength,
          orbitSpeedBoost: opts.timeParams.orbitSpeedBoost,
          getGalacticTrailLengthFactor,
        }),
      );
    });
    opts.sun.setTrailLength(
      opts.engine.getScene(),
      getSunTrailLengthByMode({
        mode: opts.frameParams?.mode ?? 'cinematic',
        trailLength: opts.cineParams.trailLength,
        orbitSpeedBoost: opts.timeParams.orbitSpeedBoost,
        getGalacticTrailLengthFactor,
      }),
    );
  };

  return { updateCameraBounds, applySunVisualScale, applyAdaptiveTrailLengths };
}
