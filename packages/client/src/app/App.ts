import * as THREE from "three";
import { Engine } from "../core/Engine.js";
import {
  CINEMATIC_DEFAULTS,
  formatScaleInfo,
  worldScaleToUnitsPerMeter,
} from "../config/cinematic.js";
import { CameraController } from "../camera/CameraController.js";
import { createSun } from "./SceneSetup.js";
import {
  getAdaptiveTrailLength,
  getGalacticTrailLengthFactor,
  getOrbitDistanceMultiplier,
  getOrbitRatioNormalized,
  getPlanetOrbitBoost,
  getSyntheticRadiusMeters,
} from "./visualMath.js";
import {
  debugFocusLog,
  initializeFocusDebugFlag,
} from "./focusDebug.js";
import { detectRendererBackend, isMobileViewport } from "./runtimeView.js";
import {
  BASE_VISUAL_ROTATION,
  BASE_VISUAL_SPEED,
  SPEED_PRESETS,
} from "./speedPresets.js";
import { createTrailController } from "./trailController.js";
import {
  getFitSolarSystemPose,
  getLandingRadius,
} from "./frameModeController.js";
import {
  enterGlobalMode as enterGlobalModeAction,
  focusCameraOnBody as focusCameraOnBodyAction,
  getFocusBodyRenderRadius as getFocusBodyRenderRadiusAction,
  setFocusBody as setFocusBodyAction,
} from "./focusController.js";
import {
  createGuiAndVisuals,
  createHud,
  createInput,
  setupCornerGizmoIfDesktop,
} from "./wiring.js";
import { createRuntimeActions } from "./runtimeActions.js";
import {
  loadPlanetsAndInitScene,
  startSyncAndSimulation,
} from "./bootstrap.js";
import { installSpaceBackground } from "./spaceBackgroundController.js";

initializeFocusDebugFlag();

const app = document.getElementById("app")!;
console.log('[App] Element found, requesting Engine...');
const engine = await Engine.get(app);
console.log('[App] Engine initialized');
engine.setSceneScale(worldScaleToUnitsPerMeter(CINEMATIC_DEFAULTS.worldScale));
engine.setTimeScale(CINEMATIC_DEFAULTS.timeScale);
(globalThis as any).__SOLBIT_RENDER_BACKEND__ = detectRendererBackend(
  engine.getRenderer(),
);

const spaceBackground = installSpaceBackground(engine);

const camera: any = engine.getCamera();
camera.near = 0.1;
camera.far = 200000;
camera.updateProjectionMatrix();

const sun = createSun(
  worldScaleToUnitsPerMeter(CINEMATIC_DEFAULTS.worldScale),
  CINEMATIC_DEFAULTS,
);
engine.add(sun.mesh);
sun.setShaderParams({
  noiseScale: 0.5,
  noiseSpeed: 0.02,
  intensity: 4,
  pulseSpeed: 0.5,
  warpStrength: 0.15,
  coronaScale: 1.03,
  coronaIntensity: 0.5,
  coronaOpacity: 0.1,
  coronaFresnelPower: 1,
  coronaStreakDensity: 2.0,
  coronaStreakStrength: 1.2,
  coronaSpeed: 0,
  rimPower: 4,
  rimIntensity: 0.5,
  coronaWarpStrength: 0.08,
  coronaNoiseScale1: 1.0,
  coronaNoiseScale2: 2.1,
  displaceAmp: 0.005,
  displaceScale: 8.0,
  displaceSpeed: 0,
  debugMode: 0,
});
engine.setBloomParams({
  enabled: true,
  selectiveSunBloom: true,
  threshold: 0.0,
  strength: 1.18,
  radius: 0.0,
  selectiveSunThreshold: 0.53,
});

const __bgPrevSunPos = new THREE.Vector3();
const __bgSunDelta = new THREE.Vector3();
const __bgCamRight = new THREE.Vector3();
const __bgCamUp = new THREE.Vector3();
let __bgSeeded = false;
engine.onTick(() => {
  const sunPos = sun.mesh.position;
  if (!__bgSeeded) {
    __bgPrevSunPos.copy(sunPos);
    __bgSeeded = true;
    return;
  }
  __bgSunDelta.copy(sunPos).sub(__bgPrevSunPos);
  __bgPrevSunPos.copy(sunPos);
  const len = __bgSunDelta.length();
  if (len < 1e-6) return;

  __bgCamRight.setFromMatrixColumn(camera.matrixWorld, 0).normalize();
  __bgCamUp.setFromMatrixColumn(camera.matrixWorld, 1).normalize();
  const x = __bgSunDelta.dot(__bgCamRight);
  const y = __bgSunDelta.dot(__bgCamUp);
  const m = Math.hypot(x, y);
  if (m < 1e-6) return;
  // Move background opposite to perceived camera travel to reinforce forward motion.
  spaceBackground.setTravelDirection({ x: -x / m, y: -y / m });
});

