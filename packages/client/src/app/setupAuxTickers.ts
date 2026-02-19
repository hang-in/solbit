import * as THREE from "three";
import { getLandingRadius } from "./frameModeController.js";
import { getRotationSpeedBoostForOrbitBoost } from "./speedPresets.js";

export function setupHudClockTicker(opts: {
  engine: any;
  hud: () => any;
  state: any;
  timeParams: { orbitSpeedBoost: number };
  earthYearDays: number;
  lReferenceOrbitBoost: number;
}) {
  let earthCounterDays = 0;
  let earthCounterLastPerfMs = performance.now();
  let lastShineYear = 0;
  return opts.engine.onTick(() => {
    const hud = opts.hud();
    hud?.setFps?.(Math.max(0, Math.floor(Number(opts.state.fps) || 0)));
    const now = performance.now();
    const dtSec = Math.max(0, Math.min(1, (now - earthCounterLastPerfMs) / 1000));
    earthCounterLastPerfMs = now;
    const yearsPerMinute = Math.max(
      0,
      opts.timeParams.orbitSpeedBoost / opts.lReferenceOrbitBoost,
    );
    const daysPerSec = (yearsPerMinute * opts.earthYearDays) / 60;
    earthCounterDays += dtSec * daysPerSec;
    const nextUpdate = (opts.engine as any).__simClockNextUpdateMs ?? 0;
    if (now < nextUpdate) return;
    (opts.engine as any).__simClockNextUpdateMs = now + 240;
    const syncedMs = Number(opts.state.syncedTime || Date.now());
    const simLocal = new Intl.DateTimeFormat(undefined, {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    }).format(new Date(syncedMs));
    const elapsedDays = Math.max(0, earthCounterDays);
    const dayCycle = 365;
    const elapsedYears = Math.floor(elapsedDays / dayCycle);
    const dayOfYear = (Math.floor(elapsedDays) % dayCycle) + 1;
    if (elapsedYears > lastShineYear) {
      lastShineYear = elapsedYears;
      hud?.triggerBrandShine?.();
    }
    const dayText = `${dayOfYear}d`;
    const yearText = `+${elapsedYears}y`;
    hud?.setSimClock?.(`${simLocal} | Earth ${dayText} ${yearText}`);
  });
}

export function setupSpaceBackgroundMotionTicker(opts: {
  engine: any;
  camera: any;
  sun: any;
  frameParams: () => { mode: "cinematic" | "galactic" };
  timeParams: () => { orbitSpeedBoost: number };
  spaceBackground: any;
}) {
  const prevSunPos = new THREE.Vector3();
  const sunDelta = new THREE.Vector3();
  const camRight = new THREE.Vector3();
  const camUp = new THREE.Vector3();
  const prevSunNdc = new THREE.Vector3();
  const currSunNdc = new THREE.Vector3();
  let hasPrevNdc = false;
  let seeded = false;
  return opts.engine.onTick(() => {
    const warpBoost =
      opts.frameParams().mode === "galactic" && opts.timeParams().orbitSpeedBoost >= 1
        ? THREE.MathUtils.clamp((opts.timeParams().orbitSpeedBoost - 1) / 2, 0.25, 1.0)
        : 0;
    opts.spaceBackground.setWarpBoost(warpBoost);

    const sunPos = opts.sun.mesh.position;
    if (!seeded) {
      prevSunPos.copy(sunPos);
      seeded = true;
      return;
    }
    sunDelta.copy(sunPos).sub(prevSunPos);
    prevSunPos.copy(sunPos);
    const len = sunDelta.length();
    if (len < 1e-6) return;

    currSunNdc.copy(sunPos).project(opts.camera);
    let usedNdc = false;
    if (
      Number.isFinite(currSunNdc.x) &&
      Number.isFinite(currSunNdc.y) &&
      Number.isFinite(currSunNdc.z)
    ) {
      if (hasPrevNdc) {
        const dxNdc = currSunNdc.x - prevSunNdc.x;
        const dyNdc = currSunNdc.y - prevSunNdc.y;
        const ndcMag = Math.hypot(dxNdc, dyNdc);
        if (ndcMag > 1e-8) {
          const travelStrength = THREE.MathUtils.clamp(0.45 + ndcMag * 80, 0.35, 3.2);
          opts.spaceBackground.setTravelDirection({
            x: -dxNdc / ndcMag,
            y: -dyNdc / ndcMag,
            strength: travelStrength,
          });
          usedNdc = true;
        }
      }
      prevSunNdc.copy(currSunNdc);
      hasPrevNdc = true;
    } else {
      hasPrevNdc = false;
    }
    if (usedNdc) return;

    camRight.setFromMatrixColumn(opts.camera.matrixWorld, 0).normalize();
    camUp.setFromMatrixColumn(opts.camera.matrixWorld, 1).normalize();
    const x = sunDelta.dot(camRight);
    const y = sunDelta.dot(camUp);
    const m = Math.hypot(x, y);
    if (m < 1e-6) return;
    const camToSunDist = Math.max(1e-3, opts.camera.position.distanceTo(sunPos));
    const angularMotion = THREE.MathUtils.clamp(m / camToSunDist, 0, 0.02);
    const travelStrength = THREE.MathUtils.clamp(0.45 + angularMotion * 180, 0.35, 3.2);
    opts.spaceBackground.setTravelDirection({ x: -x / m, y: -y / m, strength: travelStrength });
  });
}

