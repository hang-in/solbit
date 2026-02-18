import * as THREE from "three";
import { ORBITAL_DATA } from "@solbit/shared";
import { Engine } from "../core/Engine.js";
import {
  CINEMATIC_DEFAULTS,
  formatScaleInfo,
  worldScaleToUnitsPerMeter,
} from "../config/cinematic.js";
import { CameraController } from "../camera/CameraController.js";
import { createSun } from "./SceneSetup.js";
import {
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
  getRotationSpeedBoostForOrbitBoost,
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
import { setupGlobalInputHandlers } from "./setupGlobalInputHandlers.js";
import {
  setupFocusAndDemoTicker,
  setupHudClockTicker,
  setupSpaceBackgroundMotionTicker,
} from "./setupAuxTickers.js";
import { setupLandingTicker } from "./setupLandingTicker.js";
import { createLandingController } from "./createLandingController.js";
import { createPlanetHoverLabel } from "./createPlanetHoverLabel.js";
import { createFocusAutoSlowController } from "./createFocusAutoSlowController.js";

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

const EARTH_YEAR_DAYS = Math.max(
  1e-6,
  Number(ORBITAL_DATA.Earth?.period ?? 365.256 * 86400) / 86400,
);
const L_REFERENCE_ORBIT_BOOST = 0.125;
const appDisposers: Array<() => void> = [];
const registerCleanup = (fn?: (() => void) | null) => {
  if (typeof fn === "function") appDisposers.push(fn);
};
registerCleanup(
  setupSpaceBackgroundMotionTicker({
    engine,
    camera,
    sun,
    frameParams: () => frameParams,
    timeParams: () => timeParams,
    spaceBackground,
  }),
);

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
let planets = new Map<string, any>();
let hud: any = null;

const initialSpeedPresetIndex = Math.max(
  0,
  SPEED_PRESETS.findIndex((p) => p.symbol === "M"),
);
const ulSpeedPresetIndex = Math.max(
  0,
  SPEED_PRESETS.findIndex((p) => p.symbol === "UL"),
);
const mSpeedPresetIndex = Math.max(
  0,
  SPEED_PRESETS.findIndex((p) => p.symbol === "M"),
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
    if (mode === "galactic") {
      applyMobileGalacticRoll(850 + 24);
    } else {
      resetMobileCameraUp();
    }
  },
});

