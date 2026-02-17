import * as THREE from "three";
import { AU, ORBITAL_DATA } from "@solbit/shared";
import { Engine } from "../core/Engine.js";
import { SolarSync } from "../hooks/useSolarSync.js";
import {
  CINEMATIC_DEFAULTS,
  formatScaleInfo,
  worldScaleToUnitsPerMeter,
} from "../config/cinematic.js";
import { CameraController } from "../camera/CameraController.js";
import { InputController } from "../input/InputController.js";
import { GuiController } from "../ui/GuiController.js";
import { setupSunShaderGui } from "../ui/SunShaderGui.js";
import { createSun, loadPlanets } from "./SceneSetup.js";
import { setupMainGuiBindings } from "./setupMainGuiBindings.js";
import { installCornerGizmoOverlay } from "./CornerGizmo.js";
import {
  getAdaptiveTrailLength,
  getGalacticTrailLengthFactor,
  getOrbitDistanceMultiplier,
  getOrbitRatioNormalized,
  getPlanetOrbitBoost,
  getSyntheticRadiusMeters,
} from "./visualMath.js";
import { registerSimulationTick } from "./registerSimulationTick.js";
import { createMainGuiCallbacks } from "./createMainGuiCallbacks.js";
import { createSceneVisualHandlers } from "./createSceneVisualHandlers.js";
import { scaleOrbitRadiusPower } from "../entities/scale.js";
import { createHudOverlay, type SpeedPreset } from "./HudOverlay.js";

const BASE_VISUAL_SPEED = ORBITAL_DATA.Earth.period / 60;
const BASE_VISUAL_ROTATION = BASE_VISUAL_SPEED / 24;
{
  const gv: any = globalThis as any;
  if (gv.__DEBUG_FOCUS__ === undefined) {
    gv.__DEBUG_FOCUS__ = false;
  }
}

function isDebugFocusEnabled() {
  const gv: any = globalThis as any;
  return gv.__DEBUG_FOCUS__ !== undefined ? Boolean(gv.__DEBUG_FOCUS__) : false;
}

function debugFocusLog(payload: Record<string, any>) {
  if (!isDebugFocusEnabled()) return;
  console.log("[FOCUS DEBUG]", JSON.stringify(payload));
}

function isMobileViewport() {
  if (typeof window === "undefined") return false;
  const coarse = window.matchMedia?.("(pointer: coarse)")?.matches ?? false;
  const narrow = window.matchMedia?.("(max-width: 1024px)")?.matches ?? false;
  const touch = (navigator as any)?.maxTouchPoints > 0;
  const uaMobile =
    /Android|iPhone|iPad|iPod|Mobile|webOS|BlackBerry|IEMobile|Opera Mini/i.test(
      navigator.userAgent ?? "",
    );
  return coarse || narrow || touch || uaMobile;
}

const app = document.getElementById("app")!;
console.log('[App] Element found, requesting Engine...');
const engine = await Engine.get(app);
console.log('[App] Engine initialized');
engine.setSceneScale(worldScaleToUnitsPerMeter(CINEMATIC_DEFAULTS.worldScale));
engine.setTimeScale(CINEMATIC_DEFAULTS.timeScale);
(globalThis as any).__SOLBIT_RENDER_BACKEND__ = detectRendererBackend(
  engine.getRenderer(),
);

const camera: any = engine.getCamera();
camera.near = 0.1;
camera.far = 200000;
camera.updateProjectionMatrix();

const sun = createSun(
  worldScaleToUnitsPerMeter(CINEMATIC_DEFAULTS.worldScale),
  CINEMATIC_DEFAULTS,
);
engine.add(sun.mesh);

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
let hud: ReturnType<typeof createHudOverlay> | null = null;

const SPEED_PRESETS: SpeedPreset[] = [
  { label: "느림", value: 0.2, symbol: "L" },
  { label: "보통", value: 0.5, symbol: "M" },
  { label: "빠름", value: 3.0, symbol: "H" },
];

const ROTATION_SPEED_BY_PRESET: Record<number, number> = {
  0.2: 0.4, // L
  0.5: 0.8, // M
  3.0: 0.8, // H (same as M)
};
let speedPresetIndex = Math.max(
  0,
  SPEED_PRESETS.findIndex(
    (p) => Math.abs(p.value - CINEMATIC_DEFAULTS.orbitSpeedBoost) < 1e-6,
  ),
);
if (speedPresetIndex < 0) speedPresetIndex = 0;

