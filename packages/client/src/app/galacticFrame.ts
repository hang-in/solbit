import * as THREE from 'three';
import { AU, ORBITAL_DATA, GALACTIC_VELOCITY } from '@solbit/shared';
import { scaleOrbitRadiusPower } from '../entities/scale.js';

export type GalacticFrameConfig = {
  // Ecliptic-vs-galactic inclination (approx.).
  eclipticToGalacticTiltDeg: number;
  // Rotation of the transformed orbital frame around world-up.
  ascendingNodeDeg: number;
  // Very slow precession for long-time cinematic drift.
  precessionDegPerYear: number;
  // Helix displacement strength relative to each orbit radius.
  helixAmplitudeRatio: number;
  // Temporal frequency of helix waviness.
  helixCyclesPerYear: number;
};

export const GALACTIC_FRAME_DEFAULTS: GalacticFrameConfig = {
  eclipticToGalacticTiltDeg: 60.2,
  ascendingNodeDeg: 282.86,
  precessionDegPerYear: 0.02,
  helixAmplitudeRatio: 0.045,
  helixCyclesPerYear: 1.2
};

const YEAR_MS = 365.25 * 86400 * 1000;

export function getGalacticFrameTransforms(
  epochMs: number,
  config: GalacticFrameConfig = GALACTIC_FRAME_DEFAULTS
) {
  const years = epochMs / YEAR_MS;
  const precessionDeg = years * config.precessionDegPerYear;
  const tiltRad = THREE.MathUtils.degToRad(config.eclipticToGalacticTiltDeg);
  const nodeRad = THREE.MathUtils.degToRad(config.ascendingNodeDeg + precessionDeg);

  const frameRotation = new THREE.Quaternion()
    .setFromAxisAngle(new THREE.Vector3(0, 1, 0), nodeRad)
    .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), tiltRad));

  const galacticForward = new THREE.Vector3(
    GALACTIC_VELOCITY.x,
    GALACTIC_VELOCITY.y,
    GALACTIC_VELOCITY.z
  ).normalize();

  return { frameRotation, galacticForward };
}

export function computeHelixOffset(params: {
  localOrbit: any;
  orbitRadius: number;
  epochMs: number;
  config?: GalacticFrameConfig;
  forward?: any;
}) {
  const config = params.config ?? GALACTIC_FRAME_DEFAULTS;
  const forward = params.forward ?? new THREE.Vector3(1, 0, 0);
  const radius = Math.max(1e-6, params.orbitRadius);
  const phase = Math.atan2(params.localOrbit.z, params.localOrbit.x);
  const years = params.epochMs / YEAR_MS;
  const wave = Math.sin(phase + years * Math.PI * 2 * config.helixCyclesPerYear);
  const amp = radius * config.helixAmplitudeRatio;
  return forward.clone().multiplyScalar(amp * wave);
}

export function getOrbitRadiusForPlanet(name: string, distanceScaleFactor: number) {
  const el = (ORBITAL_DATA as any)[name];
  if (!el || !el.a) return 0;
  return scaleOrbitRadiusPower(el.a * AU, distanceScaleFactor);
}
