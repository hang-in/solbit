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

function fitSolarSystem() {
  const { pos, target } = getFitSolarSystemPose({
    sun,
    landingRadius: getLandingRadius({ sun, cineParams }),
  });
  engine.setFollowTarget(null);
  (engine as any).animateCameraTo(pos, target, 850);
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
});

applySunVisualScale();
sun.setRotationMultiplier(BASE_VISUAL_ROTATION * timeParams.rotationSpeedBoost);
spaceBackground.setRenderMode('dome');
spaceBackground.setFrameMode(frameParams.mode);
enterGlobalMode(0);
// Landing framing: keep global angle, but zoom to include inner planets (Mercury/Venus/Earth/Mars).
{
  const landingRadius = getLandingRadius({ sun, cineParams });
  engine.focusOnSphere(sun.mesh.position, landingRadius, 0.68);
}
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

engine.start();
