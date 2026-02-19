import { InputController } from "../input/InputController.js";
import { GuiController } from "../ui/GuiController.js";
import { setupMainGuiBindings } from "./setupMainGuiBindings.js";
import { createMainGuiCallbacks } from "./createMainGuiCallbacks.js";
import { createSceneVisualHandlers } from "./createSceneVisualHandlers.js";
import { createHudOverlay } from "./HudOverlay.js";
import { installCornerGizmoOverlay } from "./CornerGizmo.js";

export function createGuiAndVisuals(params: {
  engine: any;
  sun: any;
  getPlanets: () => Map<string, any>;
  state: any;
  motionParams: any;
  cineParams: any;
  timeParams: any;
  trailParamsClassic: any;
  galacticParams: any;
  cameraParams: any;
  frameParams: any;
  baseVisualRotation: number;
  resetAllTrails: () => void;
  toggleFrameMode: () => void;
  setFrameMode: (mode: "cinematic" | "galactic") => void;
}) {
  const {
    engine,
    sun,
    getPlanets,
    state,
    motionParams,
    cineParams,
    timeParams,
    trailParamsClassic,
    galacticParams,
    cameraParams,
    frameParams,
    baseVisualRotation,
    resetAllTrails,
    toggleFrameMode,
    setFrameMode,
  } = params;

  const gui = new GuiController("solbit");
  const paneEl = (gui.pane as any)?.element as HTMLElement | undefined;
  if (paneEl) paneEl.style.display = "none";

  const {
    updateCameraBounds,
    updateCameraDepthPrecision,
    applySunVisualScale,
    applyAdaptiveTrailLengths,
  } =
    createSceneVisualHandlers({
      engine,
      sun,
      planets: getPlanets,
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
    planets: getPlanets(),
    sun,
    engine,
    hideAdvanced: true,
    ...createMainGuiCallbacks({
      engine,
      sun,
      planets: getPlanets,
      state,
      timeParams,
      cineParams,
      frameParams,
      galacticParams,
      baseVisualRotation,
      updateCameraBounds,
      applySunVisualScale,
      applyAdaptiveTrailLengths,
      resetAllTrails,
      toggleFrameMode,
      setFrameMode,
    }),
  });

  return {
    gui,
    updateCameraBounds,
    updateCameraDepthPrecision,
    applySunVisualScale,
    applyAdaptiveTrailLengths,
  };
}

export function setupCornerGizmoIfDesktop(params: {
  enabled: boolean;
  root: HTMLElement;
  engine: any;
  sun: any;
}): () => void {
  const { enabled, root, engine, sun } = params;
  if (!enabled) return () => {};

  return installCornerGizmoOverlay({
    root,
    getCamera: () => engine.getCamera(),
    getControls: () => (engine as any).getControls?.(),
    onFocusAxis: (axis, detail) => {
      const cam: any = engine.getCamera();
      const target = sun.mesh.position.clone();
      const dist = Math.max(250, cam.position.distanceTo(target));
      // Keep base world coordinate system for camera up.
      cam.up.set(0, 1, 0);
      // Face: axis-aligned. Edge/corner: 45-degree composed view direction from gizmo click detail.
      const dir = (detail?.viewDir ?? axis).clone().normalize();
      const controls: any = (engine as any).getControls?.();
      if (controls?.object?.up?.copy) controls.object.up.copy(cam.up);
      (engine as any).animateCameraTo(
        target.clone().add(dir.multiplyScalar(dist)),
        target,
        700,
      );
    },
  });
}

export function createHud(params: {
  root: HTMLElement;
  onToggleSpeed: () => void;
  onToggleMode: () => void;
  onFit: () => void;
  onDemoAction?: () => void;
  rendererLabel: "webgpu" | "webgl";
  frameMode: "cinematic" | "galactic";
  speedPreset: any;
}) {
  const { root, onToggleSpeed, onToggleMode, onFit, onDemoAction, rendererLabel, frameMode, speedPreset } =
    params;
  const hud = createHudOverlay({
    root,
    onToggleSpeed,
    onToggleMode,
    onFit,
    onDemoAction,
  });
  hud.setRenderer(rendererLabel);
  hud.setFrame(frameMode);
  hud.setSpeed(speedPreset);
  return hud;
}

export function createInput(params: {
  engine: any;
  sun: any;
  planets: () => Map<string, any>;
  onPick: (hit: any) => void;
  onDoublePick?: (hit: any) => void;
  onHover?: (hit: any) => void;
  onWheel?: (ev: WheelEvent) => void;
}) {
  const { engine, sun, planets, onPick, onDoublePick, onHover, onWheel } = params;
  const input = new InputController({
    canvas: engine.getRenderer().domElement as HTMLCanvasElement,
    getCamera: () => engine.getCamera(),
    getSunMesh: () => sun.mesh,
    getPlanetMeshes: () => Array.from(planets().values()).map((p) => p.mesh),
    onPick,
    onDoublePick,
    onHover,
    onWheel: onWheel ?? (() => {}),
  });
  input.mount();
  return input;
}
