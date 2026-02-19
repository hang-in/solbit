import * as THREE from 'three';
import { computeFocusPose, getDefaultGlobalPose } from './poses.js';

export type CameraMode = 'global' | 'focus';

function v3(v: any) {
  return { x: Number(v?.x ?? 0), y: Number(v?.y ?? 0), z: Number(v?.z ?? 0) };
}

function q4(q: any) {
  return { x: Number(q?.x ?? 0), y: Number(q?.y ?? 0), z: Number(q?.z ?? 0), w: Number(q?.w ?? 1) };
}

function isDebugFocusEnabled() {
  const gv: any = globalThis as any;
  return gv.__DEBUG_FOCUS__ !== undefined ? Boolean(gv.__DEBUG_FOCUS__) : false;
}

function debugFocusLog(payload: Record<string, any>) {
  if (!isDebugFocusEnabled()) return;
  console.log('[FOCUS DEBUG]', JSON.stringify(payload));
}

export class CameraController {
  mode: CameraMode = 'global';
  focusBodyName = 'Sun';
  private pendingFocus: { bodyName: string; durationMs: number } | null = null;
  private focusDUnfocus = 0;
  private focusAzimuthCenter = 0;
  private focusGraceMs = 0;
  private focusPhi = 0;
  private focusDistance = 0;
  private focusPhiMax = THREE.MathUtils.degToRad(45);
  private focusDMin = 0;
  private focusDMax = 0;
  private prevControlsAzimuth: number | null = null;
  private prevEnableDamping: boolean | null = null;
  private prevDampingFactor: number | null = null;
  private prevAutoRotate: boolean | null = null;

  getPendingFocus() {
    return this.pendingFocus;
  }

  clearPendingFocus() {
    this.pendingFocus = null;
  }

  tickFocusGrace(dtMs: number) {
    if (this.focusGraceMs <= 0) return;
    this.focusGraceMs = Math.max(0, this.focusGraceMs - Math.max(0, dtMs));
  }

  getFocusGraceMs() {
    return this.focusGraceMs;
  }

  getFocusOrbitState() {
    return {
      phi: this.focusPhi,
      d: this.focusDistance,
      phiMax: this.focusPhiMax,
      dMin: this.focusDMin,
      dMax: this.focusDMax
    };
  }

  private static normalizeAngle(a: number) {
    let x = a;
    while (x > Math.PI) x -= Math.PI * 2;
    while (x < -Math.PI) x += Math.PI * 2;
    return x;
  }

  captureFocusInputState(controls: any) {
    if (this.mode !== 'focus' || !controls) return;
    const az = controls.getAzimuthalAngle?.();
    if (Number.isFinite(az)) {
      if (this.prevControlsAzimuth == null) this.prevControlsAzimuth = az;
      const prevAzimuth = this.prevControlsAzimuth ?? az;
      const delta = CameraController.normalizeAngle(az - prevAzimuth);
      this.prevControlsAzimuth = az;
      this.focusPhi = THREE.MathUtils.clamp(this.focusPhi + delta, -this.focusPhiMax, this.focusPhiMax);
    }
    const dist = controls.getDistance?.();
    if (Number.isFinite(dist)) {
      this.focusDistance = THREE.MathUtils.clamp(dist, this.focusDMin, this.focusDMax);
    }
  }