const state: any = {
  syncedTime: Date.now(),
  syncedTimeStr: "",
  latencyMs: 0,
  fps: 0,
  trailsPausedUntilMs: 0,
  loaded: 0,
  focus: "" as string,
  sceneScale: worldScaleToUnitsPerMeter(CINEMATIC_DEFAULTS.worldScale),
  timeScaleX: engine.getTimeScale(),
  timeScaleUI: CINEMATIC_DEFAULTS.timeScale,
  sceneScaleInfo: formatScaleInfo(
    worldScaleToUnitsPerMeter(CINEMATIC_DEFAULTS.worldScale),
  ),
};

const motionParams = {
  timeScale: CINEMATIC_DEFAULTS.timeScale,
  worldScale: CINEMATIC_DEFAULTS.worldScale,
};
const cineParams = {
  distanceScaleFactor: CINEMATIC_DEFAULTS.distanceScaleFactor,
  baseSizeMultiplier: CINEMATIC_DEFAULTS.baseSizeMultiplier,
  sizeCompressionPower: CINEMATIC_DEFAULTS.sizeCompressionPower,
  sunSizeScale: CINEMATIC_DEFAULTS.sunSizeScale,
  trail: CINEMATIC_DEFAULTS.trail,
  trailLength: CINEMATIC_DEFAULTS.trailLength,
};
const timeParams: {
  orbitSpeedBoost: number;
  rotationSpeedBoost: number;
  orbitVisibilityBoost: number;
  orbitSpeedContrast: number;
} = {
  orbitSpeedBoost: CINEMATIC_DEFAULTS.orbitSpeedBoost,
  rotationSpeedBoost: CINEMATIC_DEFAULTS.rotationSpeedBoost,
  orbitVisibilityBoost: 8,
  orbitSpeedContrast: 0.42,
};
const galacticParams = {
  enabled: Boolean(CINEMATIC_DEFAULTS.galacticEnabled),
  speedScale: CINEMATIC_DEFAULTS.galacticSpeedScale,
  radiusScale: CINEMATIC_DEFAULTS.galacticRadiusScale,
  tiltDeg: CINEMATIC_DEFAULTS.galacticTiltDeg,
};
const trailParamsClassic = {
  trailCurvature: 0.45,
  trailSunWeight: CINEMATIC_DEFAULTS.trailSunWeight,
  trailOrbitBoost: CINEMATIC_DEFAULTS.trailOrbitBoost,
  perspectiveContrast: CINEMATIC_DEFAULTS.perspectiveContrast,
  perspectiveBaseScale: CINEMATIC_DEFAULTS.perspectiveBaseScale,
};
const trailParamsGalactic = {
  trailCurvature: 0.78,
  trailSunWeight: 0.22,
  trailOrbitBoost: 2.6,
  perspectiveContrast: CINEMATIC_DEFAULTS.perspectiveContrast,
  perspectiveBaseScale: CINEMATIC_DEFAULTS.perspectiveBaseScale,
};
function getActiveTrailParams() {
  return frameParams.mode === "galactic" ? trailParamsGalactic : trailParamsClassic;
}
const cameraParams = { lockSunCenter: false };
const frameParams = {
  mode: "cinematic" as "cinematic" | "galactic",
  modeLabel: "cinematic",
};
const GALACTIC_TRAIL_SCALE_OVERRIDE: Record<string, number> = {
  Saturn: 12,
  Uranus: 12,
  Neptune: 12,
  Pluto: 25,
};
let planets = new Map<string, any>();
let hud: any = null;

const initialSpeedPresetIndex = Math.max(
  0,
  SPEED_PRESETS.findIndex(
    (p) => Math.abs(p.value - CINEMATIC_DEFAULTS.orbitSpeedBoost) < 1e-6,
  ),
);
const initialClampedSpeedPresetIndex =
  initialSpeedPresetIndex < 0 ? 0 : initialSpeedPresetIndex;

const trailController = createTrailController({
  engine,
  sun,
  state,
  getPlanets: () => planets,
  cineParams,
  frameParams,
  timeParams,
  galacticTrailScaleOverride: GALACTIC_TRAIL_SCALE_OVERRIDE,
});
const {
  resetAllTrails,
  triggerTrailReset,
  rebuildAllTrails,
} = trailController;

