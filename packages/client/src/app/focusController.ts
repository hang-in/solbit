import { debugFocusLog } from "./focusDebug.js";

export function enterGlobalMode(params: {
  durationMs?: number;
  immediatePoseSnap?: boolean;
  cameraController: any;
  engine: any;
  sun: any;
  gui: any;
  state: any;
  updateCameraBounds: () => void;
  resetAllTrails: () => void;
}): void {
  const {
    durationMs = 650,
    immediatePoseSnap = true,
    cameraController,
    engine,
    sun,
    gui,
    state,
    updateCameraBounds,
    resetAllTrails,
  } = params;

  debugFocusLog({
    tag: "enterGlobalMode",
    source: "App",
    durationMs,
    currentMode: cameraController.mode,
    focusBodyName: cameraController.focusBodyName,
  });

  cameraController.enterGlobal({
    durationMs,
    immediatePoseSnap,
    sunRadius: sun.getRenderRadius(),
    camera: engine.getCamera(),
    controls: (engine as any).getControls?.(),
    animateTo: (pos: any, target: any, d: number) =>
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

export function getFocusBodyRenderRadius(
  bodyName: string,
  sun: any,
  planets: Map<string, any>,
): number {
  if (bodyName === "Sun") return sun.getRenderRadius();
  const p = planets.get(bodyName);
  if (!p) return sun.getRenderRadius();
  return p.getRenderRadius() * Math.max(0.1, p.mesh?.scale?.x ?? 1);
}

export function setFocusBody(params: {
  nextBodyName: string;
  planets: Map<string, any>;
  state: any;
  gui: any;
  cameraController: any;
}): string {
  const { nextBodyName, planets, state, gui, cameraController } = params;
  const resolved =
    nextBodyName === "Sun" || planets.has(nextBodyName)
      ? nextBodyName
      : "Sun";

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
  return resolved;
}

export function focusCameraOnBody(params: {
  bodyName: string;
  durationMs?: number;
  engine: any;
  sun: any;
  planets: Map<string, any>;
  getLandingRadius: () => number;
}): void {
  const {
    bodyName,
    durationMs = 700,
    engine,
    sun,
    planets,
    getLandingRadius,
  } = params;

  if (bodyName === "Sun") {
    const radius = Math.max(getLandingRadius(), sun.getRenderRadius() * 2.5);
    engine.setFollowTarget(null);
    engine.focusOnSphereAnimated(sun.mesh.position, radius, 0.68, durationMs);
    return;
  }

  const body = planets.get(bodyName);
  if (!body) return;
  const target = body.root.position.clone();
  const bodyRadius = body.getRenderRadius() * Math.max(0.1, body.mesh?.scale?.x ?? 1);
  // Make clicked planets appear roughly 2x larger in frame.
  const focusRadius = Math.max(20, bodyRadius * 2.75);
  engine.setFollowTarget(null);
  engine.focusOnSphereAnimated(target, focusRadius, 0.76, durationMs);
}
