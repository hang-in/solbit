import * as THREE from 'three';

function v3(v: any) {
  return { x: Number(v?.x ?? 0), y: Number(v?.y ?? 0), z: Number(v?.z ?? 0) };
}

function isDebugFocusEnabled() {
  const gv: any = globalThis as any;
  return gv.__DEBUG_FOCUS__ !== undefined ? Boolean(gv.__DEBUG_FOCUS__) : false;
}

function debugFocusLog(payload: Record<string, any>) {
  if (!isDebugFocusEnabled()) return;
  console.log('[FOCUS DEBUG]', JSON.stringify(payload));
}

export function getDefaultGlobalPose(sunRadius: number, pitchDeg = 15) {
  const safeR = Math.max(1, sunRadius);
  const R = Math.max(safeR * 8.5, 900);
  const pitch = THREE.MathUtils.degToRad(pitchDeg);
  const pose = {
    // Base direction: -Y, then tilt by pitch around X-axis.
    position: new THREE.Vector3(0, -Math.cos(pitch) * R, -Math.sin(pitch) * R),
    target: new THREE.Vector3(0, 0, 0)
  };
  debugFocusLog({
    tag: 'getDefaultGlobalPose',
    sunRadius: safeR,
    pitchDeg,
    pitchRad: pitch,
    R,
    pose: { position: v3(pose.position), target: v3(pose.target) },
    coords: 'render'
  });
  return pose;
}

export function computeFocusPose(params: {
  planetPos: any;
  sunPos: any;
  up?: any;
  focusRadius: number;
  fovDeg: number;
  aspect: number;
  phi: number;
  dMinK?: number;
  dMaxK?: number;
  dUnfocusK?: number;
}) {
  const {
    planetPos,
    sunPos,
    focusRadius,
    fovDeg,
    aspect,
    phi,
    dMinK = 4.5,
    dMaxK = 9.0,
    dUnfocusK = 10.5
  } = params;
  const up = params.up?.clone() ?? new THREE.Vector3(0, 1, 0);
  const eps = 1e-8;
  let planetToSun = sunPos.clone().sub(planetPos);
  if (planetToSun.lengthSq() < eps) planetToSun = new THREE.Vector3(0, 0, -1);
  planetToSun.normalize();
  const backDir = planetToSun.clone().multiplyScalar(-1);
  let right = new THREE.Vector3().crossVectors(up, backDir);
  if (right.lengthSq() < eps) right = new THREE.Vector3(1, 0, 0);
  else right.normalize();

  const phiClamped = THREE.MathUtils.clamp(phi, -THREE.MathUtils.degToRad(45), THREE.MathUtils.degToRad(45));
  const viewDir = backDir.clone().multiplyScalar(Math.cos(phiClamped)).add(right.clone().multiplyScalar(Math.sin(phiClamped))).normalize();

  // same distance estimator used by the old path
  const thetaV = ((fovDeg || 60) * Math.PI) / 180 / 2;
  const thetaH = Math.atan(Math.tan(thetaV) * Math.max(aspect || 1, 1e-6));
  const limitingTheta = Math.max(1e-6, Math.min(thetaV, thetaH));
  const geometricDistance = (focusRadius / 0.96) / Math.tan(limitingTheta);

  const dMin = focusRadius * dMinK;
  const dMax = focusRadius * dMaxK;
  const dUnfocus = focusRadius * dUnfocusK;
  const distance = THREE.MathUtils.clamp(Math.max(focusRadius * 6.0, geometricDistance), dMin, dMax);
  const azimuthCenter = Math.atan2(viewDir.x, viewDir.z);

  const pose = {
    cameraPos: planetPos.clone().add(viewDir.clone().multiplyScalar(distance)),
    target: planetPos.clone(),
    dMin,
    dMax,
    dUnfocus,
    azimuthCenter,
    phiMax: THREE.MathUtils.degToRad(45)
  };
  const planetToCam = pose.cameraPos.clone().sub(planetPos).normalize();
  const dotCheck = THREE.MathUtils.clamp(planetToCam.dot(planetToSun), -1, 1);
  debugFocusLog({
    tag: 'computeFocusPose',
    planetToSun: v3(planetToSun),
    camPosWanted: v3(pose.cameraPos),
    dotCheck,
    target: v3(pose.target),
    distance,
    dMin,
    dMax,
    dUnfocus,
    coords: 'focus-relative render'
  });
  return pose;
}