let runtimeActions: ReturnType<typeof createRuntimeActions> | null = null;
function setFrameMode(mode: "cinematic" | "galactic") {
  runtimeActions?.setFrameMode(mode);
}
function toggleFrameMode() {
  runtimeActions?.toggleFrameMode();
}
function applySpeedPreset(index: number) {
  runtimeActions?.applySpeedPreset(index);
}
function toggleSpeedPreset() {
  runtimeActions?.toggleSpeedPreset();
}

const { gui, updateCameraBounds, applySunVisualScale, applyAdaptiveTrailLengths } =
  createGuiAndVisuals({
    engine,
    sun,
    getPlanets: () => planets,
    state,
    motionParams,
    cineParams,
    timeParams,
    trailParamsClassic,
    galacticParams,
    cameraParams,
    frameParams,
    baseVisualRotation: BASE_VISUAL_ROTATION,
    resetAllTrails,
    toggleFrameMode,
    setFrameMode,
  });

runtimeActions = createRuntimeActions({
  engine,
  sun,
  hud: () => hud,
  frameParams,
  galacticParams,
  state,
  cineParams,
  timeParams,
  rebuildAllTrails,
  triggerTrailReset,
  applyAdaptiveTrailLengths,
  initialSpeedPresetIndex: initialClampedSpeedPresetIndex,
  onFrameModeChange: (mode) => {
    spaceBackground.setFrameMode(mode);
  },
});

const planetsResult = await loadPlanetsAndInitScene({
  engine,
  sun,
  cineParams,
  frameParams,
  timeParams,
  bloomIsolation: true,
  galacticTrailScaleOverride: GALACTIC_TRAIL_SCALE_OVERRIDE,
  getAdaptiveTrailLength,
  getGalacticTrailLengthFactor,
});
planets = planetsResult.planets;
state.loaded = planets.size;

const cameraController = new CameraController();
const firstPersonLandingState = {
  active: false,
  bodyName: "" as string,
  restoreCameraPos: new THREE.Vector3(),
  restoreTarget: new THREE.Vector3(),
  restoreControlsEnabled: true,
  restoreFov: 60,
  restoreNear: 0.1,
  restoreFar: 200000,
  restoreSpeedPresetIndex: -1,
  restoreOrbitSpeedBoost: 0,
  restoreRotationSpeedBoost: 0,
  offsetFromCenter: new THREE.Vector3(),
  headingTangent: new THREE.Vector3(0, 0, 1),
  localSurfacePoint: new THREE.Vector3(),
  localHeadingTangent: new THREE.Vector3(0, 0, 1),
  pitchRad: 0.08,
  surfaceRadius: 1,
  bodyRadius: 1,
  eyeHeight: 1,
  moveSpeed: 1,
  keyW: false,
  keyA: false,
  keyS: false,
  keyD: false,
  keyShift: false,
  keyLookLeft: false,
  keyLookRight: false,
  keyLookUp: false,
  keyLookDown: false,
  lastLookX: 0,
  lastLookY: 0,
  hasLastLook: false,
  pointerLocked: false,
  lookDrag: false,
  lookDeltaX: 0,
  lookDeltaY: 0,
  lookSmoothX: 0,
  lookSmoothY: 0,
};
const mainCanvas = engine.getRenderer().domElement as HTMLCanvasElement;
const LANDING_MODE_ORBIT_SPEED_BOOST = 0.005;
const LANDING_MODE_ROTATION_SPEED_BOOST = 0.0015;
const DEFAULT_SPACE_VIEW_FILL = 0.55;

function requestFirstPersonPointerLock() {
  if (!firstPersonLandingState.active) return;
  if (document.pointerLockElement === mainCanvas) return;
  (mainCanvas as any)
    .requestPointerLock?.({ unadjustedMovement: true })
    ?.catch?.(() => {
      mainCanvas.requestPointerLock?.();
    });
}

function fitSolarSystem() {
  const { pos, target } = getFitSolarSystemPose({
    sun,
    landingRadius: getLandingRadius({ sun, cineParams }),
  });
  engine.setFollowTarget(null);
  (engine as any).animateCameraTo(pos, target, 850);
}

function goToDefaultSpaceView() {
  enterGlobalMode(0);
  const landingRadius = getLandingRadius({ sun, cineParams });
  engine.focusOnSphere(sun.mesh.position, landingRadius, DEFAULT_SPACE_VIEW_FILL);
}

function enterGlobalMode(durationMs = 650) {
  enterGlobalModeAction({
    durationMs,
    cameraController,
    engine,
    sun,
    gui,
    state,
    updateCameraBounds,
    resetAllTrails,
  });
}