  enterGlobal(opts: {
    durationMs?: number;
    immediatePoseSnap?: boolean;
    sunRadius: number;
    camera: any;
    controls: any;
    animateTo: (pos: any, target: any, durationMs: number) => void;
    applyGlobalBounds: () => void;
  }) {
    this.mode = 'global';
    this.focusBodyName = 'Sun';
    this.pendingFocus = null;
    this.focusDUnfocus = 0;
    this.focusGraceMs = 0;
    this.focusPhi = 0;
    this.focusDistance = 0;
    this.focusPhiMax = THREE.MathUtils.degToRad(45);
    this.focusDMin = 0;
    this.focusDMax = 0;
    this.prevControlsAzimuth = null;
    if (opts.camera?.up?.set) opts.camera.up.set(0, 1, 0);
    if (opts.controls?.object?.up?.set) opts.controls.object.up.set(0, 1, 0);
    if (opts.controls) {
      if (this.prevEnableDamping !== null) opts.controls.enableDamping = this.prevEnableDamping;
      if (this.prevDampingFactor !== null) opts.controls.dampingFactor = this.prevDampingFactor;
      if (this.prevAutoRotate !== null) opts.controls.autoRotate = this.prevAutoRotate;
      opts.controls.target.set(0, 0, 0);
      opts.controls.minPolarAngle = 0;
      opts.controls.maxPolarAngle = Math.PI;
      opts.controls.minAzimuthAngle = -Infinity;
      opts.controls.maxAzimuthAngle = Infinity;
      opts.controls.update();
    }
    opts.applyGlobalBounds();
    const pose = getDefaultGlobalPose(opts.sunRadius);
    const durationMs = Math.max(0, opts.durationMs ?? 650);
    const immediatePoseSnap =
      opts.immediatePoseSnap !== undefined
        ? Boolean(opts.immediatePoseSnap)
        : true;
    // Optional: skip immediate snap to avoid two-step camera jumps in chained transitions.
    if (immediatePoseSnap) {
      if (opts.camera?.position?.copy) opts.camera.position.copy(pose.position);
      if (opts.controls?.target?.copy) opts.controls.target.copy(pose.target);
      if (opts.camera?.lookAt) opts.camera.lookAt(pose.target);
      if (opts.controls?.update) opts.controls.update();
    }
    debugFocusLog({
      tag: 'enterGlobal',
      mode: this.mode,
      focusBodyName: this.focusBodyName,
      sunRadius: opts.sunRadius,
      pose: { position: v3(pose.position), target: v3(pose.target) },
      controls: opts.controls ? {
        target: v3(opts.controls.target),
        minDistance: opts.controls.minDistance,
        maxDistance: opts.controls.maxDistance,
        minAzimuth: opts.controls.minAzimuthAngle,
        maxAzimuth: opts.controls.maxAzimuthAngle,
        minPolar: opts.controls.minPolarAngle,
        maxPolar: opts.controls.maxPolarAngle
      } : null,
      camera: opts.camera ? {
        position: v3(opts.camera.position),
        quaternion: q4(opts.camera.quaternion)
      } : null,
      coords: 'render'
    });
    if (durationMs > 0) {
      opts.animateTo(pose.position, pose.target, durationMs);
    }
  }

  enterFocus(bodyName: string, durationMs = 420) {
    this.mode = 'focus';
    this.focusBodyName = bodyName;
    this.pendingFocus = { bodyName, durationMs: Math.max(180, durationMs) };
    this.focusGraceMs = 500;
    this.prevControlsAzimuth = null;
    debugFocusLog({
      tag: 'enterFocus',
      mode: this.mode,
      bodyName,
      requestedDurationMs: durationMs,
      queuedDurationMs: this.pendingFocus.durationMs,
      focusGraceMs: this.focusGraceMs
    });
  }

