import { ORBITAL_DATA } from '@solbit/shared';
import { scaleOrbitRadiusPower } from '../entities/scale.js';
import { PHYSICAL_RADII_METERS, computeSunVisualRadius, getAdaptiveTrailLength, getGalacticTrailLengthFactor } from './visualMath.js';

export function createSceneVisualHandlers(opts: {
  engine: any;
  sun: any;
  planets: () => Map<string, any>;
  cineParams: any;
  timeParams: any;
  frameParams: any;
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
    const effectiveTrailLength = getEffectivePlanetTrailLength();
    opts.planets().forEach((p, name) => {
      if (name === 'Moon' || name === 'Phobos' || name === 'Deimos' || name === 'Io' || name === 'Europa' || name === 'Ganymede' || name === 'Callisto') return;
      p.setTrailLength(
        opts.engine.getScene(),
        getAdaptiveTrailLength(name, effectiveTrailLength, opts.timeParams.orbitSpeedBoost, {
          trailScaleOverride: opts.frameParams?.mode === 'galactic' ? getGalacticTrailScaleOverrideForSpeed() : undefined
        })
      );
    });
    opts.sun.setTrailLength(opts.engine.getScene(), Math.max(64, Math.floor(getEffectiveSunTrailLength())));
  };

  return { updateCameraBounds, applySunVisualScale, applyAdaptiveTrailLengths };
}