function detectRendererBackend(renderer: any) {
  if (renderer?.isWebGPURenderer) return "webgpu";
  if (renderer?.isWebGLRenderer) return "webgl";
  const ctor = renderer?.constructor?.name?.toLowerCase?.() ?? "";
  if (ctor.includes("webgpu")) return "webgpu";
  if (ctor.includes("webgl")) return "webgl";
  // Engine currently uses WebGPURenderer by default; fail-safe to webgpu.
  return "webgpu";
}

function resetAllTrails() {
  sun.resetTrail();
  planets.forEach((p) => p.resetTrail());
}

function reseedAllTrailsFromCurrentPose() {
  sun.pushTrailPoint(sun.mesh.position);
  planets.forEach((p, name) => {
    if (name === "Moon") return;
    p.pushTrailPoint(p.root.position);
  });
}

function hardResetTrails(frames = 2) {
  const step = (n: number) => {
    resetAllTrails();
    if (n > 1) requestAnimationFrame(() => step(n - 1));
  };
  step(Math.max(1, Math.floor(frames)));
}

function triggerTrailReset(frames = 4) {
  state.pendingTrailFullResetFrames = Math.max(1, Math.floor(frames));
  hardResetTrails(Math.max(3, frames));
}

function rebuildAllTrails() {
  if (!cineParams.trail) return;
  const scene = engine.getScene();
  sun.disableTrail?.(scene);
  planets.forEach((p) => p.disableTrail?.(scene));
  const galacticTrailFactor = getGalacticTrailLengthFactor(
    timeParams.orbitSpeedBoost,
  );

  const sunTrailLength =
    frameParams.mode === "galactic"
      ? Math.max(64, Math.floor(cineParams.trailLength * galacticTrailFactor))
      : Math.max(64, Math.floor(cineParams.trailLength));
  sun.enableTrail?.(scene, sunTrailLength);

  planets.forEach((planet, name) => {
    if (name === "Moon") return;
    const len = getAdaptiveTrailLength(
      name,
      frameParams.mode === "galactic"
        ? cineParams.trailLength * galacticTrailFactor
        : cineParams.trailLength,
      timeParams.orbitSpeedBoost,
      {
        trailScaleOverride:
          frameParams.mode === "galactic"
            ? GALACTIC_TRAIL_SCALE_OVERRIDE
            : undefined
      }
    );
    planet.enableTrail?.(scene, Math.max(40, Math.floor(len)));
  });
}

function getLandingRadius() {
  const innerRadius =
    scaleOrbitRadiusPower(
      ORBITAL_DATA.Mars.a * AU,
      cineParams.distanceScaleFactor,
    ) * 1.35;
  const sunRadius = sun.getRenderRadius();
  return Math.max(innerRadius, sunRadius * 2.2);
}

function applyFrameModeCameraPose(
  mode: "cinematic" | "galactic",
  durationMs = 850,
) {
  const target = sun.mesh.position.clone();
  const landingRadius = getLandingRadius();
  const deg30 = THREE.MathUtils.degToRad(30);
  const pos =
    mode === "galactic"
      ? // +Y 기준에서 +X 방향으로 30도 회전, with stronger zoom out for galactic framing.
        new THREE.Vector3(Math.sin(deg30), Math.cos(deg30), 0)
          .multiplyScalar(landingRadius * 1.5)
          .add(target)
      : // -Y 정렬 후 아래로 30도 기울인 classic pose. 줌은 landing과 동일 배율.
        new THREE.Vector3(0, -Math.cos(deg30), -Math.sin(deg30))
          .multiplyScalar(landingRadius)
          .add(target);

  engine.setFollowTarget(null);
  (engine as any).animateCameraTo(pos, target, durationMs);
}

function setFrameMode(mode: "cinematic" | "galactic") {
  frameParams.mode = mode;
  frameParams.modeLabel = mode;
  hud?.setFrame(mode);
  const enabled = mode === "galactic";
  galacticParams.enabled = enabled;
  sun.setGalacticParams({ enabled });
  state.trailsPausedUntilMs = performance.now() + 1100;
  // Mode transitions also move camera pose; rebuild trail buffers for hard reset.
  rebuildAllTrails();
  triggerTrailReset(5);
  applyAdaptiveTrailLengths();
  applyFrameModeCameraPose(mode);
  // One more reset after camera/frame blend kicks in to avoid residual kinks.
  requestAnimationFrame(() => triggerTrailReset(3));
}

function toggleFrameMode() {
  setFrameMode(frameParams.mode === "galactic" ? "cinematic" : "galactic");
}