export function setupFocusAndDemoTicker(opts: {
  engine: any;
  camera: any;
  sun: any;
  cameraController: any;
  getFocusBodyName?: () => string;
  hud: () => any;
  planets: () => Map<string, any>;
  firstPersonLandingState: any;
  focusAutoSlowState: any;
  restoreSpeedAfterFocusAutoSlow: () => void;
  demoState: any;
  getDemoActionToken: () => number;
  setDemoInactive: () => void;
  baseVisualRotation: number;
  timeParams: any;
  cineParams: any;
  applyAdaptiveTrailLengths: () => void;
  applyDemoFrameMode: (mode: "cinematic" | "galactic") => void;
  applySpeedPreset: (index: number) => void;
  mSpeedPresetIndex: number;
  onFocusEscapeToSun?: () => void;
  goToDefaultSpaceView: (durationMs?: number) => void;
}) {
  const AUTO_ORBIT_IDLE_MS = 500;
  const AUTO_ORBIT_RAD_PER_SEC = 0.032;
  const AUTO_ORBIT_RAMP_SEC = 0.32;
  const POINTER_MOVE_THRESHOLD_PX = 1.25;
  let lastUserInputMs = performance.now();
  let autoOrbitBlend = 0;
  let lastPointerX: number | null = null;
  let lastPointerY: number | null = null;
  let focusZoomClampActive = false;
  let savedMinDistance = 0.05;
  const markUserInput = () => {
    lastUserInputMs = performance.now();
  };
  const onPointerMove = (ev: PointerEvent | MouseEvent) => {
    const mx = Number((ev as any).movementX ?? 0);
    const my = Number((ev as any).movementY ?? 0);
    let moved = Math.hypot(mx, my);
    if ((!Number.isFinite(moved) || moved <= 0) && Number.isFinite(ev.clientX) && Number.isFinite(ev.clientY)) {
      if (lastPointerX !== null && lastPointerY !== null) {
        moved = Math.hypot(ev.clientX - lastPointerX, ev.clientY - lastPointerY);
      } else {
        moved = 0;
      }
      lastPointerX = ev.clientX;
      lastPointerY = ev.clientY;
    }
    if (moved >= POINTER_MOVE_THRESHOLD_PX) markUserInput();
  };
  const onWheel = (ev: WheelEvent) => {
    const d = Math.hypot(Number(ev.deltaX ?? 0), Number(ev.deltaY ?? 0));
    if (d > 0.1) markUserInput();
  };
  if (typeof window !== "undefined") {
    window.addEventListener("pointermove", onPointerMove as any, { passive: true });
    window.addEventListener("mousemove", onPointerMove as any, { passive: true });
    window.addEventListener("wheel", onWheel as any, { passive: true });
    window.addEventListener("mousedown", markUserInput, { passive: true });
    window.addEventListener("touchstart", markUserInput, { passive: true });
    window.addEventListener("keydown", markUserInput);
  }

  const offTick = opts.engine.onTick((dtMs: number) => {
    const dtSec = Math.max(0, Number(dtMs || 0)) / 1000;
    const focusBodyNameFromState = String(opts.getFocusBodyName?.() ?? "").trim();
    const focusBodyName = focusBodyNameFromState || String(opts.cameraController?.focusBodyName ?? "").trim();
    const canTrackFocusedBody =
      !opts.demoState.active &&
      !opts.firstPersonLandingState.active &&
      !opts.firstPersonLandingState.transitioning &&
      Boolean(focusBodyName) &&
      focusBodyName !== "Sun";

    if (canTrackFocusedBody) {
      const planets = opts.planets();
      const focusBody = planets.get(focusBodyName);
      const targetPos = focusBody?.root?.position?.clone?.();
      const controls: any = (opts.engine as any).getControls?.();
      if (focusBody && targetPos && controls?.target?.copy) {
        // Focus mode zoom clamp: prevent overly-close inspection.
        const renderRadius = Math.max(
          1e-3,
          Number(focusBody.getRenderRadius?.() ?? 1) *
            Math.max(0.1, Number(focusBody.mesh?.scale?.x ?? 1)),
        );
        // "80% zoom-in" rule: reduce max zoom-in amount by 20% (distance x1.25).
        const focusMinDistance = THREE.MathUtils.clamp(renderRadius * 2.5, 20, 2000);
        if (!focusZoomClampActive) {
          savedMinDistance = Number.isFinite(controls.minDistance)
            ? Number(controls.minDistance)
            : 0.05;
          focusZoomClampActive = true;
        }
        controls.minDistance = Math.max(savedMinDistance, focusMinDistance);

        const prevTarget = controls.target.clone();
        const delta = targetPos.clone().sub(prevTarget);
        // Keep focused body centered by moving camera with target drift each frame.
        if (delta.lengthSq() > 1e-10) {
          opts.camera.position.add(delta);
        }
        controls.target.copy(targetPos);

        const idleMs = performance.now() - lastUserInputMs;
        const wantsAutoOrbit =
          idleMs >= AUTO_ORBIT_IDLE_MS && !opts.engine.isCameraAnimating?.() ? 1 : 0;
        const ramp = THREE.MathUtils.clamp(
          dtSec / Math.max(1e-3, AUTO_ORBIT_RAMP_SEC),
          0,
          1,
        );
        autoOrbitBlend = THREE.MathUtils.lerp(autoOrbitBlend, wantsAutoOrbit, ramp);
        if (autoOrbitBlend > 1e-3 && dtSec > 0) {
          const axis = focusBody.getAxisWorldDirection?.() ?? new THREE.Vector3(0, 1, 0);
          const rotationPeriod = Number(focusBody?.elements?.rotationPeriod ?? 1);
          const spinSign = rotationPeriod < 0 ? -1 : 1;
          const oppositeSpinSign = -spinSign;
          const angle =
            AUTO_ORBIT_RAD_PER_SEC * dtSec * oppositeSpinSign * autoOrbitBlend;
          const offset = opts.camera.position.clone().sub(targetPos);
          if (offset.lengthSq() > 1e-10) {
            offset.applyAxisAngle(axis, angle);
            opts.camera.position.copy(targetPos.clone().add(offset));
            opts.camera.lookAt(targetPos);
          }
        }
        controls.update?.();
      }
    } else {
      const controls: any = (opts.engine as any).getControls?.();
      if (focusZoomClampActive && controls) {
        controls.minDistance = savedMinDistance;
      }
      focusZoomClampActive = false;
      autoOrbitBlend = THREE.MathUtils.lerp(
        autoOrbitBlend,
        0,
        THREE.MathUtils.clamp(dtSec / Math.max(1e-3, AUTO_ORBIT_RAMP_SEC), 0, 1),
      );
    }

    if (
      opts.focusAutoSlowState.active &&
      !opts.firstPersonLandingState.active &&
      !opts.firstPersonLandingState.transitioning
    ) {
      const sinceArmMs = performance.now() - opts.focusAutoSlowState.armedAtMs;
      if (sinceArmMs < 900) return;
      const planets = opts.planets();
      const targetPos =
        opts.focusAutoSlowState.bodyName === "Sun"
          ? opts.sun.mesh.position.clone()
          : planets.get(opts.focusAutoSlowState.bodyName)?.root?.position?.clone?.();
      if (!targetPos) {
        opts.restoreSpeedAfterFocusAutoSlow();
      } else {
        const d = opts.camera.position.distanceTo(targetPos);
        if (d >= opts.focusAutoSlowState.restoreDistance) {
          // Zoom-out escape from focus: jump to M and return to default space view.
          opts.focusAutoSlowState.active = false;
          opts.focusAutoSlowState.bodyName = "Sun";
          opts.hud()?.setSpeedOverride?.(null);
          opts.onFocusEscapeToSun?.();
          opts.applySpeedPreset(opts.mSpeedPresetIndex);
          opts.goToDefaultSpaceView(700);
          return;
        }
      }
    }

    if (!opts.demoState.active) return;
    const token = opts.getDemoActionToken();
    const now = performance.now();
    const elapsed = now - opts.demoState.startMs;
    const elapsedSec = Math.max(0, Math.floor(elapsed / 1000));
    const hud = opts.hud();
    if (elapsedSec <= 3) hud?.setDemoCounter?.(3 - elapsedSec);
    else hud?.setDemoCounter?.(Math.min(13, elapsedSec - 3));
    const motionT = elapsed - opts.demoState.delayMs;
    if (motionT < 0) return;
    if (token !== opts.getDemoActionToken()) return;

    const sunPos = opts.sun.mesh.position.clone();
    const radius = getLandingRadius({ sun: opts.sun, cineParams: opts.cineParams });
    const easeInOut = (t: number) =>
      t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
    const easeOut = (t: number) =>
      t <= 0 ? 0 : t >= 1 ? 1 : 1 - Math.pow(1 - t, 3);
    const maybeApplyAdaptiveTrailLengths = () => {
      if (now - opts.demoState.lastAdaptiveApplyMs < 120) return;
      opts.demoState.lastAdaptiveApplyMs = now;
      opts.applyAdaptiveTrailLengths();
    };

    const a = THREE.MathUtils.clamp(motionT / opts.demoState.phaseAms, 0, 1);
    if (a < 1) {
      const aEased = easeInOut(a);
      const yaw = opts.demoState.yawSign * THREE.MathUtils.degToRad(26) * aEased;
      const lift = Math.sin(aEased * Math.PI) * radius * 0.05;
      const startLen = Math.max(1e-3, opts.demoState.startOffset.length());
      const targetLen = Math.max(startLen * 1.35, radius * 2.8);
      const startDir = opts.demoState.startOffset.clone().normalize();
      const targetDir = new THREE.Vector3(0.82, 0.08, 0.42).normalize();
      const dir = startDir.lerp(targetDir, aEased).normalize();
      const len = THREE.MathUtils.lerp(startLen, targetLen, aEased);
      const offset = dir
        .multiplyScalar(len)
        .applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw)
        .add(new THREE.Vector3(0, lift, 0));
      const camPos = sunPos.clone().add(offset);
      opts.camera.position.copy(camPos);
      opts.camera.up.set(0, 1, 0);
      opts.camera.lookAt(sunPos);
      opts.timeParams.orbitSpeedBoost = 0.45;
      opts.timeParams.rotationSpeedBoost = getRotationSpeedBoostForOrbitBoost(0.45);
      opts.sun.setRotationMultiplier(
        opts.baseVisualRotation * opts.timeParams.rotationSpeedBoost,
      );
      maybeApplyAdaptiveTrailLengths();
      return;
    }

    if (!opts.demoState.modeSwitched) {
      opts.demoState.modeSwitched = true;
      opts.demoState.phaseBOffsetStart.copy(opts.camera.position).sub(sunPos);
      opts.applyDemoFrameMode("galactic");
    }

    const b = THREE.MathUtils.clamp(
      (motionT - opts.demoState.phaseAms) / opts.demoState.phaseBms,
      0,
      1,
    );
    const bEased = easeInOut(b);
    const targetOffsetB = new THREE.Vector3(1.0, -0.04, 0.33)
      .normalize()
      .multiplyScalar(radius * 3.8);
    const arcYaw = opts.demoState.yawSign * THREE.MathUtils.degToRad(22) * bEased;
    const offsetB = opts.demoState.phaseBOffsetStart
      .clone()
      .lerp(targetOffsetB, bEased)
      .applyAxisAngle(new THREE.Vector3(0, 1, 0), arcYaw)
      .add(new THREE.Vector3(0, radius * 0.08 * Math.sin(bEased * Math.PI), 0));
    const camPosB = sunPos.clone().add(offsetB);
    opts.camera.position.copy(camPosB);
    opts.camera.up.set(0, 1, 0);
    opts.camera.lookAt(sunPos);

    const orbitBoostB = THREE.MathUtils.lerp(0.6, 1.95, bEased);
    opts.timeParams.orbitSpeedBoost = orbitBoostB;
    opts.timeParams.rotationSpeedBoost = getRotationSpeedBoostForOrbitBoost(orbitBoostB);
    opts.sun.setRotationMultiplier(
      opts.baseVisualRotation * opts.timeParams.rotationSpeedBoost,
    );
    maybeApplyAdaptiveTrailLengths();

    const phaseCStartT = opts.demoState.phaseAms + opts.demoState.phaseBms;
    if (motionT >= phaseCStartT) {
      if (!opts.demoState.phaseCSwitched) {
        opts.demoState.phaseCSwitched = true;
        opts.demoState.phaseCOffsetStart.copy(opts.camera.position).sub(sunPos);
        opts.camera.getWorldDirection(opts.demoState.phaseCLookDir);
        if (opts.demoState.phaseCLookDir.lengthSq() < 1e-8) {
          opts.demoState.phaseCLookDir.set(0, 0, -1);
        } else {
          opts.demoState.phaseCLookDir.normalize();
        }
      }
      const e = THREE.MathUtils.clamp(
        (motionT - phaseCStartT) / opts.demoState.phaseCms,
        0,
        1,
      );
      const eEased = easeOut(e);
      const accel = eEased * eEased;
      const escapeDir = opts.demoState.phaseCLookDir.clone().normalize();
      const side = new THREE.Vector3()
        .crossVectors(new THREE.Vector3(0, 1, 0), escapeDir)
        .normalize();
      const advance = radius * (0.3 * eEased + 6.2 * accel);
      const camPosEscape = sunPos
        .clone()
        .add(opts.demoState.phaseCOffsetStart)
        .add(escapeDir.multiplyScalar(advance));
      opts.camera.position.copy(camPosEscape);
      opts.camera.up.set(0, 1, 0);
      const lookTargetEscape = camPosEscape
        .clone()
        .add(opts.demoState.phaseCLookDir.clone().multiplyScalar(radius * 3.6))
        .add(side.multiplyScalar(opts.demoState.yawSign * radius * 1.2))
        .add(new THREE.Vector3(0, -radius * 0.09, 0));
      opts.camera.lookAt(lookTargetEscape);

      const escapeBoost = THREE.MathUtils.lerp(1.95, 3.1, accel);
      opts.timeParams.orbitSpeedBoost = escapeBoost;
      opts.timeParams.rotationSpeedBoost = getRotationSpeedBoostForOrbitBoost(escapeBoost);
      opts.sun.setRotationMultiplier(
        opts.baseVisualRotation * opts.timeParams.rotationSpeedBoost,
      );
      maybeApplyAdaptiveTrailLengths();

      const sunNdc = sunPos.clone().project(opts.camera);
      const sunOut =
        !Number.isFinite(sunNdc.x) ||
        !Number.isFinite(sunNdc.y) ||
        sunNdc.z < -1.0 ||
        sunNdc.z > 1.0 ||
        Math.abs(sunNdc.x) > 1.08 ||
        Math.abs(sunNdc.y) > 1.08;
      if (!opts.demoState.returnTriggered && (sunOut || e >= 0.999)) {
        opts.demoState.returnTriggered = true;
        opts.setDemoInactive();
        const controls = (opts.engine as any).getControls?.();
        if (controls) controls.enabled = opts.demoState.controlsWasEnabled;
        opts.applyDemoFrameMode("cinematic");
        if (opts.demoState.restoreSpeedPresetIndex >= 0) {
          opts.applySpeedPreset(opts.demoState.restoreSpeedPresetIndex);
        } else {
          opts.timeParams.orbitSpeedBoost = opts.demoState.restoreOrbitSpeedBoost;
          opts.timeParams.rotationSpeedBoost = opts.demoState.restoreRotationSpeedBoost;
          opts.sun.setRotationMultiplier(
            opts.baseVisualRotation * opts.timeParams.rotationSpeedBoost,
          );
        }
        window.setTimeout(() => {
          if (
            opts.firstPersonLandingState.active ||
            opts.firstPersonLandingState.transitioning
          ) {
            return;
          }
          opts.goToDefaultSpaceView(1700);
        }, 180);
        return;
      }
      return;
    }

    if (motionT >= phaseCStartT + opts.demoState.phaseCms) {
      opts.setDemoInactive();
      hud?.setDemoCounter?.(null);
      const controls = (opts.engine as any).getControls?.();
      if (controls) controls.enabled = opts.demoState.controlsWasEnabled;
    }
  });

  return () => {
    offTick?.();
    if (typeof window !== "undefined") {
      window.removeEventListener("pointermove", onPointerMove as any);
      window.removeEventListener("mousemove", onPointerMove as any);
      window.removeEventListener("wheel", onWheel as any);
      window.removeEventListener("mousedown", markUserInput as any);
      window.removeEventListener("touchstart", markUserInput as any);
      window.removeEventListener("keydown", markUserInput as any);
    }
  };
}
