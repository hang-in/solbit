import * as THREE from "three";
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
  let lastNear = -1;
  let lastFar = -1;
  const tmpTarget = { x: 0, y: 0, z: 0 } as any;

  const updateCameraDepthPrecision = () => {
    const cam: any = opts.engine.getCamera();
    const controls: any = (opts.engine as any).getControls?.();
    const target: any = controls?.target ?? tmpTarget;
    const dist = Math.max(1e-6, cam.position.distanceTo(target));
    const neptuneOrbit = scaleOrbitRadiusPower(
      ORBITAL_DATA.Neptune.a * 149_597_870_700,
      opts.cineParams.distanceScaleFactor,
    );
    const sceneExtent = Math.max(4000, neptuneOrbit * 4.5);

    // Tighten far plane around view distance to increase z-buffer precision.
    const farFromDist = Math.max(12000, dist * 220);
    const farCap = Math.max(30000, sceneExtent * 2.2);
    const far = Math.min(farCap, farFromDist);

    // Raise near plane as distance grows; keep it small while zoomed in.
    let near = THREE.MathUtils.clamp(dist / 2500, 0.08, 2.0);
    near = Math.min(near, far / 180);

    if (Math.abs(near - lastNear) < 1e-4 && Math.abs(far - lastFar) < 1e-2) return;
    lastNear = near;
    lastFar = far;
    cam.near = near;
    cam.far = far;
    cam.updateProjectionMatrix();
  };

  const updateCameraBounds = () => {
    const controls: any = (opts.engine as any).getControls?.();
    const neptuneOrbit = scaleOrbitRadiusPower(ORBITAL_DATA.Neptune.a * 149_597_870_700, opts.cineParams.distanceScaleFactor);
    if (controls) {
      controls.minDistance = 0.05;
      controls.maxDistance = Math.max(4000, neptuneOrbit * 4.5);
    }
    updateCameraDepthPrecision();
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
      if (
        name === 'Moon' ||
        name === 'Phobos' ||
        name === 'Deimos' ||
        name === 'Io' ||
        name === 'Europa' ||
        name === 'Ganymede' ||
        name === 'Callisto' ||
        name === 'Mimas' ||
        name === 'Enceladus' ||
        name === 'Tethys' ||
        name === 'Dione' ||
        name === 'Rhea' ||
        name === 'Titan' ||
        name === 'Hyperion' ||
        name === 'Iapetus' ||
        name === 'Phoebe'
      ) return;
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

  return {
    updateCameraBounds,
    updateCameraDepthPrecision,
    applySunVisualScale,
    applyAdaptiveTrailLengths,
  };
}
