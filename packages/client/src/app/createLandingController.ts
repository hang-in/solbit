import * as THREE from "three";

export function createLandingController(opts: {
  frameParams: { mode: "cinematic" | "galactic" };
  mainCanvas: HTMLCanvasElement;
  firstPersonLandingState: any;
  planets: () => Map<string, any>;
  engine: any;
  camera: any;
  sun: any;
  runtimeActions: () => any;
  timeParams: any;
  baseVisualRotation: number;
  applySpeedPreset: (index: number) => void;
  getFocusBodyRenderRadius: (bodyName: string) => number;
  getDefaultSpaceViewPose: () => { pos: any; target: any };
  hud: () => any;
  cameraController: any;
  state: any;
  gui: any;
  resetAllTrails: () => void;
  updateCameraBounds: () => void;
  setLandingDepthCueActive: (active: boolean) => void;
}) {
  const LANDING_MODE_ORBIT_SPEED_BOOST = 0.005;
  const LANDING_MODE_ROTATION_SPEED_BOOST = 0.0015;
  const LANDING_MODE_FOV = 80;
  const LANDING_LOOK_DOWN_LIMIT_RAD = -1.3;
  const LANDING_LOOK_UP_LIMIT_RAD = 1.3;
  const LANDING_VIEW_OVERRIDE = {
    enabled: false,
    pos: new THREE.Vector3(670, 640, 950),
    dir: new THREE.Vector3(-0.5, -0.45, -0.7).normalize(),
  };
  const LANDING_SUPPORTED_BODIES = new Set([
    "Mercury",
    "Venus",
    "Earth",
    "Mars",
    "Moon",
  ]);

  let landingTransitionToken = 0;

  function isLandingSupportedBody(bodyName: string) {
    return LANDING_SUPPORTED_BODIES.has(bodyName);
  }

  function requestFirstPersonPointerLock() {
    if (!opts.firstPersonLandingState.active && !opts.firstPersonLandingState.transitioning) return;
    if (document.pointerLockElement === opts.mainCanvas) return;
    (opts.mainCanvas as any)
      .requestPointerLock?.({ unadjustedMovement: true })
      ?.catch?.(() => {
        opts.mainCanvas.requestPointerLock?.();
      });
  }

  function getStableTangentOnSurface(normalWorld: any, preferred?: any) {
    const n = normalWorld.clone().normalize();
    if (preferred && preferred.lengthSq() > 1e-8) {
      const t = preferred
        .clone()
        .sub(n.clone().multiplyScalar(preferred.dot(n)));
      if (t.lengthSq() > 1e-8) return t.normalize();
    }
    const worldUp = new THREE.Vector3(0, 1, 0);
    const worldRight = new THREE.Vector3(1, 0, 0);
    const helper = Math.abs(n.dot(worldUp)) > 0.92 ? worldRight : worldUp;
    const t = new THREE.Vector3().crossVectors(helper, n);
    if (t.lengthSq() > 1e-8) return t.normalize();
    return new THREE.Vector3().crossVectors(worldRight, n).normalize();
  }

  function exitFirstPersonLanding(optsArg: { animated?: boolean; durationMs?: number } = {}) {
    if (!opts.firstPersonLandingState.active || opts.firstPersonLandingState.transitioning) return;
    const { animated = true, durationMs = 1800 } = optsArg;
    opts.firstPersonLandingState.transitioning = true;
    const transitionToken = ++landingTransitionToken;
    const finishExit = () => {
      if (transitionToken !== landingTransitionToken) return;
      const planets = opts.planets();
      const prevBody = planets.get(opts.firstPersonLandingState.bodyName);
      prevBody?.setLandingSurfaceDetail?.(false);
      prevBody?.setLandingRotationScale?.(1);
      const controls = (opts.engine as any).getControls?.();
      opts.camera.fov = opts.firstPersonLandingState.restoreFov;
      opts.camera.near = opts.firstPersonLandingState.restoreNear;
      opts.camera.far = opts.firstPersonLandingState.restoreFar;
      opts.camera.updateProjectionMatrix();
      opts.camera.up.set(0, 1, 0);
      opts.engine.setFollowTarget(null);
      if (controls) {
        controls.enabled = true;
        controls.update();
      }
      if (opts.firstPersonLandingState.restoreSpeedPresetIndex >= 0) {
        opts.applySpeedPreset(opts.firstPersonLandingState.restoreSpeedPresetIndex);
      } else {
        opts.timeParams.orbitSpeedBoost = opts.firstPersonLandingState.restoreOrbitSpeedBoost;
        opts.timeParams.rotationSpeedBoost = opts.firstPersonLandingState.restoreRotationSpeedBoost;
        opts.sun.setRotationMultiplier(opts.baseVisualRotation * opts.timeParams.rotationSpeedBoost);
      }
      opts.firstPersonLandingState.restoreSpeedPresetIndex = -1;
      opts.firstPersonLandingState.keyW = false;
      opts.firstPersonLandingState.keyA = false;
      opts.firstPersonLandingState.keyS = false;
      opts.firstPersonLandingState.keyD = false;
      opts.firstPersonLandingState.keyShift = false;
      opts.firstPersonLandingState.keyLookLeft = false;
      opts.firstPersonLandingState.keyLookRight = false;
      opts.firstPersonLandingState.keyLookUp = false;
      opts.firstPersonLandingState.keyLookDown = false;
      opts.firstPersonLandingState.hasLastLook = false;
      opts.firstPersonLandingState.lookDrag = false;
      opts.firstPersonLandingState.pointerLocked = false;
      opts.firstPersonLandingState.lookDeltaX = 0;
      opts.firstPersonLandingState.lookDeltaY = 0;
      opts.firstPersonLandingState.lookSmoothX = 0;
      opts.firstPersonLandingState.lookSmoothY = 0;
      opts.firstPersonLandingState.moveVelocityWorld.set(0, 0, 0);
      opts.firstPersonLandingState.hoverPhase = 0;
      opts.firstPersonLandingState.transitioning = false;
      opts.firstPersonLandingState.hasPrevBodyCenter = false;
      opts.firstPersonLandingState.bodyName = "";
      opts.firstPersonLandingState.active = false;
      planets.forEach((p) => p.setSceneDefocus?.(0));
      opts.setLandingDepthCueActive(false);
      opts.hud()?.setUiVisible?.(true);
      opts.cameraController.mode = "global";
      opts.cameraController.focusBodyName = "Sun";
      opts.cameraController.clearPendingFocus?.();
      opts.state.focus = "";
      opts.gui.setFocusBody("Sun");
      opts.resetAllTrails();
      opts.updateCameraBounds();
      if (document.pointerLockElement === opts.mainCanvas) {
        document.exitPointerLock?.();
      }
    };

    if (animated) {
      const controls = (opts.engine as any).getControls?.();
      if (controls) controls.enabled = false;
      const { pos, target } = opts.getDefaultSpaceViewPose();
      opts.engine.animateCameraTo(pos, target, durationMs);
      window.setTimeout(() => finishExit(), durationMs + 24);
      return;
    }
    finishExit();
  }

  function enterFirstPersonLanding(
    hit: any,
    options: { requestPointerLock?: boolean; lookAtSun?: boolean; transitionMs?: number } = {},
  ) {
    const { requestPointerLock = true, lookAtSun = false, transitionMs = 1700 } = options;
    if (opts.frameParams.mode === "galactic") return;
    if (opts.firstPersonLandingState.transitioning) return;
    if (!hit || hit.type !== "planet" || !hit.name) return;
    const bodyName = String(hit.name);
    if (!isLandingSupportedBody(bodyName)) return;
    const planets = opts.planets();
    const body = planets.get(bodyName);
    if (!body || !hit.point) return;
    if (
      opts.firstPersonLandingState.active &&
      opts.firstPersonLandingState.bodyName &&
      opts.firstPersonLandingState.bodyName !== bodyName
    ) {
      const prevBody = planets.get(opts.firstPersonLandingState.bodyName);
      prevBody?.setLandingSurfaceDetail?.(false);
      prevBody?.setLandingRotationScale?.(1);
    }
    opts.engine.setFollowTarget(null);
    opts.firstPersonLandingState.restoreSpeedPresetIndex =
      opts.runtimeActions()?.getSpeedPresetIndex?.() ?? -1;
    opts.firstPersonLandingState.restoreOrbitSpeedBoost = opts.timeParams.orbitSpeedBoost;
    opts.firstPersonLandingState.restoreRotationSpeedBoost = opts.timeParams.rotationSpeedBoost;
    opts.timeParams.orbitSpeedBoost = LANDING_MODE_ORBIT_SPEED_BOOST;
    opts.timeParams.rotationSpeedBoost = LANDING_MODE_ROTATION_SPEED_BOOST;
    opts.sun.setRotationMultiplier(opts.baseVisualRotation * opts.timeParams.rotationSpeedBoost);

    const controls = (opts.engine as any).getControls?.();
    opts.firstPersonLandingState.restoreCameraPos.copy(opts.camera.position);
    opts.firstPersonLandingState.restoreFov = opts.camera.fov ?? 60;
    opts.firstPersonLandingState.restoreNear = opts.camera.near ?? 0.1;
    opts.firstPersonLandingState.restoreFar = opts.camera.far ?? 200000;
    opts.camera.fov = LANDING_MODE_FOV;
    opts.camera.near = 0.005;
    opts.camera.far = Math.max(opts.firstPersonLandingState.restoreFar, 600000);
    opts.camera.updateProjectionMatrix();
    if (controls) {
      opts.firstPersonLandingState.restoreTarget.copy(controls.target);
      opts.firstPersonLandingState.restoreControlsEnabled = controls.enabled;
    }

    const center = new THREE.Vector3();
    body.root.getWorldPosition(center);
    const normal = hit.point.clone().sub(center);
    if (normal.lengthSq() < 1e-10) return;
    normal.normalize();

    const eyeHeight = Math.max(0.05, opts.getFocusBodyRenderRadius(bodyName) * 0.16);
    let camPos = hit.point.clone().addScaledVector(normal, eyeHeight);
    const sunForward = opts.sun.mesh.position.clone().sub(camPos);
    const camForward = new THREE.Vector3();
    opts.camera.getWorldDirection(camForward);
    const tangentForward = lookAtSun
      ? getStableTangentOnSurface(normal, sunForward)
      : getStableTangentOnSurface(normal, camForward);
    let lookDir = lookAtSun
      ? sunForward.normalize()
      : tangentForward
          .clone()
          .multiplyScalar(0.96)
          .add(normal.clone().multiplyScalar(0.28))
          .normalize();
    if (LANDING_VIEW_OVERRIDE.enabled) {
      camPos = LANDING_VIEW_OVERRIDE.pos.clone();
      lookDir = LANDING_VIEW_OVERRIDE.dir.clone();
    }
    const lookTarget = camPos.clone().addScaledVector(lookDir, 300);
    const localSurfacePointAtPick = body.mesh.worldToLocal(hit.point.clone());
    const worldQAtPick = new THREE.Quaternion();
    body.mesh.getWorldQuaternion(worldQAtPick);
    const localHeadingAtPick = tangentForward
      .clone()
      .applyQuaternion(worldQAtPick.clone().invert())
      .normalize();

    const finishEnter = () => {
      if (transitionToken !== landingTransitionToken) return;
      const camPosNow = opts.camera.position.clone();
      const centerNow = new THREE.Vector3();
      body.root.getWorldPosition(centerNow);
      const bodyRadiusNow = Math.max(1e-3, opts.getFocusBodyRenderRadius(bodyName));
      const normalNow = camPosNow.clone().sub(centerNow).normalize();
      const surfaceWorldNow = centerNow.clone().addScaledVector(normalNow, bodyRadiusNow);
      const worldQNow = new THREE.Quaternion();
      body.mesh.getWorldQuaternion(worldQNow);
      const camForwardNow = new THREE.Vector3();
      opts.camera.getWorldDirection(camForwardNow);
      let headingWorldNow = camForwardNow
        .clone()
        .sub(normalNow.clone().multiplyScalar(camForwardNow.dot(normalNow)));
      if (headingWorldNow.lengthSq() < 1e-10) {
        headingWorldNow = localHeadingAtPick.clone().applyQuaternion(worldQNow);
      }
      headingWorldNow = headingWorldNow.clone().normalize();
      headingWorldNow.copy(getStableTangentOnSurface(normalNow, headingWorldNow));
      opts.firstPersonLandingState.localSurfacePoint.copy(
        body.mesh.worldToLocal(surfaceWorldNow.clone()),
      );
      opts.firstPersonLandingState.offsetFromCenter.copy(camPosNow).sub(centerNow);
      opts.firstPersonLandingState.headingTangent.copy(headingWorldNow);
      opts.firstPersonLandingState.localHeadingTangent
        .copy(headingWorldNow)
        .applyQuaternion(worldQNow.clone().invert())
        .normalize();
      opts.firstPersonLandingState.pitchRad = THREE.MathUtils.clamp(
        Math.asin(THREE.MathUtils.clamp(camForwardNow.dot(normalNow), -0.98, 0.98)),
        LANDING_LOOK_DOWN_LIMIT_RAD,
        LANDING_LOOK_UP_LIMIT_RAD,
      );
      opts.firstPersonLandingState.eyeHeight = Math.max(
        0.01,
        camPosNow.distanceTo(centerNow) - bodyRadiusNow,
      );
      opts.firstPersonLandingState.bodyRadius = bodyRadiusNow;
      opts.firstPersonLandingState.surfaceRadius =
        opts.firstPersonLandingState.bodyRadius + opts.firstPersonLandingState.eyeHeight;
      opts.firstPersonLandingState.moveSpeed = Math.max(
        0.02,
        opts.firstPersonLandingState.bodyRadius * 0.015,
      );
      if (controls) {
        controls.enabled = false;
        controls.target.copy(camPosNow.clone().add(camForwardNow.multiplyScalar(400)));
      }
      body.setLandingSurfaceDetail?.(true);
      body.setLandingRotationScale?.(1);
      opts.firstPersonLandingState.hasLastLook = false;
      opts.firstPersonLandingState.lookDrag = false;
      opts.firstPersonLandingState.lookSmoothX = 0;
      opts.firstPersonLandingState.lookSmoothY = 0;
      opts.firstPersonLandingState.moveVelocityWorld.set(0, 0, 0);
      opts.firstPersonLandingState.hoverPhase = Math.random() * Math.PI * 2;
      opts.firstPersonLandingState.transitioning = false;
      opts.firstPersonLandingState.hasPrevBodyCenter = false;
      opts.firstPersonLandingState.bodyName = bodyName;
      opts.firstPersonLandingState.active = true;
      opts.hud()?.setUiVisible?.(false);
      if (requestPointerLock) {
        requestFirstPersonPointerLock();
      }
    };

    opts.firstPersonLandingState.transitioning = true;
    const transitionToken = ++landingTransitionToken;
    if (requestPointerLock) requestFirstPersonPointerLock();
    if (controls) controls.enabled = false;
    if (transitionMs > 0) {
      opts.engine.animateCameraTo(camPos, lookTarget, transitionMs);
      window.setTimeout(() => finishEnter(), transitionMs + 24);
      return;
    }
    finishEnter();
  }

  function enterFirstPersonLandingOnBodyFromView(
    bodyName: string,
    options: { requestPointerLock?: boolean; lookAtSun?: boolean; transitionMs?: number } = {},
  ) {
    const landingOpts = { lookAtSun: true, ...options };
    if (opts.frameParams.mode === "galactic") return;
    if (!isLandingSupportedBody(bodyName)) return;
    const planets = opts.planets();
    const body = planets.get(bodyName);
    if (!body) return;
    const center = new THREE.Vector3();
    body.root.getWorldPosition(center);
    const sunDir = opts.sun.mesh.position.clone().sub(center).normalize();
    const worldQ = new THREE.Quaternion();
    body.mesh.getWorldQuaternion(worldQ);
    const axis = new THREE.Vector3(0, 1, 0).applyQuaternion(worldQ).normalize();

    let sunEq = sunDir.clone().sub(axis.clone().multiplyScalar(sunDir.dot(axis)));
    if (sunEq.lengthSq() < 1e-10) {
      const helper =
        Math.abs(axis.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
      sunEq = helper.clone().sub(axis.clone().multiplyScalar(helper.dot(axis)));
    }
    sunEq.normalize();

    let termEq = axis.clone().cross(sunEq).normalize();
    const toCameraEq = opts.camera.position
      .clone()
      .sub(center)
      .normalize()
      .sub(axis.clone().multiplyScalar(opts.camera.position.clone().sub(center).normalize().dot(axis)));
    if (toCameraEq.lengthSq() > 1e-10 && toCameraEq.normalize().dot(termEq) < 0) {
      termEq.multiplyScalar(-1);
    }

    const targetSunDot = -0.12;
    const lateralWeight = Math.sqrt(Math.max(0, 1 - targetSunDot * targetSunDot));
    const normalFromCenter = termEq
      .multiplyScalar(lateralWeight)
      .add(sunEq.clone().multiplyScalar(targetSunDot))
      .normalize();
    const surfacePoint = center
      .clone()
      .addScaledVector(normalFromCenter, opts.getFocusBodyRenderRadius(bodyName));
    enterFirstPersonLanding(
      {
        type: "planet",
        name: bodyName,
        point: surfacePoint,
      },
      landingOpts,
    );
  }

  return {
    isLandingSupportedBody,
    requestFirstPersonPointerLock,
    exitFirstPersonLanding,
    enterFirstPersonLanding,
    enterFirstPersonLandingOnBodyFromView,
    getStableTangentOnSurface,
    landingLookDownLimitRad: LANDING_LOOK_DOWN_LIMIT_RAD,
    landingLookUpLimitRad: LANDING_LOOK_UP_LIMIT_RAD,
  };
}
