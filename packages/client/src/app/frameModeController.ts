import * as THREE from "three";
import { AU, ORBITAL_DATA } from "@solbit/shared";
import { scaleOrbitRadiusPower } from "../entities/scale.js";

export type FrameMode = "cinematic" | "galactic";

const GALACTIC_VIEW_OVERRIDE = {
  enabled: true,
  pos: new THREE.Vector3(3960.4, 0, 0),
};
const CINEMATIC_VIEW_OVERRIDE = {
  enabled: true,
  pos: new THREE.Vector3(670, 640, 950),
  dir: new THREE.Vector3(-0.5, -0.45, -0.7).normalize(),
};

export function getLandingRadius(params: {
  sun: any;
  cineParams: { distanceScaleFactor: number };
}): number {
  const { sun, cineParams } = params;
  const innerRadius =
    scaleOrbitRadiusPower(
      ORBITAL_DATA.Mars.a * AU,
      cineParams.distanceScaleFactor,
    ) * 1.35;
  const sunRadius = sun.getRenderRadius();
  return Math.max(innerRadius, sunRadius * 2.2);
}

export function applyFrameModeCameraPose(params: {
  mode: FrameMode;
  durationMs?: number;
  engine: any;
  sun: any;
  landingRadius: number;
}): void {
  const { mode, durationMs = 850, engine, sun, landingRadius } = params;
  if (mode === "galactic" && GALACTIC_VIEW_OVERRIDE.enabled) {
    const pos = GALACTIC_VIEW_OVERRIDE.pos.clone();
    const target = new THREE.Vector3(0, 0, 0);
    engine.setFollowTarget(null);
    (engine as any).animateCameraTo(pos, target, durationMs);
    return;
  }
  if (mode === "cinematic" && CINEMATIC_VIEW_OVERRIDE.enabled) {
    const pos = CINEMATIC_VIEW_OVERRIDE.pos.clone();
    const target = pos
      .clone()
      .add(CINEMATIC_VIEW_OVERRIDE.dir.clone().multiplyScalar(1000));
    engine.setFollowTarget(null);
    (engine as any).animateCameraTo(pos, target, durationMs);
    return;
  }
  const target = sun.mesh.position.clone();
  const deg30 = THREE.MathUtils.degToRad(30);
  const pos =
    mode === "galactic"
      ? new THREE.Vector3(Math.sin(deg30), Math.cos(deg30), 0)
          .multiplyScalar(landingRadius * 3.0)
          .add(target)
      : new THREE.Vector3(0, -Math.cos(deg30), -Math.sin(deg30))
          .multiplyScalar(landingRadius)
          .add(target);

  engine.setFollowTarget(null);
  (engine as any).animateCameraTo(pos, target, durationMs);
}

export function getFitSolarSystemPose(params: {
  sun: any;
  landingRadius: number;
}): { pos: any; target: any } {
  const { sun, landingRadius } = params;
  const target = sun.mesh.position.clone();
  const deg30 = THREE.MathUtils.degToRad(30);
  const pos = new THREE.Vector3(0, -Math.cos(deg30), -Math.sin(deg30))
    .multiplyScalar(landingRadius * 1.5)
    .add(target);
  return { pos, target };
}