const gui = new GuiController("solbit");
const paneEl = (gui.pane as any)?.element as HTMLElement | undefined;
if (paneEl) paneEl.style.display = "none";
const { updateCameraBounds, applySunVisualScale, applyAdaptiveTrailLengths } =
  createSceneVisualHandlers({
    engine,
    sun,
    planets: () => planets,
    cineParams,
    timeParams,
    frameParams,
  });

  setupMainGuiBindings({
  pane: gui.pane,
  state,
  motionParams,
  cineParams,
  timeParams,
  trailParams: trailParamsClassic,
  galacticParams,
  cameraParams,
  frameParams,
  planets,
  sun,
  engine,
  hideAdvanced: true,
  ...createMainGuiCallbacks({
    engine,
    sun,
    planets: () => planets,
    state,
    timeParams,
    cineParams,
    frameParams,
    galacticParams,
    baseVisualRotation: BASE_VISUAL_ROTATION,
    updateCameraBounds,
    applySunVisualScale,
    applyAdaptiveTrailLengths,
    resetAllTrails,
    toggleFrameMode,
    setFrameMode,
  }),
});

const sunGui = setupSunShaderGui({ pane: gui.pane, sun, engine, planets });

const planetsResult = await loadPlanets({
  sceneScale: engine.getSceneScale(),
  sizeCompressionPower: cineParams.sizeCompressionPower,
  bloomIsolation: Boolean(sunGui.bloomParams.selectiveSunBloom),
  addToScene: (obj) => engine.add(obj),
  getAdaptiveTrailLength: (name) =>
    getAdaptiveTrailLength(
      name,
      frameParams.mode === "galactic"
        ? cineParams.trailLength * getGalacticTrailLengthFactor(timeParams.orbitSpeedBoost)
        : cineParams.trailLength,
      timeParams.orbitSpeedBoost,
      {
        trailScaleOverride:
          frameParams.mode === "galactic"
            ? GALACTIC_TRAIL_SCALE_OVERRIDE
            : undefined,
      },
    ),
  enableTrail: Boolean(cineParams.trail),
  scene: engine.getScene(),
});
planets = planetsResult.planets;
const planetMeta = planetsResult.planetMeta;
state.loaded = planets.size;
planets.forEach((planet, name) => {
  planet.root.visible = true;
});
if (cineParams.trail) {
  const initialTrailLength =
    frameParams.mode === "galactic"
      ? cineParams.trailLength * getGalacticTrailLengthFactor(timeParams.orbitSpeedBoost)
      : cineParams.trailLength;
  sun.enableTrail(
    engine.getScene(),
    Math.max(64, Math.floor(initialTrailLength)),
  );
}

sunGui.apply(true);
const { sunParams, bloomParams } = sunGui;

const cameraController = new CameraController();

function fitSolarSystem() {
  const target = sun.mesh.position.clone();
  const landingRadius = getLandingRadius();
  const deg30 = THREE.MathUtils.degToRad(30);
  // Keep reset orientation fixed: -Y base, pitched 30deg downward around X.
  // Distance matches galactic-entry framing.
  const pos = new THREE.Vector3(0, -Math.cos(deg30), -Math.sin(deg30))
    .multiplyScalar(landingRadius * 1.5)
    .add(target);
  engine.setFollowTarget(null);
  (engine as any).animateCameraTo(pos, target, 850);
}

function applySpeedPreset(index: number) {
  speedPresetIndex = (index + SPEED_PRESETS.length) % SPEED_PRESETS.length;
  const preset = SPEED_PRESETS[speedPresetIndex];
  // Rotation profile (retuned for PLANET_ROTATION_SCALE=0.03):
  // L: 0.4x, M: 0.8x, H: 1.2x
  const rotationVisualMultiplier =
    ROTATION_SPEED_BY_PRESET[preset.value] ?? 1.0;
  timeParams.orbitSpeedBoost = preset.value;
  timeParams.rotationSpeedBoost = rotationVisualMultiplier;
  sun.setRotationMultiplier(
    BASE_VISUAL_ROTATION * timeParams.rotationSpeedBoost,
  );
  applyAdaptiveTrailLengths();
  hud?.setSpeed(preset);
}

function toggleSpeedPreset() {
  applySpeedPreset(speedPresetIndex + 1);
}