function getFocusBodyRenderRadius(bodyName: string) {
  return getFocusBodyRenderRadiusAction(bodyName, sun, planets);
}

function setFocusBody(nextBodyName: string) {
  const resolved = setFocusBodyAction({
    nextBodyName,
    planets,
    state,
    gui,
    cameraController,
  });
  return resolved;
}
(globalThis as any).setFocusBody = setFocusBody;

function focusCameraOnBody(bodyName: string, durationMs = 700) {
  focusCameraOnBodyAction({
    bodyName,
    durationMs,
    engine,
    sun,
    planets,
    getLandingRadius: () => getLandingRadius({ sun, cineParams }),
  });
}

function exitFirstPersonLanding() {
  if (!firstPersonLandingState.active) return;
  const prevBody = planets.get(firstPersonLandingState.bodyName);
  prevBody?.setLandingSurfaceDetail?.(false);
  const controls = (engine as any).getControls?.();
  camera.fov = firstPersonLandingState.restoreFov;
  camera.near = firstPersonLandingState.restoreNear;
  camera.far = firstPersonLandingState.restoreFar;
  camera.updateProjectionMatrix();
  camera.up.set(0, 1, 0);
  engine.setFollowTarget(null);
  if (controls) {
    controls.enabled = true;
    controls.update();
  }
  if (firstPersonLandingState.restoreSpeedPresetIndex >= 0) {
    applySpeedPreset(firstPersonLandingState.restoreSpeedPresetIndex);
  } else {
    timeParams.orbitSpeedBoost = firstPersonLandingState.restoreOrbitSpeedBoost;
    timeParams.rotationSpeedBoost = firstPersonLandingState.restoreRotationSpeedBoost;
    sun.setRotationMultiplier(BASE_VISUAL_ROTATION * timeParams.rotationSpeedBoost);
  }
  firstPersonLandingState.restoreSpeedPresetIndex = -1;
  firstPersonLandingState.keyW = false;
  firstPersonLandingState.keyA = false;
  firstPersonLandingState.keyS = false;
  firstPersonLandingState.keyD = false;
  firstPersonLandingState.keyShift = false;
  firstPersonLandingState.keyLookLeft = false;
  firstPersonLandingState.keyLookRight = false;
  firstPersonLandingState.keyLookUp = false;
  firstPersonLandingState.keyLookDown = false;
  firstPersonLandingState.hasLastLook = false;
  firstPersonLandingState.lookDrag = false;
  firstPersonLandingState.pointerLocked = false;
  firstPersonLandingState.lookDeltaX = 0;
  firstPersonLandingState.lookDeltaY = 0;
  firstPersonLandingState.lookSmoothX = 0;
  firstPersonLandingState.lookSmoothY = 0;
  firstPersonLandingState.bodyName = "";
  firstPersonLandingState.active = false;
  if (document.pointerLockElement === mainCanvas) {
    document.exitPointerLock?.();
  }
  goToDefaultSpaceView();
}