  applyPendingFocus(opts: {
    camera: any;
    controls: any;
    sunPos: any;
    focusRadius: number;
    animateTo: (pos: any, target: any, durationMs: number) => void;
  }) {
    if (!this.pendingFocus) return;
    const { durationMs } = this.pendingFocus;
    const bodyName = this.pendingFocus.bodyName;
    this.pendingFocus = null;
    if (opts.camera?.up?.set) opts.camera.up.set(0, 1, 0);
    if (opts.controls?.object?.up?.set) opts.controls.object.up.set(0, 1, 0);
    const pose = computeFocusPose({
      planetPos: new THREE.Vector3(0, 0, 0),
      sunPos: opts.sunPos,
      up: new THREE.Vector3(0, 1, 0),
      focusRadius: Math.max(1, opts.focusRadius),
      fovDeg: opts.camera?.fov ?? 60,
      aspect: opts.camera?.aspect ?? 1,
      phi: 0
    });
    this.focusAzimuthCenter = pose.azimuthCenter;
    this.focusDUnfocus = pose.dUnfocus;
    this.focusGraceMs = Math.max(this.focusGraceMs, 500);
    this.focusPhi = 0;
    this.focusPhiMax = pose.phiMax;
    this.focusDMin = pose.dMin;
    this.focusDMax = pose.dMax;
    this.focusDistance = pose.cameraPos.distanceTo(pose.target);
    if (opts.controls) {
      if (this.prevEnableDamping === null) this.prevEnableDamping = Boolean(opts.controls.enableDamping);
      if (this.prevDampingFactor === null) this.prevDampingFactor = Number(opts.controls.dampingFactor ?? 0.05);
      if (this.prevAutoRotate === null) this.prevAutoRotate = Boolean(opts.controls.autoRotate);
      opts.controls.enableDamping = false;
      opts.controls.dampingFactor = 0;
      opts.controls.autoRotate = false;
      opts.controls.target.copy(pose.target);
      opts.controls.minPolarAngle = 0;
      opts.controls.maxPolarAngle = Math.PI;
      opts.controls.minAzimuthAngle = -Infinity;
      opts.controls.maxAzimuthAngle = Infinity;
      opts.controls.minDistance = pose.dMin;
      opts.controls.maxDistance = pose.dUnfocus * 1.2;
      this.prevControlsAzimuth = Number.isFinite(opts.controls.getAzimuthalAngle?.())
        ? opts.controls.getAzimuthalAngle()
        : null;
      opts.controls.update();
    }
    // Force one-frame snap before animation so runtime constraints see valid focus pose immediately.
    if (opts.camera?.position?.copy) opts.camera.position.copy(pose.cameraPos);
    if (opts.camera?.lookAt) opts.camera.lookAt(pose.target);
    if (opts.controls) {
      opts.controls.target.copy(pose.target);
      opts.controls.update();
    }
    const dNow = opts.camera?.position?.distanceTo?.(pose.target) ?? null;
    const sunDir = new THREE.Vector3(0, 0, 0).sub(opts.sunPos).normalize();
    const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), sunDir);
    if (right.lengthSq() > 1e-8) right.normalize();
    const baseView = sunDir.clone().multiplyScalar(-1);
    debugFocusLog({
      tag: 'focusCapture',
      bodyName,
      P: v3(new THREE.Vector3(0, 0, 0)),
      S: v3(opts.sunPos),
      coords: 'focus-relative render',
      focusRadius: opts.focusRadius,
      sunDir: v3(sunDir),
      right: v3(right),
      baseView: v3(baseView),
      dMin: pose.dMin,
      dMax: pose.dMax,
      dUnfocus: pose.dUnfocus,
      dNow,
      controls: opts.controls ? {
        target: v3(opts.controls.target),
        minDistance: opts.controls.minDistance,
        maxDistance: opts.controls.maxDistance,
        minAzimuth: opts.controls.minAzimuthAngle,
        maxAzimuth: opts.controls.maxAzimuthAngle,
        minPolar: opts.controls.minPolarAngle,
        maxPolar: opts.controls.maxPolarAngle
      } : null,
      camera: opts.camera ? {
        position: v3(opts.camera.position),
        quaternion: q4(opts.camera.quaternion),
        lookAtTarget: v3(pose.target)
      } : null
    });
    opts.animateTo(pose.cameraPos, pose.target, Math.max(300, Math.min(600, durationMs)));
  }

  shouldUnfocus(cameraPos: any, target: any) {
    if (this.mode !== 'focus' || this.focusDUnfocus <= 0) return false;
    return cameraPos.distanceTo(target) > this.focusDUnfocus;
  }
}