function enterGlobalMode(durationMs = 650) {
  debugFocusLog({
    tag: "enterGlobalMode",
    source: "App",
    durationMs,
    currentMode: cameraController.mode,
    focusBodyName: cameraController.focusBodyName,
  });
  cameraController.enterGlobal({
    durationMs,
    sunRadius: sun.getRenderRadius(),
    camera: engine.getCamera(),
    controls: (engine as any).getControls?.(),
    animateTo: (pos, target, d) =>
      (engine as any).animateCameraTo(pos, target, d),
    applyGlobalBounds: () => updateCameraBounds(),
  });
  const controls: any = (engine as any).getControls?.();
  debugFocusLog({
    tag: "enterGlobalModePost",
    durationMs,
    cameraPosition: {
      x: Number(engine.getCamera().position.x),
      y: Number(engine.getCamera().position.y),
      z: Number(engine.getCamera().position.z),
    },
    controlsTarget: controls?.target
      ? {
          x: Number(controls.target.x),
          y: Number(controls.target.y),
          z: Number(controls.target.z),
        }
      : null,
  });
  state.focus = "";
  gui.setFocusBody("Sun");
  resetAllTrails();
  engine.setFollowTarget(null);
}

function getFocusBodyRenderRadius(bodyName: string) {
  if (bodyName === "Sun") return sun.getRenderRadius();
  const p = planets.get(bodyName);
  if (!p) return sun.getRenderRadius();
  return p.getRenderRadius() * Math.max(0.1, p.mesh?.scale?.x ?? 1);
}

function setFocusBody(nextBodyName: string) {
  const resolved =
    nextBodyName === "Sun" || planets.has(nextBodyName) ? nextBodyName : "Sun";
  debugFocusLog({
    tag: "setFocusBody",
    requested: nextBodyName,
    resolved,
    hasRequested: planets.has(nextBodyName),
    modeBefore: cameraController.mode,
    focusBefore: cameraController.focusBodyName,
  });
  state.focus = resolved;
  gui.setFocusBody(resolved);
}
(globalThis as any).setFocusBody = setFocusBody;

function focusCameraOnBody(bodyName: string, durationMs = 700) {
  if (bodyName === "Sun") {
    const radius = Math.max(getLandingRadius(), sun.getRenderRadius() * 2.5);
    engine.setFollowTarget(null);
    engine.focusOnSphereAnimated(sun.mesh.position, radius, 0.68, durationMs);
    return;
  }
  const body = planets.get(bodyName);
  if (!body) return;
  const target = body.root.position.clone();
  const bodyRadius =
    body.getRenderRadius() * Math.max(0.1, body.mesh?.scale?.x ?? 1);
  const focusRadius = Math.max(40, bodyRadius * 5.5);
  engine.setFollowTarget(null);
  engine.focusOnSphereAnimated(target, focusRadius, 0.76, durationMs);
}

if (!isMobileViewport()) {
  installCornerGizmoOverlay({
    root: app,
    getCamera: () => engine.getCamera(),
    getControls: () => (engine as any).getControls?.(),
    onFocusAxis: (axis) => {
      const cam: any = engine.getCamera();
      const target = sun.mesh.position.clone();
      const dist = Math.max(250, cam.position.distanceTo(target));
      (engine as any).animateCameraTo(
        target.clone().add(axis.clone().multiplyScalar(dist)),
        target,
        700,
      );
    },
  });
}

hud = createHudOverlay({
  root: app,
  onToggleSpeed: () => toggleSpeedPreset(),
  onToggleMode: () => toggleFrameMode(),
  onFit: () => fitSolarSystem(),
});
hud.setRenderer(detectRendererBackend(engine.getRenderer()));
hud.setFrame(frameParams.mode);
hud.setSpeed(SPEED_PRESETS[speedPresetIndex]);

const input = new InputController({
  canvas: engine.getRenderer().domElement as HTMLCanvasElement,
  getCamera: () => engine.getCamera(),
  getSunMesh: () => sun.mesh,
  getPlanetMeshes: () => Array.from(planets.values()).map((p) => p.mesh),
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
  onWheel: () => {},
});
input.mount();

const sync = new SolarSync(
  (import.meta as any).env?.VITE_SOLAR_SERVER ||
    ((import.meta as any).env.PROD ? "/" : "http://localhost:3001"),
  (t: number, l: number) => {
    state.syncedTime = t;
    state.latencyMs = l;
  },
);
sync.start();

applySunVisualScale();
sun.setRotationMultiplier(BASE_VISUAL_ROTATION * timeParams.rotationSpeedBoost);
enterGlobalMode(0);
// Landing framing: keep global angle, but zoom to include inner planets (Mercury/Venus/Earth/Mars).
{
  const landingRadius = getLandingRadius();
  engine.focusOnSphere(sun.mesh.position, landingRadius, 0.68);
}
applySpeedPreset(speedPresetIndex);

registerSimulationTick({
  engine,
  sync,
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