function enterFirstPersonLanding(hit: any) {
  if (frameParams.mode === "galactic") return;
  if (!hit || hit.type !== "planet" || !hit.name) return;
  const bodyName = String(hit.name);
  const body = planets.get(bodyName);
  if (!body || !hit.point) return;
  if (firstPersonLandingState.active && firstPersonLandingState.bodyName && firstPersonLandingState.bodyName !== bodyName) {
    const prevBody = planets.get(firstPersonLandingState.bodyName);
    prevBody?.setLandingSurfaceDetail?.(false);
  }
  engine.setFollowTarget(null);
  firstPersonLandingState.restoreSpeedPresetIndex =
    runtimeActions?.getSpeedPresetIndex?.() ?? -1;
  firstPersonLandingState.restoreOrbitSpeedBoost = timeParams.orbitSpeedBoost;
  firstPersonLandingState.restoreRotationSpeedBoost = timeParams.rotationSpeedBoost;
  timeParams.orbitSpeedBoost = LANDING_MODE_ORBIT_SPEED_BOOST;
  timeParams.rotationSpeedBoost = LANDING_MODE_ROTATION_SPEED_BOOST;
  sun.setRotationMultiplier(BASE_VISUAL_ROTATION * timeParams.rotationSpeedBoost);

  const controls = (engine as any).getControls?.();
  firstPersonLandingState.restoreCameraPos.copy(camera.position);
  firstPersonLandingState.restoreFov = camera.fov ?? 60;
  firstPersonLandingState.restoreNear = camera.near ?? 0.1;
  firstPersonLandingState.restoreFar = camera.far ?? 200000;
  camera.fov = 72;
  // First-person near clip must be very small, otherwise ground gets clipped and appears "pierced".
  camera.near = 0.005;
  camera.far = Math.max(firstPersonLandingState.restoreFar, 600000);
  camera.updateProjectionMatrix();
  if (controls) {
    firstPersonLandingState.restoreTarget.copy(controls.target);
    firstPersonLandingState.restoreControlsEnabled = controls.enabled;
  }

  const center = new THREE.Vector3();
  body.root.getWorldPosition(center);
  const normal = hit.point.clone().sub(center);
  if (normal.lengthSq() < 1e-10) return;
  normal.normalize();

  const eyeHeight = Math.max(0.02, getFocusBodyRenderRadius(bodyName) * 0.0025);
  const camPos = hit.point.clone().addScaledVector(normal, eyeHeight);
  const camForward = new THREE.Vector3();
  camera.getWorldDirection(camForward);
  const tangentForward = getStableTangentOnSurface(normal, camForward);
  const lookDir = tangentForward
    .clone()
    .multiplyScalar(0.96)
    .add(normal.clone().multiplyScalar(0.28))
    .normalize();
  const lookTarget = camPos.clone().addScaledVector(lookDir, 300);

  camera.position.copy(camPos);
  camera.lookAt(lookTarget);
  firstPersonLandingState.localSurfacePoint.copy(
    body.mesh.worldToLocal(hit.point.clone()),
  );
  firstPersonLandingState.offsetFromCenter.copy(camPos).sub(center);
  firstPersonLandingState.headingTangent.copy(tangentForward);
  const marsWorldQ = new THREE.Quaternion();
  body.mesh.getWorldQuaternion(marsWorldQ);
  const marsWorldQInv = marsWorldQ.clone().invert();
  firstPersonLandingState.localHeadingTangent
    .copy(tangentForward)
    .applyQuaternion(marsWorldQInv)
    .normalize();
  firstPersonLandingState.pitchRad = 0.12;
  firstPersonLandingState.eyeHeight = eyeHeight;
  firstPersonLandingState.bodyRadius = Math.max(
    1e-3,
    getFocusBodyRenderRadius(bodyName),
  );
  firstPersonLandingState.surfaceRadius = firstPersonLandingState.bodyRadius + eyeHeight;
  firstPersonLandingState.moveSpeed = Math.max(
    0.02,
    firstPersonLandingState.bodyRadius * 0.015,
  );
  if (controls) {
    controls.enabled = false;
    controls.target.copy(hit.point);
  }
  body.setLandingSurfaceDetail?.(true);
  firstPersonLandingState.hasLastLook = false;
  firstPersonLandingState.lookDrag = false;
  firstPersonLandingState.lookSmoothX = 0;
  firstPersonLandingState.lookSmoothY = 0;
  firstPersonLandingState.bodyName = bodyName;
  firstPersonLandingState.active = true;
  requestFirstPersonPointerLock();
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

function enterFirstPersonLandingOnBodyFromView(bodyName: string) {
  if (frameParams.mode === "galactic") return;
  const body = planets.get(bodyName);
  if (!body) return;
  const center = new THREE.Vector3();
  body.root.getWorldPosition(center);
  const normalFromCenter = camera.position.clone().sub(center);
  if (normalFromCenter.lengthSq() < 1e-10) return;
  normalFromCenter.normalize();
  const surfacePoint = center
    .clone()
    .addScaledVector(normalFromCenter, getFocusBodyRenderRadius(bodyName));
  enterFirstPersonLanding({
    type: "planet",
    name: bodyName,
    point: surfacePoint,
  });
}

window.addEventListener("keydown", (ev) => {
  if (firstPersonLandingState.active && (
    ev.code === "KeyW" ||
    ev.code === "KeyA" ||
    ev.code === "KeyS" ||
    ev.code === "KeyD" ||
    ev.code === "ShiftLeft" ||
    ev.code === "ShiftRight" ||
    ev.code === "ArrowLeft" ||
    ev.code === "ArrowRight" ||
    ev.code === "ArrowUp" ||
    ev.code === "ArrowDown"
  )) {
    ev.preventDefault();
  }
  if (ev.code === "KeyW") firstPersonLandingState.keyW = true;
  if (ev.code === "KeyA") firstPersonLandingState.keyA = true;
  if (ev.code === "KeyS") firstPersonLandingState.keyS = true;
  if (ev.code === "KeyD") firstPersonLandingState.keyD = true;
  if (ev.code === "ShiftLeft" || ev.code === "ShiftRight") firstPersonLandingState.keyShift = true;
  if (ev.code === "ArrowLeft") firstPersonLandingState.keyLookLeft = true;
  if (ev.code === "ArrowRight") firstPersonLandingState.keyLookRight = true;
  if (ev.code === "ArrowUp") firstPersonLandingState.keyLookUp = true;
  if (ev.code === "ArrowDown") firstPersonLandingState.keyLookDown = true;
  if (ev.key === "Escape" && firstPersonLandingState.active) {
    ev.preventDefault();
    exitFirstPersonLanding();
    return;
  }
  if (ev.key === "1") return enterFirstPersonLandingOnBodyFromView("Mercury");
  if (ev.key === "2") return enterFirstPersonLandingOnBodyFromView("Venus");
  if (ev.key === "3") return enterFirstPersonLandingOnBodyFromView("Earth");
  if (ev.key === "4") return enterFirstPersonLandingOnBodyFromView("Mars");
  if (ev.key === "5") return enterFirstPersonLandingOnBodyFromView("Jupiter");
  if (ev.key === "6") return enterFirstPersonLandingOnBodyFromView("Saturn");
  if (ev.key === "7") return enterFirstPersonLandingOnBodyFromView("Uranus");
  if (ev.key === "8") return enterFirstPersonLandingOnBodyFromView("Neptune");
});
window.addEventListener("keyup", (ev) => {
  if (ev.code === "KeyW") firstPersonLandingState.keyW = false;
  if (ev.code === "KeyA") firstPersonLandingState.keyA = false;
  if (ev.code === "KeyS") firstPersonLandingState.keyS = false;
  if (ev.code === "KeyD") firstPersonLandingState.keyD = false;
  if (ev.code === "ShiftLeft" || ev.code === "ShiftRight") firstPersonLandingState.keyShift = false;
  if (ev.code === "ArrowLeft") firstPersonLandingState.keyLookLeft = false;
  if (ev.code === "ArrowRight") firstPersonLandingState.keyLookRight = false;
  if (ev.code === "ArrowUp") firstPersonLandingState.keyLookUp = false;
  if (ev.code === "ArrowDown") firstPersonLandingState.keyLookDown = false;
});

function handleFirstPersonLookMove(ev: MouseEvent | PointerEvent) {
  if (!firstPersonLandingState.active) return;
  let dx = Number((ev as any).movementX ?? (ev as any).mozMovementX ?? (ev as any).webkitMovementX ?? 0);
  let dy = Number((ev as any).movementY ?? (ev as any).mozMovementY ?? (ev as any).webkitMovementY ?? 0);
  if (Math.abs(dx) < 1e-6 && Math.abs(dy) < 1e-6) {
    if (!firstPersonLandingState.hasLastLook) {
      firstPersonLandingState.lastLookX = ev.clientX;
      firstPersonLandingState.lastLookY = ev.clientY;
      firstPersonLandingState.hasLastLook = true;
      return;
    }
    dx = ev.clientX - firstPersonLandingState.lastLookX;
    dy = ev.clientY - firstPersonLandingState.lastLookY;
  }
  firstPersonLandingState.lastLookX = ev.clientX;
  firstPersonLandingState.lastLookY = ev.clientY;
  firstPersonLandingState.hasLastLook = true;
  if (Math.abs(dx) < 1e-6 && Math.abs(dy) < 1e-6) return;
  firstPersonLandingState.lookDeltaX += dx;
  firstPersonLandingState.lookDeltaY += dy;
}
window.addEventListener("mousemove", handleFirstPersonLookMove);
window.addEventListener("pointermove", handleFirstPersonLookMove as any);
document.addEventListener("pointerlockchange", () => {
  const wasLocked = firstPersonLandingState.pointerLocked;
  firstPersonLandingState.pointerLocked = document.pointerLockElement === mainCanvas;
  firstPersonLandingState.hasLastLook = false;
  if (firstPersonLandingState.active && wasLocked && !firstPersonLandingState.pointerLocked) {
    exitFirstPersonLanding();
  }
});
document.addEventListener("pointerlockerror", () => {
  firstPersonLandingState.pointerLocked = false;
});
mainCanvas.addEventListener("mousedown", (ev) => {
  if (!firstPersonLandingState.active) return;
  if (ev.button !== 0) return;
  firstPersonLandingState.lookDrag = true;
  firstPersonLandingState.hasLastLook = false;
  requestFirstPersonPointerLock();
});
window.addEventListener("mouseup", () => {
  firstPersonLandingState.lookDrag = false;
  firstPersonLandingState.hasLastLook = false;
});
mainCanvas.addEventListener("contextmenu", (ev) => {
  if (!firstPersonLandingState.active) return;
  ev.preventDefault();
});

setupCornerGizmoIfDesktop({
  enabled: !isMobileViewport(),
  root: app,
  engine,
  sun,
});
hud = createHud({
  root: app,
  onToggleSpeed: () => toggleSpeedPreset(),
  onToggleMode: () => toggleFrameMode(),
  onFit: () => fitSolarSystem(),
  rendererLabel: detectRendererBackend(engine.getRenderer()),
  frameMode: frameParams.mode,
  speedPreset: SPEED_PRESETS[initialClampedSpeedPresetIndex],
});
engine.onTick(() => {
  hud?.setFps?.(Math.max(0, Math.floor(Number(state.fps) || 0)));
});

createInput({
  engine,
  sun,
  planets: () => planets,
  onPick: (hit) => {
    if (firstPersonLandingState.active) return;
    if (frameParams.mode === "galactic") return;
    if (!hit) return;
    debugFocusLog({
      tag: "pick",
      hitType: hit.type,
      hitBody: (hit as any)?.name ?? null,
      mode: cameraController.mode,
      focusBodyName: cameraController.focusBodyName,
    });
    if (hit.type === "planet") {
      setFocusBody(hit.name);
      focusCameraOnBody(hit.name);
    }
    if (hit.type === "sun") {
      setFocusBody("Sun");
      focusCameraOnBody("Sun");
    }
  },
  onDoublePick: (hit) => {
    enterFirstPersonLanding(hit);
  },
});

applySunVisualScale();
sun.setRotationMultiplier(BASE_VISUAL_ROTATION * timeParams.rotationSpeedBoost);
spaceBackground.setRenderMode('dome');
spaceBackground.setFrameMode(frameParams.mode);
goToDefaultSpaceView();
applySpeedPreset(initialClampedSpeedPresetIndex);

startSyncAndSimulation({
  engine,
  sun,
  planets,
  state,
  timeParams,
  cineParams,
  getTrailParams: getActiveTrailParams,
  cameraParams,
  frameParams,
  getOrbitRatioNormalized: (name) =>
    getOrbitRatioNormalized(name, timeParams.orbitSpeedContrast),
  getPlanetOrbitBoost: (name, boost) =>
    getPlanetOrbitBoost(name, boost, BASE_VISUAL_SPEED, timeParams.orbitSpeedContrast),
  getOrbitDistanceMultiplier,
  baseVisualRotation: BASE_VISUAL_ROTATION,
  cameraController,
  getFocusBodyRenderRadius,
  onUnfocus: () => enterGlobalMode(700),
});

engine.onTick((dt) => {
  if (!firstPersonLandingState.active) return;
  const body = planets.get(firstPersonLandingState.bodyName);
  if (!body) return;
  const dtSec = Math.max(0, dt) / 1000;
  const mouseSensitivity = 0.0017;
  const rawMouseDx = firstPersonLandingState.lookDeltaX;
  const rawMouseDy = firstPersonLandingState.lookDeltaY;
  firstPersonLandingState.lookDeltaX = 0;
  firstPersonLandingState.lookDeltaY = 0;
  // Low-pass filter to reduce jitter while keeping response snappy.
  firstPersonLandingState.lookSmoothX =
    firstPersonLandingState.lookSmoothX * 0.58 + rawMouseDx * 0.42;
  firstPersonLandingState.lookSmoothY =
    firstPersonLandingState.lookSmoothY * 0.58 + rawMouseDy * 0.42;
  const mouseDx = firstPersonLandingState.lookSmoothX;
  const mouseDy = firstPersonLandingState.lookSmoothY;

  const marsWorldQ = new THREE.Quaternion();
  body.mesh.getWorldQuaternion(marsWorldQ);
  const marsWorldQInv = marsWorldQ.clone().invert();
  const center = new THREE.Vector3();
  body.root.getWorldPosition(center);

  const surfaceWorldForLook = body.mesh.localToWorld(
    firstPersonLandingState.localSurfacePoint.clone(),
  );
  const normalForLook = surfaceWorldForLook.clone().sub(center).normalize();
  const headingForLook = firstPersonLandingState.localHeadingTangent
    .clone()
    .applyQuaternion(marsWorldQ)
    .normalize();
  headingForLook.copy(getStableTangentOnSurface(normalForLook, headingForLook));
  if (Math.abs(mouseDx) > 1e-6 || Math.abs(mouseDy) > 1e-6) {
    headingForLook.applyAxisAngle(normalForLook, -mouseDx * mouseSensitivity);
    headingForLook.copy(getStableTangentOnSurface(normalForLook, headingForLook));
    firstPersonLandingState.localHeadingTangent
      .copy(headingForLook)
      .applyQuaternion(marsWorldQInv)
      .normalize();
    firstPersonLandingState.pitchRad = THREE.MathUtils.clamp(
      firstPersonLandingState.pitchRad - mouseDy * mouseSensitivity,
      -0.65,
      1.2,
    );
  }

  if (dtSec > 0) {
    const keyLookSpeed = 1.5;
    const keyYaw =
      (firstPersonLandingState.keyLookRight ? 1 : 0) -
      (firstPersonLandingState.keyLookLeft ? 1 : 0);
    const keyPitch =
      (firstPersonLandingState.keyLookUp ? 1 : 0) -
      (firstPersonLandingState.keyLookDown ? 1 : 0);
    if (keyYaw !== 0 || keyPitch !== 0) {
      const normalForLook = firstPersonLandingState.localSurfacePoint
        .clone()
        .normalize()
        .applyQuaternion(marsWorldQ)
        .normalize();
      const headingForLook = firstPersonLandingState.localHeadingTangent
        .clone()
        .applyQuaternion(marsWorldQ)
        .normalize();
      headingForLook.applyAxisAngle(normalForLook, -keyYaw * keyLookSpeed * dtSec);
      headingForLook.copy(getStableTangentOnSurface(normalForLook, headingForLook));
      firstPersonLandingState.localHeadingTangent
        .copy(headingForLook)
        .applyQuaternion(marsWorldQInv)
        .normalize();
      firstPersonLandingState.pitchRad = THREE.MathUtils.clamp(
        firstPersonLandingState.pitchRad + keyPitch * keyLookSpeed * dtSec,
        -0.65,
        1.2,
      );
    }
  }

  const surfaceWorld = body.mesh.localToWorld(
    firstPersonLandingState.localSurfacePoint.clone(),
  );
  const normal = surfaceWorld.clone().sub(center).normalize();
  const headingWorld = firstPersonLandingState.localHeadingTangent
    .clone()
    .applyQuaternion(marsWorldQ)
    .normalize();
  headingWorld.copy(getStableTangentOnSurface(normal, headingWorld));
  const right = normal.clone().cross(headingWorld).normalize();
  const moveRaw = new THREE.Vector3();
  if (firstPersonLandingState.keyW) moveRaw.add(headingWorld);
  if (firstPersonLandingState.keyS) moveRaw.sub(headingWorld);
  if (firstPersonLandingState.keyA) moveRaw.add(right);
  if (firstPersonLandingState.keyD) moveRaw.sub(right);
  let movedSurfaceWorld = surfaceWorld.clone();
  if (moveRaw.lengthSq() > 1e-8 && dtSec > 0) {
    const sprintMult = firstPersonLandingState.keyShift ? 5.2 : 1.0;
    moveRaw
      .normalize()
      .multiplyScalar(firstPersonLandingState.moveSpeed * sprintMult * dtSec);
    movedSurfaceWorld.add(moveRaw);
    movedSurfaceWorld
      .sub(center)
      .normalize()
      .multiplyScalar(firstPersonLandingState.bodyRadius)
      .add(center);
    firstPersonLandingState.localSurfacePoint.copy(
      body.mesh.worldToLocal(movedSurfaceWorld.clone()),
    );
  }

  const updatedSurfaceWorld = body.mesh.localToWorld(
    firstPersonLandingState.localSurfacePoint.clone(),
  );
  const updatedNormal = updatedSurfaceWorld.clone().sub(center).normalize();
  const updatedHeading = firstPersonLandingState.localHeadingTangent
    .clone()
    .applyQuaternion(marsWorldQ)
    .normalize()
    .sub(updatedNormal.clone().multiplyScalar(
      firstPersonLandingState.localHeadingTangent
        .clone()
        .applyQuaternion(marsWorldQ)
        .normalize()
        .dot(updatedNormal),
    ))
    .normalize();
  firstPersonLandingState.localHeadingTangent
    .copy(updatedHeading)
    .applyQuaternion(marsWorldQInv)
    .normalize();
  const camPos = updatedSurfaceWorld
    .clone()
    .addScaledVector(updatedNormal, firstPersonLandingState.eyeHeight);
  firstPersonLandingState.offsetFromCenter.copy(camPos).sub(center);
  const forward = updatedHeading
    .clone()
    .multiplyScalar(Math.cos(firstPersonLandingState.pitchRad))
    .add(updatedNormal.clone().multiplyScalar(Math.sin(firstPersonLandingState.pitchRad)))
    .normalize();

  camera.position.copy(camPos);
  camera.up.copy(updatedNormal);
  camera.lookAt(camPos.clone().add(forward.multiplyScalar(600)));
});

engine.start();
