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
    if (token !== opts.getDemoActionToken()) return;

    const hud = opts.hud();
    const sunPos = opts.sun.mesh.position.clone();
    const radius = getLandingRadius({ sun: opts.sun, cineParams: opts.cineParams });
    const easeInOut = (t: number) =>
      t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
    const maybeApplyAdaptiveTrailLengths = () => {
      if (now - opts.demoState.lastAdaptiveApplyMs < 120) return;
      opts.demoState.lastAdaptiveApplyMs = now;
      opts.applyAdaptiveTrailLengths();
    };
    const setDemoCamera = (position: any, target: any, up?: any) => {
      opts.camera.position.copy(position);
      opts.camera.up.copy(up ?? new THREE.Vector3(0, 1, 0));
      opts.camera.lookAt(target);
      const controls: any = (opts.engine as any).getControls?.();
      if (controls?.target?.copy) {
        controls.target.copy(target);
        controls.update?.();
      }
    };

    // Phase timeline (cinematic / slow tour):
    // P1: zoom out and align +Y view
    // P2: rotate to forward direction (-X,+Y,+Z)
    // P2.5: hold this aligned view long enough to observe orbital traces
    // P3: zoom in so inner planets are visible
    // P4: travel focus sweep Venus -> Neptune
    const phase1Ms = 7000;
    const phase2Ms = 7000;
    // L speed baseline in this project is ~1 Earth year / 60s.
    // Mars orbital period ~= 1.88 Earth years -> about 113s hold.
    const phaseHoldMarsOrbitMs = 113000;
    const phase3Ms = 6000;
    const phase4DefaultMs = 30000;
    const phaseBaseMs = phase1Ms + phase2Ms + phaseHoldMarsOrbitMs + phase3Ms;
    let totalMs = phaseBaseMs + phase4DefaultMs;
    const motionT = Math.max(0, elapsed);
    const remainingSec = Math.max(0, Math.ceil((totalMs - motionT) / 1000));
    hud?.setDemoCounter?.(remainingSec);

    opts.timeParams.rotationSpeedBoost = getRotationSpeedBoostForOrbitBoost(opts.timeParams.orbitSpeedBoost);
    opts.sun.setRotationMultiplier(
      opts.baseVisualRotation * opts.timeParams.rotationSpeedBoost,
    );
    maybeApplyAdaptiveTrailLengths();

    const phase1End = phase1Ms;
    const phase2End = phase1End + phase2Ms;
    const phaseHoldEnd = phase2End + phaseHoldMarsOrbitMs;
    const phase3End = phaseHoldEnd + phase3Ms;

    if (motionT <= phase1End) {
      const t = easeInOut(THREE.MathUtils.clamp(motionT / phase1Ms, 0, 1));
      const startOffset = opts.demoState.startOffset.clone();
      const p1Offset = new THREE.Vector3(0.08, 1.15, 0.12).normalize().multiplyScalar(radius * 5.6);
      setDemoCamera(
        sunPos.clone().add(startOffset.lerp(p1Offset, t)),
        sunPos,
        new THREE.Vector3(0, 0, -1),
      );
      return;
    }

    if (motionT <= phase2End) {
      const t = easeInOut(THREE.MathUtils.clamp((motionT - phase1End) / phase2Ms, 0, 1));
      const from = new THREE.Vector3(0.08, 1.15, 0.12).normalize().multiplyScalar(radius * 5.6);
      // Camera->Sun direction becomes (-X,+Y,+Z), so camera offset uses opposite (+X,-Y,-Z).
      const to = new THREE.Vector3(1, -1, -1).normalize().multiplyScalar(radius * 5.4);
      const offset = from.clone().lerp(to, t);
      setDemoCamera(
        sunPos.clone().add(offset),
        sunPos,
        new THREE.Vector3(0, 1, 0),
      );
      return;
    }

    if (motionT <= phaseHoldEnd) {
      const dir = new THREE.Vector3(1, -1, -1).normalize();
      const dist = radius * 5.4;
      const offset = dir.clone().multiplyScalar(dist);
      setDemoCamera(
        sunPos.clone().add(offset),
        sunPos,
        new THREE.Vector3(0, 1, 0),
      );
      return;
    }

    if (motionT <= phase3End) {
      const t = easeInOut(THREE.MathUtils.clamp((motionT - phaseHoldEnd) / phase3Ms, 0, 1));
      const dir = new THREE.Vector3(1, -1, -1).normalize();
      const farDist = radius * 5.4;
      const nearDist = radius * 2.15; // inner planets still in frame
      const dist = THREE.MathUtils.lerp(farDist, nearDist, t);
      const offset = dir.clone().multiplyScalar(dist);
      setDemoCamera(
        sunPos.clone().add(offset),
        sunPos,
        new THREE.Vector3(0, 1, 0),
      );
      return;
    }

    if (motionT > phase3End) {
      const planets = opts.planets();
      // Planet-by-planet cinematic sweep (screensaver style).
      if (!opts.demoState.__tourPlan || opts.demoState.__tourPlanVersion !== 1) {
        const tourNames = ["Venus", "Earth", "Mars", "Jupiter", "Saturn", "Uranus", "Neptune"];
        const transitionMs = 5000;
        const plan: Array<{ name: string; transitionMs: number; dwellMs: number; omega: number; spinSign: number }> = [];
        for (const name of tourNames) {
          const body = planets.get(name);
          if (!body) continue;
          const rotHoursRaw = Math.abs(Number(body?.elements?.rotationPeriod ?? 24));
          const rotHours = Number.isFinite(rotHoursRaw) && rotHoursRaw > 1e-6 ? rotHoursRaw : 24;
          // Camera rotates slightly faster than perceived spin, but heavily compressed to keep watchable.
          const spinProxy = 1 / Math.sqrt(Math.max(1, rotHours));
          const omega = THREE.MathUtils.clamp((0.05 + spinProxy * 0.55) * 1.15, 0.06, 0.24);
          const oneRevolutionMs = (Math.PI * 2 / Math.max(1e-6, omega)) * 1000;
          void oneRevolutionMs;
          const dwellMs = 30000;
          const spinSign = Number(body?.elements?.rotationPeriod ?? 24) < 0 ? -1 : 1;
          plan.push({ name, transitionMs, dwellMs, omega, spinSign });
        }
        opts.demoState.__tourPlan = plan;
        opts.demoState.__tourPlanVersion = 1;
        opts.demoState.__tourTotalMs = plan.reduce((acc: number, s: any) => acc + s.transitionMs + s.dwellMs, 0);
      }

      const tourPlan: Array<any> = Array.isArray(opts.demoState.__tourPlan) ? opts.demoState.__tourPlan : [];
      const tourTotalMs = Math.max(1, Number(opts.demoState.__tourTotalMs ?? phase4DefaultMs));
      totalMs = phaseBaseMs + tourTotalMs;

      // Planet sweep section is deliberately slower than L for readability.
      const sweepOrbitBoost = 0.09;
      opts.timeParams.orbitSpeedBoost = sweepOrbitBoost;
      opts.timeParams.rotationSpeedBoost = getRotationSpeedBoostForOrbitBoost(sweepOrbitBoost);
      opts.sun.setRotationMultiplier(
        opts.baseVisualRotation * opts.timeParams.rotationSpeedBoost,
      );

      const tTour = motionT - phase3End;
      let cursor = 0;
      const phase3CamDir = new THREE.Vector3(1, -1, -1).normalize();
      const phase3CamPos = sunPos.clone().add(phase3CamDir.clone().multiplyScalar(radius * 2.15));
      const phase3CamTarget = sunPos.clone();
      let handledTour = false;

      const getBodyShot = (body: any, orbitAngleRad = 0) => {
        const bodyPos = body.root.position.clone();
        const bodyR = Math.max(
          1,
          Number(body.getRenderRadius?.() ?? 1) * Math.max(0.1, Number(body.mesh?.scale?.x ?? 1)),
        );
        const radial = bodyPos.clone().sub(sunPos);
        const dir = radial.lengthSq() > 1e-8
          ? radial.normalize()
          : new THREE.Vector3(1, -0.2, -0.5).normalize();
        const side = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), dir).normalize();
        const orbitBase = dir.clone().multiplyScalar(Math.max(bodyR * 4.2, radius * 0.35))
          .add(side.multiplyScalar(Math.max(bodyR * 1.2, radius * 0.08)));
        const orbitRot = orbitBase.applyAxisAngle(new THREE.Vector3(0, 1, 0), orbitAngleRad);
        const upLift = new THREE.Vector3(0, 1, 0).multiplyScalar(bodyR * 1.05);
        return {
          cam: bodyPos.clone().add(orbitRot).add(upLift),
          target: bodyPos.clone().add(new THREE.Vector3(0, bodyR * 0.18, 0)),
        };
      };

      for (let i = 0; i < tourPlan.length; i += 1) {
        const step = tourPlan[i];
        const body = planets.get(step.name);
        if (!body?.root?.position) continue;

        const transitionStart = cursor;
        const transitionEnd = transitionStart + step.transitionMs;
        const dwellEnd = transitionEnd + step.dwellMs;

        const prevBody = i > 0 ? planets.get(tourPlan[i - 1]?.name) : null;
        const prevShot = prevBody?.root?.position
          ? getBodyShot(prevBody, 0)
          : { cam: phase3CamPos.clone(), target: phase3CamTarget.clone() };
        const nextShot = getBodyShot(body, 0);

        if (tTour <= transitionEnd) {
          const tt = easeInOut(THREE.MathUtils.clamp((tTour - transitionStart) / Math.max(1, step.transitionMs), 0, 1));
          const camPos = prevShot.cam.clone().lerp(nextShot.cam, tt);
          const target = prevShot.target.clone().lerp(nextShot.target, tt);
          setDemoCamera(camPos, target, new THREE.Vector3(0, 1, 0));
          handledTour = true;
          break;
        }
        if (tTour <= dwellEnd) {
          const local = tTour - transitionEnd;
          const orbitAngle = local / 1000 * step.omega * step.spinSign;
          const shot = getBodyShot(body, orbitAngle);
          setDemoCamera(shot.cam, shot.target, new THREE.Vector3(0, 1, 0));
          handledTour = true;
          break;
        }
        cursor = dwellEnd;
      }

      if (handledTour) return;
    }

    opts.setDemoInactive();
    hud?.setDemoCounter?.(null);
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
