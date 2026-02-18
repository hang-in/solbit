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
const __bgPrevSunNdc = new THREE.Vector3();
const __bgCurrSunNdc = new THREE.Vector3();
let __bgHasPrevNdc = false;
let __bgSeeded = false;
const EARTH_YEAR_DAYS = Math.max(
  1e-6,
  Number(ORBITAL_DATA.Earth?.period ?? 365.256 * 86400) / 86400,
);
const L_REFERENCE_ORBIT_BOOST = 0.125;
let earthCounterDays = 0;
let earthCounterLastPerfMs = performance.now();
engine.onTick(() => {
  const warpBoost =
    frameParams.mode === 'galactic' && timeParams.orbitSpeedBoost >= 1
      ? THREE.MathUtils.clamp((timeParams.orbitSpeedBoost - 1) / 2, 0.25, 1.0)
      : 0;
  spaceBackground.setWarpBoost(warpBoost);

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

  // Preferred: use actual screen-space (NDC) sun motion for robust opposite flow direction.
  __bgCurrSunNdc.copy(sunPos).project(camera);
  let usedNdc = false;
  if (
    Number.isFinite(__bgCurrSunNdc.x) &&
    Number.isFinite(__bgCurrSunNdc.y) &&
    Number.isFinite(__bgCurrSunNdc.z)
  ) {
    if (__bgHasPrevNdc) {
      const dxNdc = __bgCurrSunNdc.x - __bgPrevSunNdc.x;
      const dyNdc = __bgCurrSunNdc.y - __bgPrevSunNdc.y;
      const ndcMag = Math.hypot(dxNdc, dyNdc);
      if (ndcMag > 1e-8) {
        const travelStrength = THREE.MathUtils.clamp(0.45 + ndcMag * 80, 0.35, 3.2);
        // Opposite to perceived on-screen sun motion.
        spaceBackground.setTravelDirection({
          x: -dxNdc / ndcMag,
          y: -dyNdc / ndcMag,
          strength: travelStrength,
        });
        usedNdc = true;
      }
    }
    __bgPrevSunNdc.copy(__bgCurrSunNdc);
    __bgHasPrevNdc = true;
  } else {
    __bgHasPrevNdc = false;
  }
  if (usedNdc) return;

  __bgCamRight.setFromMatrixColumn(camera.matrixWorld, 0).normalize();
  __bgCamUp.setFromMatrixColumn(camera.matrixWorld, 1).normalize();
  const x = __bgSunDelta.dot(__bgCamRight);
  const y = __bgSunDelta.dot(__bgCamUp);
  const m = Math.hypot(x, y);
  if (m < 1e-6) return;
  const camToSunDist = Math.max(1e-3, camera.position.distanceTo(sunPos));
  const angularMotion = THREE.MathUtils.clamp(m / camToSunDist, 0, 0.02);
  const travelStrength = THREE.MathUtils.clamp(0.45 + angularMotion * 180, 0.35, 3.2);
  // Move background opposite to perceived camera travel to reinforce forward motion.
  spaceBackground.setTravelDirection({ x: -x / m, y: -y / m, strength: travelStrength });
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
const hoverPlanetLabel = document.createElement('div');
hoverPlanetLabel.style.position = 'fixed';
hoverPlanetLabel.style.left = '0px';
hoverPlanetLabel.style.top = '0px';
hoverPlanetLabel.style.transform = 'translate(-50%, -120%)';
hoverPlanetLabel.style.zIndex = '42';
hoverPlanetLabel.style.padding = '6px 10px';
hoverPlanetLabel.style.borderRadius = '8px';
hoverPlanetLabel.style.border = 'none';
hoverPlanetLabel.style.background = 'rgba(12, 24, 40, 0.72)';
hoverPlanetLabel.style.color = 'rgba(224, 239, 255, 0.96)';
hoverPlanetLabel.style.font = '700 12px/1 ui-monospace, SFMono-Regular, Menlo, monospace';
hoverPlanetLabel.style.letterSpacing = '0.04em';
hoverPlanetLabel.style.pointerEvents = 'none';
hoverPlanetLabel.style.opacity = '0';
hoverPlanetLabel.style.transition = 'opacity 260ms ease';
hoverPlanetLabel.textContent = '';
app.appendChild(hoverPlanetLabel);
let hoverPlanetLabelHideTimer: number | null = null;
function showHoverPlanetLabel(name: string, worldPoint?: any) {
  hoverPlanetLabel.textContent = name;
  if (worldPoint?.clone && engine?.getCamera) {
    const cam = engine.getCamera();
    const p = worldPoint.clone().project(cam);
    const x = (p.x * 0.5 + 0.5) * window.innerWidth;
    const y = (-p.y * 0.5 + 0.5) * window.innerHeight;
    const clampedX = Math.max(10, Math.min(window.innerWidth - 10, x));
    const clampedY = Math.max(10, Math.min(window.innerHeight - 10, y));
    hoverPlanetLabel.style.left = `${clampedX}px`;
    hoverPlanetLabel.style.top = `${clampedY}px`;
  }
  hoverPlanetLabel.style.opacity = '1';
  if (hoverPlanetLabelHideTimer !== null) window.clearTimeout(hoverPlanetLabelHideTimer);
  hoverPlanetLabelHideTimer = window.setTimeout(() => {
    hoverPlanetLabel.style.opacity = '0';
    hoverPlanetLabelHideTimer = null;
  }, 2000);
}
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
const LANDING_SUPPORTED_BODIES = new Set([
  "Mercury",
  "Venus",
  "Earth",
  "Mars",
  "Moon",
]);
let demoActionToken = 0;
let landingTransitionToken = 0;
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
  demoState.yawSign = __bgSunDelta.x >= 0 ? -1 : 1;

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

function requestFirstPersonPointerLock() {
  if (!firstPersonLandingState.active && !firstPersonLandingState.transitioning) return;
  if (document.pointerLockElement === mainCanvas) return;
  (mainCanvas as any)
    .requestPointerLock?.({ unadjustedMovement: true })
    ?.catch?.(() => {
      mainCanvas.requestPointerLock?.();
    });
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

function isLandingSupportedBody(bodyName: string) {
  return LANDING_SUPPORTED_BODIES.has(bodyName);
}

const focusAutoSlowState = {
  active: false,
  bodyName: "Sun" as string,
  restoreDistance: 0,
  restoreSpeedPresetIndex: -1,
  restoreOrbitSpeedBoost: 0,
  restoreRotationSpeedBoost: 1,
  armedAtMs: 0,
};

function restoreSpeedAfterFocusAutoSlow() {
  if (!focusAutoSlowState.active) return;
  if (focusAutoSlowState.restoreSpeedPresetIndex >= 0) {
    applySpeedPreset(focusAutoSlowState.restoreSpeedPresetIndex);
  } else {
    timeParams.orbitSpeedBoost = focusAutoSlowState.restoreOrbitSpeedBoost;
    timeParams.rotationSpeedBoost = focusAutoSlowState.restoreRotationSpeedBoost;
    sun.setRotationMultiplier(BASE_VISUAL_ROTATION * timeParams.rotationSpeedBoost);
  }
  focusAutoSlowState.active = false;
}

function armFocusAutoSlow(bodyName: string) {
  if (firstPersonLandingState.active || firstPersonLandingState.transitioning) return;
  if (!focusAutoSlowState.active) {
    focusAutoSlowState.restoreSpeedPresetIndex =
      runtimeActions?.getSpeedPresetIndex?.() ?? -1;
    focusAutoSlowState.restoreOrbitSpeedBoost = timeParams.orbitSpeedBoost;
    focusAutoSlowState.restoreRotationSpeedBoost = timeParams.rotationSpeedBoost;
  }
  focusAutoSlowState.bodyName = bodyName;
  const focusRadius = Math.max(1e-3, getFocusBodyRenderRadius(bodyName));
  // Restore when user zooms out far enough from the focused body.
  focusAutoSlowState.restoreDistance = THREE.MathUtils.clamp(
    focusRadius * 34,
    120,
    100000,
  );
  focusAutoSlowState.active = true;
  focusAutoSlowState.armedAtMs = performance.now();
  // Galactic mode does not allow UL preset; use M as the slow focus preset there.
  applySpeedPreset(frameParams.mode === "galactic" ? mSpeedPresetIndex : ulSpeedPresetIndex);
}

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

function exitFirstPersonLanding(opts: { animated?: boolean; durationMs?: number } = {}) {
  if (!firstPersonLandingState.active || firstPersonLandingState.transitioning) return;
  const { animated = true, durationMs = 1800 } = opts;
  firstPersonLandingState.transitioning = true;
  const transitionToken = ++landingTransitionToken;
  const finishExit = () => {
    if (transitionToken !== landingTransitionToken) return;
  const prevBody = planets.get(firstPersonLandingState.bodyName);
  prevBody?.setLandingSurfaceDetail?.(false);
  prevBody?.setLandingRotationScale?.(1);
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
  firstPersonLandingState.moveVelocityWorld.set(0, 0, 0);
  firstPersonLandingState.hoverPhase = 0;
  firstPersonLandingState.transitioning = false;
  firstPersonLandingState.hasPrevBodyCenter = false;
  firstPersonLandingState.bodyName = "";
  firstPersonLandingState.active = false;
  planets.forEach((p) => p.setSceneDefocus?.(0));
  landingDepthCueActive = false;
  hud?.setUiVisible?.(true);
  cameraController.mode = "global";
  cameraController.focusBodyName = "Sun";
  cameraController.clearPendingFocus?.();
  state.focus = "";
  gui.setFocusBody("Sun");
  resetAllTrails();
  updateCameraBounds();
  if (document.pointerLockElement === mainCanvas) {
    document.exitPointerLock?.();
  }
  };

  if (animated) {
    const controls = (engine as any).getControls?.();
    if (controls) controls.enabled = false;
    const { pos, target } = getDefaultSpaceViewPose();
    engine.animateCameraTo(pos, target, durationMs);
    window.setTimeout(() => finishExit(), durationMs + 24);
    return;
  }
  finishExit();
}

function enterFirstPersonLanding(
  hit: any,
  opts: { requestPointerLock?: boolean; lookAtSun?: boolean; transitionMs?: number } = {},
) {
  const { requestPointerLock = true, lookAtSun = false, transitionMs = 1700 } = opts;
  if (frameParams.mode === "galactic") return;
  if (firstPersonLandingState.transitioning) return;
  if (!hit || hit.type !== "planet" || !hit.name) return;
  const bodyName = String(hit.name);
  if (!isLandingSupportedBody(bodyName)) return;
  const body = planets.get(bodyName);
  if (!body || !hit.point) return;
  if (firstPersonLandingState.active && firstPersonLandingState.bodyName && firstPersonLandingState.bodyName !== bodyName) {
    const prevBody = planets.get(firstPersonLandingState.bodyName);
    prevBody?.setLandingSurfaceDetail?.(false);
    prevBody?.setLandingRotationScale?.(1);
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
  camera.fov = LANDING_MODE_FOV;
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

  // Slight hover above terrain to feel like low-gravity floating rather than grounded walking.
  // Land in low orbit (outside atmosphere shell ~1.1R): camera radius >= 1.16R.
  const eyeHeight = Math.max(0.05, getFocusBodyRenderRadius(bodyName) * 0.16);
  let camPos = hit.point.clone().addScaledVector(normal, eyeHeight);
  const sunForward = sun.mesh.position.clone().sub(camPos);
  const camForward = new THREE.Vector3();
  camera.getWorldDirection(camForward);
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
  const localHeadingAtPick = tangentForward.clone().applyQuaternion(worldQAtPick.clone().invert()).normalize();

  const finishEnter = () => {
    if (transitionToken !== landingTransitionToken) return;
    const camPosNow = camera.position.clone();
    const centerNow = new THREE.Vector3();
    body.root.getWorldPosition(centerNow);
    const bodyRadiusNow = Math.max(1e-3, getFocusBodyRenderRadius(bodyName));
    const normalNow = camPosNow.clone().sub(centerNow).normalize();
    const surfaceWorldNow = centerNow.clone().addScaledVector(normalNow, bodyRadiusNow);
    const worldQNow = new THREE.Quaternion();
    body.mesh.getWorldQuaternion(worldQNow);
    const camForwardNow = new THREE.Vector3();
    camera.getWorldDirection(camForwardNow);
    let headingWorldNow = camForwardNow
      .clone()
      .sub(normalNow.clone().multiplyScalar(camForwardNow.dot(normalNow)));
    if (headingWorldNow.lengthSq() < 1e-10) {
      headingWorldNow = localHeadingAtPick
        .clone()
        .applyQuaternion(worldQNow);
    }
    headingWorldNow = headingWorldNow
      .clone()
      .normalize();
    headingWorldNow.copy(getStableTangentOnSurface(normalNow, headingWorldNow));
    firstPersonLandingState.localSurfacePoint.copy(
      body.mesh.worldToLocal(surfaceWorldNow.clone()),
    );
    firstPersonLandingState.offsetFromCenter.copy(camPosNow).sub(centerNow);
    firstPersonLandingState.headingTangent.copy(headingWorldNow);
    firstPersonLandingState.localHeadingTangent
      .copy(headingWorldNow)
      .applyQuaternion(worldQNow.clone().invert())
      .normalize();
    firstPersonLandingState.pitchRad = THREE.MathUtils.clamp(
      Math.asin(THREE.MathUtils.clamp(camForwardNow.dot(normalNow), -0.98, 0.98)),
      LANDING_LOOK_DOWN_LIMIT_RAD,
      LANDING_LOOK_UP_LIMIT_RAD,
    );
    firstPersonLandingState.eyeHeight = Math.max(0.01, camPosNow.distanceTo(centerNow) - bodyRadiusNow);
    firstPersonLandingState.bodyRadius = bodyRadiusNow;
    firstPersonLandingState.surfaceRadius = firstPersonLandingState.bodyRadius + firstPersonLandingState.eyeHeight;
    firstPersonLandingState.moveSpeed = Math.max(
      0.02,
      firstPersonLandingState.bodyRadius * 0.015,
    );
    if (controls) {
      controls.enabled = false;
      controls.target.copy(camPosNow.clone().add(camForwardNow.multiplyScalar(400)));
    }
    body.setLandingSurfaceDetail?.(true);
    body.setLandingRotationScale?.(1);
    firstPersonLandingState.hasLastLook = false;
    firstPersonLandingState.lookDrag = false;
    firstPersonLandingState.lookSmoothX = 0;
    firstPersonLandingState.lookSmoothY = 0;
    firstPersonLandingState.moveVelocityWorld.set(0, 0, 0);
    firstPersonLandingState.hoverPhase = Math.random() * Math.PI * 2;
    firstPersonLandingState.transitioning = false;
    firstPersonLandingState.hasPrevBodyCenter = false;
    firstPersonLandingState.bodyName = bodyName;
    firstPersonLandingState.active = true;
    hud?.setUiVisible?.(false);
    if (requestPointerLock) {
      requestFirstPersonPointerLock();
    }
  };

  firstPersonLandingState.transitioning = true;
  const transitionToken = ++landingTransitionToken;
  if (requestPointerLock) requestFirstPersonPointerLock();
  if (controls) controls.enabled = false;
  if (transitionMs > 0) {
    engine.animateCameraTo(camPos, lookTarget, transitionMs);
    window.setTimeout(() => finishEnter(), transitionMs + 24);
    return;
  }
  finishEnter();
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

function enterFirstPersonLandingOnBodyFromView(
  bodyName: string,
  opts: { requestPointerLock?: boolean; lookAtSun?: boolean; transitionMs?: number } = {},
) {
  const landingOpts = { lookAtSun: true, ...opts };
  if (frameParams.mode === "galactic") return;
  if (!isLandingSupportedBody(bodyName)) return;
  const body = planets.get(bodyName);
  if (!body) return;
  const center = new THREE.Vector3();
  body.root.getWorldPosition(center);
  const sunDir = sun.mesh.position.clone().sub(center).normalize();
  // Planet spin axis in world space: local +Y transformed by mesh world quaternion.
  const worldQ = new THREE.Quaternion();
  body.mesh.getWorldQuaternion(worldQ);
  const axis = new THREE.Vector3(0, 1, 0).applyQuaternion(worldQ).normalize();

  // Equatorial component of sun direction.
  let sunEq = sunDir.clone().sub(axis.clone().multiplyScalar(sunDir.dot(axis)));
  if (sunEq.lengthSq() < 1e-10) {
    const helper = Math.abs(axis.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
    sunEq = helper.clone().sub(axis.clone().multiplyScalar(helper.dot(axis)));
  }
  sunEq.normalize();

  // Terminator direction on equator (+/- 90deg from sunEq).
  let termEq = axis.clone().cross(sunEq).normalize();
  const toCameraEq = camera.position
    .clone()
    .sub(center)
    .normalize()
    .sub(axis.clone().multiplyScalar(camera.position.clone().sub(center).normalize().dot(axis)));
  if (toCameraEq.lengthSq() > 1e-10 && toCameraEq.normalize().dot(termEq) < 0) {
    termEq.multiplyScalar(-1);
  }

  // Slightly on night side near terminator.
  const targetSunDot = -0.12;
  const lateralWeight = Math.sqrt(Math.max(0, 1 - targetSunDot * targetSunDot));
  const normalFromCenter = termEq
    .multiplyScalar(lateralWeight)
    .add(sunEq.clone().multiplyScalar(targetSunDot))
    .normalize();
  const surfacePoint = center
    .clone()
    .addScaledVector(normalFromCenter, getFocusBodyRenderRadius(bodyName));
  enterFirstPersonLanding({
    type: "planet",
    name: bodyName,
    point: surfacePoint,
  }, landingOpts);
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
  if (ev.key === "5") return focusCameraOnBody("Jupiter", 1100);
  if (ev.key === "6") return focusCameraOnBody("Saturn", 1100);
  if (ev.key === "7") return focusCameraOnBody("Uranus", 1100);
  if (ev.key === "8") return focusCameraOnBody("Neptune", 1100);
  if (ev.key === "9") return focusCameraOnBody("Pluto", 1100);
  if (ev.key === "0") return enterFirstPersonLandingOnBodyFromView("Moon");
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
    // Keep landing mode active even when pointer lock is released (tab switch / focus loss).
    firstPersonLandingState.lookDrag = false;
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
  onDemoAction: () => runDemoCameraAction(),
  rendererLabel: detectRendererBackend(engine.getRenderer()),
  frameMode: frameParams.mode,
  speedPreset: SPEED_PRESETS[initialClampedSpeedPresetIndex],
});
engine.onTick(() => {
  hud?.setFps?.(Math.max(0, Math.floor(Number(state.fps) || 0)));
  const now = performance.now();
  const dtSec = Math.max(0, Math.min(1, (now - earthCounterLastPerfMs) / 1000));
  earthCounterLastPerfMs = now;
  const yearsPerMinute = Math.max(0, timeParams.orbitSpeedBoost / L_REFERENCE_ORBIT_BOOST);
  const daysPerSec = (yearsPerMinute * EARTH_YEAR_DAYS) / 60;
  earthCounterDays += dtSec * daysPerSec;
  const nextUpdate = (engine as any).__simClockNextUpdateMs ?? 0;
  if (now < nextUpdate) return;
  (engine as any).__simClockNextUpdateMs = now + 240;
  const syncedMs = Number(state.syncedTime || Date.now());
  const simLocal = new Intl.DateTimeFormat(undefined, {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(new Date(syncedMs));
  const elapsedDays = Math.max(0, earthCounterDays);
  const dayCycle = 365;
  const elapsedYears = Math.floor(elapsedDays / dayCycle);
  const dayOfYear = (Math.floor(elapsedDays) % dayCycle) + 1;
  const dayText = `${dayOfYear}d`;
  const yearText = `+${elapsedYears}y`;
  hud?.setSimClock?.(`${simLocal} | Earth ${dayText} ${yearText}`);
});

createInput({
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
    showHoverPlanetLabel(hit.name, hit.point);
  },
  onWheel: (ev) => {
    if (!firstPersonLandingState.active || firstPersonLandingState.transitioning) return;
    if ((ev.deltaY ?? 0) <= 0) return;
    exitFirstPersonLanding({ animated: true, durationMs: 1800 });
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
  isMotionFreezeActive: () => Boolean(firstPersonLandingState.transitioning),
});

engine.onTick((dt) => {
  if (focusAutoSlowState.active && !firstPersonLandingState.active && !firstPersonLandingState.transitioning) {
    const sinceArmMs = performance.now() - focusAutoSlowState.armedAtMs;
    if (sinceArmMs < 900) {
      // Prevent immediate restore right after click-focus starts.
      // This guarantees visible slowdown on first click.
      return;
    }
    const targetPos =
      focusAutoSlowState.bodyName === "Sun"
        ? sun.mesh.position.clone()
        : planets.get(focusAutoSlowState.bodyName)?.root?.position?.clone?.();
    if (!targetPos) {
      restoreSpeedAfterFocusAutoSlow();
    } else {
      const d = camera.position.distanceTo(targetPos);
      if (d >= focusAutoSlowState.restoreDistance) {
        restoreSpeedAfterFocusAutoSlow();
      }
    }
  }
  if (!demoState.active) return;
  const token = demoActionToken;
  const now = performance.now();
  const elapsed = now - demoState.startMs;
  const elapsedSec = Math.max(0, Math.floor(elapsed / 1000));
  if (elapsedSec <= 3) {
    hud?.setDemoCounter?.(3 - elapsedSec);
  } else {
    hud?.setDemoCounter?.(Math.min(13, elapsedSec - 3));
  }
  const motionT = elapsed - demoState.delayMs;
  if (motionT < 0) return;
  if (token !== demoActionToken) return;

  const sunPos = sun.mesh.position.clone();
  const radius = getLandingRadius({ sun, cineParams });

  const easeInOut = (t: number) =>
    t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
  const easeOut = (t: number) =>
    t <= 0 ? 0 : t >= 1 ? 1 : 1 - Math.pow(1 - t, 3);
  const maybeApplyAdaptiveTrailLengths = () => {
    if (now - demoState.lastAdaptiveApplyMs < 120) return;
    demoState.lastAdaptiveApplyMs = now;
    applyAdaptiveTrailLengths();
  };

  // Phase A (~5.0s): classic mode rotating zoom-out.
  const a = THREE.MathUtils.clamp(motionT / demoState.phaseAms, 0, 1);
  if (a < 1) {
    const aEased = easeInOut(a);
    const yaw = demoState.yawSign * THREE.MathUtils.degToRad(26) * aEased;
    const lift = Math.sin(aEased * Math.PI) * radius * 0.05;
    const startLen = Math.max(1e-3, demoState.startOffset.length());
    const targetLen = Math.max(startLen * 1.35, radius * 2.8);
    const startDir = demoState.startOffset.clone().normalize();
    const targetDir = new THREE.Vector3(0.82, 0.08, 0.42).normalize();
    const dir = startDir.lerp(targetDir, aEased).normalize();
    const len = THREE.MathUtils.lerp(startLen, targetLen, aEased);
    const offset = dir
      .multiplyScalar(len)
      .applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw)
      .add(new THREE.Vector3(0, lift, 0));
    const camPos = sunPos.clone().add(offset);
    camera.position.copy(camPos);
    camera.up.set(0, 1, 0);
    camera.lookAt(sunPos);
    timeParams.orbitSpeedBoost = 0.45;
    timeParams.rotationSpeedBoost = getRotationSpeedBoostForOrbitBoost(0.45);
    sun.setRotationMultiplier(BASE_VISUAL_ROTATION * timeParams.rotationSpeedBoost);
    maybeApplyAdaptiveTrailLengths();
    return;
  }

  // Switch to galactic after classic intro.
  if (!demoState.modeSwitched) {
    demoState.modeSwitched = true;
    demoState.phaseBOffsetStart.copy(camera.position).sub(sunPos);
    applyDemoFrameMode("galactic");
  }

  // Phase B (~5.0s): galactic acceleration with dynamic trails.
  const b = THREE.MathUtils.clamp((motionT - demoState.phaseAms) / demoState.phaseBms, 0, 1);
  const bEased = easeInOut(b);
  const targetOffsetB = new THREE.Vector3(1.0, -0.04, 0.33)
    .normalize()
    .multiplyScalar(radius * 3.8);
  const arcYaw = demoState.yawSign * THREE.MathUtils.degToRad(22) * bEased;
  const offsetB = demoState.phaseBOffsetStart
    .clone()
    .lerp(targetOffsetB, bEased)
    .applyAxisAngle(new THREE.Vector3(0, 1, 0), arcYaw)
    .add(new THREE.Vector3(0, radius * 0.08 * Math.sin(bEased * Math.PI), 0));
  const camPosB = sunPos.clone().add(offsetB);
  camera.position.copy(camPosB);
  camera.up.set(0, 1, 0);
  camera.lookAt(sunPos);

  const orbitBoostB = THREE.MathUtils.lerp(0.6, 1.95, bEased);
  timeParams.orbitSpeedBoost = orbitBoostB;
  timeParams.rotationSpeedBoost = getRotationSpeedBoostForOrbitBoost(orbitBoostB);
  sun.setRotationMultiplier(BASE_VISUAL_ROTATION * timeParams.rotationSpeedBoost);
  maybeApplyAdaptiveTrailLengths();

  const phaseCStartT = demoState.phaseAms + demoState.phaseBms;
  if (motionT >= phaseCStartT) {
    if (!demoState.phaseCSwitched) {
      demoState.phaseCSwitched = true;
      demoState.phaseCOffsetStart.copy(camera.position).sub(sunPos);
      camera.getWorldDirection(demoState.phaseCLookDir);
      if (demoState.phaseCLookDir.lengthSq() < 1e-8) {
        demoState.phaseCLookDir.set(0, 0, -1);
      } else {
        demoState.phaseCLookDir.normalize();
      }
    }
    const e = THREE.MathUtils.clamp(
      (motionT - phaseCStartT) / demoState.phaseCms,
      0,
      1,
    );
    const eEased = easeOut(e);
    const accel = eEased * eEased;
    const escapeDir = demoState.phaseCLookDir.clone().normalize();
    const side = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), escapeDir).normalize();
    const advance = radius * (0.3 * eEased + 6.2 * accel);
    const camPosEscape = sunPos
      .clone()
      .add(demoState.phaseCOffsetStart)
      .add(escapeDir.multiplyScalar(advance));
    camera.position.copy(camPosEscape);
    camera.up.set(0, 1, 0);
    const lookTargetEscape = camPosEscape
      .clone()
      .add(demoState.phaseCLookDir.clone().multiplyScalar(radius * 3.6))
      .add(side.multiplyScalar(demoState.yawSign * radius * 1.2))
      .add(new THREE.Vector3(0, -radius * 0.09, 0));
    camera.lookAt(lookTargetEscape);

    const escapeBoost = THREE.MathUtils.lerp(1.95, 3.1, accel);
    timeParams.orbitSpeedBoost = escapeBoost;
    timeParams.rotationSpeedBoost = getRotationSpeedBoostForOrbitBoost(escapeBoost);
    sun.setRotationMultiplier(BASE_VISUAL_ROTATION * timeParams.rotationSpeedBoost);
    maybeApplyAdaptiveTrailLengths();

    const sunNdc = sunPos.clone().project(camera);
    const sunOut =
      !Number.isFinite(sunNdc.x) ||
      !Number.isFinite(sunNdc.y) ||
      sunNdc.z < -1.0 ||
      sunNdc.z > 1.0 ||
      Math.abs(sunNdc.x) > 1.08 ||
      Math.abs(sunNdc.y) > 1.08;
    if (!demoState.returnTriggered && (sunOut || e >= 0.999)) {
      demoState.returnTriggered = true;
      demoState.active = false;
      demoState.started = false;
      hud?.setDemoCounter?.(null);
      const controls = (engine as any).getControls?.();
      if (controls) controls.enabled = demoState.controlsWasEnabled;
      applyDemoFrameMode("cinematic");
      if (demoState.restoreSpeedPresetIndex >= 0) {
        applySpeedPreset(demoState.restoreSpeedPresetIndex);
      } else {
        timeParams.orbitSpeedBoost = demoState.restoreOrbitSpeedBoost;
        timeParams.rotationSpeedBoost = demoState.restoreRotationSpeedBoost;
        sun.setRotationMultiplier(
          BASE_VISUAL_ROTATION * timeParams.rotationSpeedBoost,
        );
      }
      window.setTimeout(() => {
        if (firstPersonLandingState.active || firstPersonLandingState.transitioning) return;
        goToDefaultSpaceView(1700);
      }, 180);
      return;
    }
    return;
  }

  if (motionT >= phaseCStartT + demoState.phaseCms) {
    demoState.active = false;
    demoState.started = false;
    hud?.setDemoCounter?.(null);
    const controls = (engine as any).getControls?.();
    if (controls) controls.enabled = demoState.controlsWasEnabled;
  }
});

engine.onTick((dt) => {
  if (demoState.active) {
    if (landingDepthCueActive) {
      planets.forEach((p) => p.setSceneDefocus?.(0));
      landingDepthCueActive = false;
    }
    return;
  }
  if (!firstPersonLandingState.active) {
    if (landingDepthCueActive) {
      planets.forEach((p) => p.setSceneDefocus?.(0));
      landingDepthCueActive = false;
    }
    return;
  }
  if (firstPersonLandingState.transitioning) {
    return;
  }
  const body = planets.get(firstPersonLandingState.bodyName);
  if (!body) return;
  const focusBodyName = firstPersonLandingState.bodyName;
  const focusRadius = Math.max(1e-3, getFocusBodyRenderRadius(focusBodyName));
  const nearDefocusDist = focusRadius * 55;
  const farDefocusDist = focusRadius * 260;
  planets.forEach((planet, name) => {
    if (name === focusBodyName) {
      planet.setSceneDefocus?.(0);
      return;
    }
    const planetCenter = new THREE.Vector3();
    planet.root.getWorldPosition(planetCenter);
    const d = camera.position.distanceTo(planetCenter);
    const t = THREE.MathUtils.clamp(
      (d - nearDefocusDist) / Math.max(1e-6, farDefocusDist - nearDefocusDist),
      0,
      1,
    );
    const eased = t * t * (3 - 2 * t);
    const defocus = THREE.MathUtils.lerp(0.12, 0.72, eased);
    planet.setSceneDefocus?.(defocus);
  });
  landingDepthCueActive = true;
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
  const hasMouseLook = Math.abs(mouseDx) > 1e-6 || Math.abs(mouseDy) > 1e-6;
  if (hasMouseLook) {
    headingForLook.applyAxisAngle(normalForLook, -mouseDx * mouseSensitivity);
    headingForLook.copy(getStableTangentOnSurface(normalForLook, headingForLook));
    firstPersonLandingState.localHeadingTangent
      .copy(headingForLook)
      .applyQuaternion(marsWorldQInv)
      .normalize();
    firstPersonLandingState.pitchRad = THREE.MathUtils.clamp(
      firstPersonLandingState.pitchRad - mouseDy * mouseSensitivity,
      LANDING_LOOK_DOWN_LIMIT_RAD,
      LANDING_LOOK_UP_LIMIT_RAD,
    );
  }

  let hasKeyLook = false;
  if (dtSec > 0) {
    const keyLookSpeed = 1.5;
    const keyYaw =
      (firstPersonLandingState.keyLookRight ? 1 : 0) -
      (firstPersonLandingState.keyLookLeft ? 1 : 0);
    const keyPitch =
      (firstPersonLandingState.keyLookUp ? 1 : 0) -
      (firstPersonLandingState.keyLookDown ? 1 : 0);
    if (keyYaw !== 0 || keyPitch !== 0) {
      hasKeyLook = true;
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
        LANDING_LOOK_DOWN_LIMIT_RAD,
        LANDING_LOOK_UP_LIMIT_RAD,
      );
    }
  }

  // Gentle auto-yaw: while idle, drift very slowly toward opposite orbital direction.
  // This keeps the horizon view subtly alive without fighting direct user input.
  const hasUserLookInput = hasMouseLook || hasKeyLook;
  if (!hasUserLookInput && dtSec > 0 && firstPersonLandingState.hasPrevBodyCenter) {
    const orbitalVel = center.clone().sub(firstPersonLandingState.prevBodyCenterWorld);
    if (orbitalVel.lengthSq() > 1e-10) {
      const orbitalTangent = orbitalVel
        .clone()
        .sub(normalForLook.clone().multiplyScalar(orbitalVel.dot(normalForLook)));
      if (orbitalTangent.lengthSq() > 1e-10) {
        orbitalTangent.normalize();
        const desiredHeading = orbitalTangent.multiplyScalar(-1); // opposite orbit direction
        const currentHeading = firstPersonLandingState.localHeadingTangent
          .clone()
          .applyQuaternion(marsWorldQ)
          .normalize();
        const dot = THREE.MathUtils.clamp(currentHeading.dot(desiredHeading), -1, 1);
        const cross = currentHeading.clone().cross(desiredHeading);
        const signedAngle = Math.atan2(cross.dot(normalForLook), dot);
        const maxStep = firstPersonLandingState.autoYawRateRadPerSec * dtSec;
        const step = THREE.MathUtils.clamp(signedAngle * 0.2, -maxStep, maxStep);
        if (Math.abs(step) > 1e-7) {
          currentHeading.applyAxisAngle(normalForLook, step);
          currentHeading.copy(getStableTangentOnSurface(normalForLook, currentHeading));
          firstPersonLandingState.localHeadingTangent
            .copy(currentHeading)
            .applyQuaternion(marsWorldQInv)
            .normalize();
        }
      }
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
  const hasMoveInput = moveRaw.lengthSq() > 1e-8;
  const sprintMult = firstPersonLandingState.keyShift ? 5.2 : 1.0;
  const targetSpeed = firstPersonLandingState.moveSpeed * sprintMult;
  const targetVelWorld = hasMoveInput
    ? moveRaw.clone().normalize().multiplyScalar(targetSpeed)
    : new THREE.Vector3(0, 0, 0);
  // Inertial glide: quick response on input, slower decay on release.
  const accelRate = 9.5;
  const decelRate = 3.2;
  const blend = 1 - Math.exp(-(hasMoveInput ? accelRate : decelRate) * Math.max(0, dtSec));
  firstPersonLandingState.moveVelocityWorld.lerp(targetVelWorld, THREE.MathUtils.clamp(blend, 0, 1));
  const velAlongNormal = normal.dot(firstPersonLandingState.moveVelocityWorld);
  firstPersonLandingState.moveVelocityWorld.addScaledVector(normal, -velAlongNormal);
  const maxSpeed = firstPersonLandingState.moveSpeed * (firstPersonLandingState.keyShift ? 6.0 : 2.0);
  if (firstPersonLandingState.moveVelocityWorld.lengthSq() > maxSpeed * maxSpeed) {
    firstPersonLandingState.moveVelocityWorld.setLength(maxSpeed);
  }
  let movedSurfaceWorld = surfaceWorld.clone();
  if (dtSec > 0 && firstPersonLandingState.moveVelocityWorld.lengthSq() > 1e-8) {
    movedSurfaceWorld.add(firstPersonLandingState.moveVelocityWorld.clone().multiplyScalar(dtSec));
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
  const updatedRight = updatedNormal.clone().cross(updatedHeading).normalize();
  const camPos = updatedSurfaceWorld
    .clone()
    .addScaledVector(updatedNormal, firstPersonLandingState.eyeHeight);
  if (dtSec > 0) {
    const speedNorm = THREE.MathUtils.clamp(
      firstPersonLandingState.moveVelocityWorld.length() / Math.max(1e-6, firstPersonLandingState.moveSpeed),
      0,
      3,
    );
    firstPersonLandingState.hoverPhase += dtSec * (0.65 + speedNorm * 0.45);
    const bobAmp = firstPersonLandingState.eyeHeight * (0.018 + speedNorm * 0.008);
    const swayAmp = firstPersonLandingState.eyeHeight * (0.009 + speedNorm * 0.004);
    camPos
      .addScaledVector(updatedNormal, Math.sin(firstPersonLandingState.hoverPhase) * bobAmp)
      .addScaledVector(updatedRight, Math.cos(firstPersonLandingState.hoverPhase * 0.71) * swayAmp)
      .addScaledVector(updatedHeading, Math.sin(firstPersonLandingState.hoverPhase * 0.49) * swayAmp * 0.6);
  }
  firstPersonLandingState.offsetFromCenter.copy(camPos).sub(center);
  const forward = updatedHeading
    .clone()
    .multiplyScalar(Math.cos(firstPersonLandingState.pitchRad))
    .add(updatedNormal.clone().multiplyScalar(Math.sin(firstPersonLandingState.pitchRad)))
    .normalize();

  camera.position.copy(camPos);
  camera.up.copy(updatedNormal);
  camera.lookAt(camPos.clone().add(forward.multiplyScalar(600)));
  firstPersonLandingState.prevBodyCenterWorld.copy(center);
  firstPersonLandingState.hasPrevBodyCenter = true;
});

engine.start();