const planetsResult = await loadPlanetsAndInitScene({
  engine,
  sun,
  cineParams,
  frameParams,
  timeParams,
  bloomIsolation: true,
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
  moveVelocityWorld: new THREE.Vector3(),
  hoverPhase: 0,
  transitioning: false,
  prevBodyCenterWorld: new THREE.Vector3(),
  hasPrevBodyCenter: false,
  autoYawRateRadPerSec: 0.006,
};
const mainCanvas = engine.getRenderer().domElement as HTMLCanvasElement;
const planetHoverLabel = createPlanetHoverLabel({ root: app, engine, hideDelayMs: 2000 });
registerCleanup(() => planetHoverLabel.dispose());
const LANDING_MODE_ORBIT_SPEED_BOOST = 0.005;
const DEFAULT_SPACE_VIEW_OVERRIDE = {
  enabled: true,
  pos: new THREE.Vector3(670, 640, 950),
  dir: new THREE.Vector3(-0.5, -0.45, -0.7).normalize(),
};
const GALACTIC_SPACE_VIEW_OVERRIDE = {
  enabled: true,
  pos: new THREE.Vector3(3960.4, 0, 0),
  target: new THREE.Vector3(0, 0, 0),
};
const DEFAULT_SPACE_VIEW_FILL = 0.55;
let demoActionToken = 0;
const demoState = {
  active: false,
  started: false,
  startMs: 0,
  // Total ~= 19.0s: countdown(3.0) + classic(5.0) + galactic(8.0) + escape(3.0)
  delayMs: 3000,
  phaseAms: 5000,
  phaseBms: 8000,
  finishMs: 0,
  phaseCms: 3000,
  yawSign: -1,
  modeSwitched: false,
  phaseCSwitched: false,
  returnTriggered: false,
  controlsWasEnabled: true,
  sunAtStart: new THREE.Vector3(),
  startOffset: new THREE.Vector3(),
  phaseBOffsetStart: new THREE.Vector3(),
  phaseCOffsetStart: new THREE.Vector3(),
  phaseCLookDir: new THREE.Vector3(0, 0, -1),
  restoreSpeedPresetIndex: -1,
  restoreOrbitSpeedBoost: 0,
  restoreRotationSpeedBoost: 0,
  lastAdaptiveApplyMs: -1e9,
};
let landingDepthCueActive = false;

function cancelDemoCameraAction() {
  demoActionToken += 1;
  hud?.setDemoCounter?.(null);
  if (demoState.active) {
    const controls = (engine as any).getControls?.();
    if (controls) controls.enabled = demoState.controlsWasEnabled;
  }
  demoState.active = false;
  demoState.started = false;
  demoState.modeSwitched = false;
  demoState.phaseCSwitched = false;
  demoState.returnTriggered = false;
}

function runDemoCameraAction() {
  cancelDemoCameraAction();
  demoState.restoreSpeedPresetIndex =
    runtimeActions?.getSpeedPresetIndex?.() ?? -1;
  demoState.restoreOrbitSpeedBoost = timeParams.orbitSpeedBoost;
  demoState.restoreRotationSpeedBoost = timeParams.rotationSpeedBoost;
  const controls = (engine as any).getControls?.();
  demoState.controlsWasEnabled = controls ? Boolean(controls.enabled) : true;
  if (controls) controls.enabled = false;

  demoState.active = true;
  demoState.started = false;
  demoState.modeSwitched = false;
  demoState.phaseCSwitched = false;
  demoState.returnTriggered = false;
  demoState.startMs = performance.now();
  demoState.sunAtStart.copy(sun.mesh.position);
  demoState.startOffset.copy(camera.position).sub(demoState.sunAtStart);
  demoState.phaseBOffsetStart.copy(demoState.startOffset);
  demoState.phaseCOffsetStart.set(0, 0, 0);
  demoState.phaseCLookDir.set(0, 0, -1);
  demoState.lastAdaptiveApplyMs = -1e9;
  demoState.yawSign = camera.position.x >= sun.mesh.position.x ? -1 : 1;

  // Start from classic with gentle speed.
  applyDemoFrameMode("cinematic");
  timeParams.orbitSpeedBoost = 0.45;
  timeParams.rotationSpeedBoost = getRotationSpeedBoostForOrbitBoost(0.45);
  sun.setRotationMultiplier(BASE_VISUAL_ROTATION * timeParams.rotationSpeedBoost);
}

function applyDemoFrameMode(mode: "cinematic" | "galactic") {
  if (frameParams.mode === mode) return;
  frameParams.mode = mode;
  frameParams.modeLabel = mode;
  hud?.setFrame?.(mode);
  galacticParams.enabled = mode === "galactic";
  sun.setGalacticParams({ enabled: galacticParams.enabled });
  state.trailsPausedUntilMs = performance.now() + 900;
  rebuildAllTrails();
  triggerTrailReset(4);
  applyAdaptiveTrailLengths();
  spaceBackground.setFrameMode(mode);
}

function applyMobileGalacticRoll(delayMs = 0) {
  if (!isMobileViewport()) return;
  const run = () => {
    if (frameParams.mode !== "galactic") return;
    const cam: any = engine.getCamera();
    const controls: any = (engine as any).getControls?.();
    const lookTarget =
      controls?.target?.clone?.() ?? GALACTIC_SPACE_VIEW_OVERRIDE.target.clone();
    const forward = lookTarget.clone().sub(cam.position);
    if (forward.lengthSq() < 1e-8) return;
    forward.normalize();
    const rolledUp = new THREE.Vector3(0, 1, 0)
      .applyAxisAngle(forward, -Math.PI / 2)
      .normalize();
    cam.up.copy(rolledUp);
    if (controls?.object?.up?.copy) controls.object.up.copy(rolledUp);
    cam.lookAt(lookTarget);
    controls?.update?.();
  };
  if (delayMs > 0) {
    window.setTimeout(run, delayMs);
    return;
  }
  run();
}

function resetMobileCameraUp() {
  if (!isMobileViewport()) return;
  const cam: any = engine.getCamera();
  const controls: any = (engine as any).getControls?.();
  cam.up.set(0, 1, 0);
  if (controls?.object?.up?.set) controls.object.up.set(0, 1, 0);
  const lookTarget = controls?.target?.clone?.();
  if (lookTarget) cam.lookAt(lookTarget);
  controls?.update?.();
}

function fitSolarSystem() {
  restoreSpeedAfterFocusAutoSlow();
  const fitDurationMs = 850;
  const { pos, target } = getDefaultSpaceViewPose();
  engine.setFollowTarget(null);
  (engine as any).animateCameraTo(pos, target, fitDurationMs);
  applyMobileGalacticRoll(fitDurationMs + 24);
}

function getDefaultSpaceViewPose() {
  if (frameParams.mode === "galactic" && GALACTIC_SPACE_VIEW_OVERRIDE.enabled) {
    return {
      pos: GALACTIC_SPACE_VIEW_OVERRIDE.pos.clone(),
      target: GALACTIC_SPACE_VIEW_OVERRIDE.target.clone(),
    };
  }
  if (DEFAULT_SPACE_VIEW_OVERRIDE.enabled) {
    const pos = DEFAULT_SPACE_VIEW_OVERRIDE.pos.clone();
    const target = pos
      .clone()
      .add(DEFAULT_SPACE_VIEW_OVERRIDE.dir.clone().normalize().multiplyScalar(1000));
    return { pos, target };
  }
  return getFitSolarSystemPose({
    sun,
    landingRadius: getLandingRadius({ sun, cineParams }),
  });
}

function goToDefaultSpaceView(durationMs = 900) {
  enterGlobalMode(0);
  const { pos, target } = getDefaultSpaceViewPose();
  (engine as any).animateCameraTo(pos, target, Math.max(1, durationMs));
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

const focusAutoSlowController = createFocusAutoSlowController({
  firstPersonLandingState,
  getFocusBodyRenderRadius,
  applySpeedPreset,
  getSpeedPresetIndex: () => runtimeActions?.getSpeedPresetIndex?.() ?? -1,
  timeParams,
  sun,
  baseVisualRotation: BASE_VISUAL_ROTATION,
  getFrameMode: () => frameParams.mode,
  mSpeedPresetIndex,
  ulSpeedPresetIndex,
});
const focusAutoSlowState = focusAutoSlowController.state;
const restoreSpeedAfterFocusAutoSlow =
  focusAutoSlowController.restoreSpeedAfterFocusAutoSlow;
const armFocusAutoSlow = focusAutoSlowController.armFocusAutoSlow;

function focusCameraOnBody(bodyName: string, durationMs = 700) {
  if (bodyName === "Sun") {
    restoreSpeedAfterFocusAutoSlow();
  } else {
    armFocusAutoSlow(bodyName);
  }
  focusCameraOnBodyAction({
    bodyName,
    durationMs,
    engine,
    sun,
    planets,
    getLandingRadius: () => getLandingRadius({ sun, cineParams }),
  });
}
const landingController = createLandingController({
  frameParams,
  mainCanvas,
  firstPersonLandingState,
  planets: () => planets,
  engine,
  camera,
  sun,
  runtimeActions: () => runtimeActions,
  timeParams,
  baseVisualRotation: BASE_VISUAL_ROTATION,
  applySpeedPreset,
  getFocusBodyRenderRadius,
  getDefaultSpaceViewPose,
  hud: () => hud,
  cameraController,
  state,
  gui,
  resetAllTrails,
  updateCameraBounds,
  setLandingDepthCueActive: (active) => {
    landingDepthCueActive = active;
  },
});
const requestFirstPersonPointerLock = landingController.requestFirstPersonPointerLock;
const exitFirstPersonLanding = landingController.exitFirstPersonLanding;
const enterFirstPersonLanding = landingController.enterFirstPersonLanding;
const enterFirstPersonLandingOnBodyFromView =
  landingController.enterFirstPersonLandingOnBodyFromView;
const isLandingSupportedBody = landingController.isLandingSupportedBody;
const getStableTangentOnSurface = landingController.getStableTangentOnSurface;
const LANDING_LOOK_DOWN_LIMIT_RAD = landingController.landingLookDownLimitRad;
const LANDING_LOOK_UP_LIMIT_RAD = landingController.landingLookUpLimitRad;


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
registerCleanup(setupCornerGizmoIfDesktop({
  enabled: !isMobileViewport(),
  root: app,
  engine,
  sun,
}));
hud = createHud({
  root: app,
  onToggleSpeed: () => toggleSpeedPreset(),
  onToggleMode: () => toggleFrameMode(),
  onFit: () => fitSolarSystem(),
  onDemoAction: () => runDemoCameraAction(),
  rendererLabel: detectRendererBackend(engine.getRenderer()),
  frameMode: frameParams.mode,
  speedPreset: SPEED_PRESETS[initialClampedSpeedPresetIndex],
});
registerCleanup((hud as any)?.dispose?.bind(hud));
registerCleanup(
  setupHudClockTicker({
    engine,
    hud: () => hud,
    state,
    timeParams,
    earthYearDays: EARTH_YEAR_DAYS,
    lReferenceOrbitBoost: L_REFERENCE_ORBIT_BOOST,
  }),
);

const input = createInput({
  engine,
  sun,
  planets: () => planets,
  onPick: (hit) => {
    if (firstPersonLandingState.active || firstPersonLandingState.transitioning) return;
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
      focusCameraOnBody(hit.name, 900);
    }
    if (hit.type === "sun") {
      setFocusBody("Sun");
      focusCameraOnBody("Sun");
    }
  },
  onDoublePick: (hit) => {
    if (firstPersonLandingState.active || firstPersonLandingState.transitioning) return;
    if (!hit) return;
    if (hit.type === "planet" && hit.name) {
      setFocusBody(hit.name);
      focusCameraOnBody(hit.name, 750);
      return;
    }
    if (hit.type === "sun") {
      setFocusBody("Sun");
      focusCameraOnBody("Sun", 750);
    }
  },
  onHover: (hit) => {
    if (firstPersonLandingState.active || firstPersonLandingState.transitioning) return;
    if (!hit || hit.type !== 'planet' || !hit.name) return;
    planetHoverLabel.show(hit.name, hit.point);
  },
  onWheel: (ev) => {
    if (!firstPersonLandingState.active || firstPersonLandingState.transitioning) return;
    if ((ev.deltaY ?? 0) <= 0) return;
    exitFirstPersonLanding({ animated: true, durationMs: 1800 });
  },
});
registerCleanup(() => input.unmount());

applySunVisualScale();
sun.setRotationMultiplier(BASE_VISUAL_ROTATION * timeParams.rotationSpeedBoost);
spaceBackground.setRenderMode('dome');
spaceBackground.setFrameMode(frameParams.mode);
goToDefaultSpaceView();
applySpeedPreset(initialClampedSpeedPresetIndex);

const { sync } = startSyncAndSimulation({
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
  isMotionFreezeActive: () => Boolean(firstPersonLandingState.transitioning),
});
registerCleanup(() => sync.stop());

registerCleanup(
  setupFocusAndDemoTicker({
    engine,
    camera,
    sun,
    hud: () => hud,
    planets: () => planets,
    firstPersonLandingState,
    focusAutoSlowState,
    restoreSpeedAfterFocusAutoSlow,
    demoState,
    getDemoActionToken: () => demoActionToken,
    setDemoInactive: () => {
      demoState.active = false;
      demoState.started = false;
      hud?.setDemoCounter?.(null);
    },
    baseVisualRotation: BASE_VISUAL_ROTATION,
    timeParams,
    cineParams,
    applyAdaptiveTrailLengths,
    applyDemoFrameMode,
    applySpeedPreset,
    goToDefaultSpaceView,
  }),
);

registerCleanup(
  setupLandingTicker({
    engine,
    camera,
    planets: () => planets,
    demoState,
    firstPersonLandingState,
    getFocusBodyRenderRadius,
    getStableTangentOnSurface,
    landingLookDownLimitRad: LANDING_LOOK_DOWN_LIMIT_RAD,
    landingLookUpLimitRad: LANDING_LOOK_UP_LIMIT_RAD,
    getLandingDepthCueActive: () => landingDepthCueActive,
    setLandingDepthCueActive: (active) => {
      landingDepthCueActive = active;
    },
  }),
);

const globalInputCleanup = setupGlobalInputHandlers({
  mainCanvas,
  firstPersonLandingState,
  requestFirstPersonPointerLock: () => requestFirstPersonPointerLock(),
  exitFirstPersonLanding: () => exitFirstPersonLanding(),
  enterFirstPersonLandingOnBodyFromView: (bodyName) =>
    enterFirstPersonLandingOnBodyFromView(bodyName),
  focusCameraOnBody: (bodyName, durationMs) => focusCameraOnBody(bodyName, durationMs),
  handleFirstPersonLookMove,
});
registerCleanup(globalInputCleanup);

let cleanupDone = false;
const cleanupApp = () => {
  if (cleanupDone) return;
  cleanupDone = true;
  while (appDisposers.length > 0) {
    const fn = appDisposers.pop();
    try {
      fn?.();
    } catch {
      // best-effort cleanup
    }
  }
};
if (typeof window !== "undefined") {
  window.addEventListener("beforeunload", cleanupApp);
  registerCleanup(() => window.removeEventListener("beforeunload", cleanupApp));
}
if ((import.meta as any).hot?.dispose) {
  (import.meta as any).hot.dispose(() => cleanupApp());
}

engine.start();
