import * as THREE from "three";

export function createFocusAutoSlowController(opts: {
  firstPersonLandingState: { active: boolean; transitioning: boolean };
  getFocusBodyRenderRadius: (bodyName: string) => number;
  applySpeedPreset: (index: number) => void;
  getSpeedPresetIndex: () => number;
  timeParams: { orbitSpeedBoost: number; rotationSpeedBoost: number };
  sun: { setRotationMultiplier: (value: number) => void };
  baseVisualRotation: number;
  getFrameMode: () => "cinematic" | "galactic";
  mSpeedPresetIndex: number;
  ulSpeedPresetIndex: number;
}) {
  const state = {
    active: false,
    bodyName: "Sun" as string,
    restoreDistance: 0,
    restoreSpeedPresetIndex: -1,
    restoreOrbitSpeedBoost: 0,
    restoreRotationSpeedBoost: 1,
    armedAtMs: 0,
  };

  const restoreSpeedAfterFocusAutoSlow = () => {
    if (!state.active) return;
    if (state.restoreSpeedPresetIndex >= 0) {
      opts.applySpeedPreset(state.restoreSpeedPresetIndex);
    } else {
      opts.timeParams.orbitSpeedBoost = state.restoreOrbitSpeedBoost;
      opts.timeParams.rotationSpeedBoost = state.restoreRotationSpeedBoost;
      opts.sun.setRotationMultiplier(
        opts.baseVisualRotation * opts.timeParams.rotationSpeedBoost,
      );
    }
    state.active = false;
  };

  const armFocusAutoSlow = (bodyName: string) => {
    if (opts.firstPersonLandingState.active || opts.firstPersonLandingState.transitioning) return;
    if (!state.active) {
      state.restoreSpeedPresetIndex = opts.getSpeedPresetIndex();
      state.restoreOrbitSpeedBoost = opts.timeParams.orbitSpeedBoost;
      state.restoreRotationSpeedBoost = opts.timeParams.rotationSpeedBoost;
    }
    state.bodyName = bodyName;
    const focusRadius = Math.max(1e-3, opts.getFocusBodyRenderRadius(bodyName));
    // Restore when user zooms out far enough from the focused body.
    state.restoreDistance = THREE.MathUtils.clamp(focusRadius * 34, 120, 100000);
    state.active = true;
    state.armedAtMs = performance.now();
    // Galactic mode does not allow UL preset; use M as the slow focus preset there.
    opts.applySpeedPreset(
      opts.getFrameMode() === "galactic" ? opts.mSpeedPresetIndex : opts.ulSpeedPresetIndex,
    );
  };

  return {
    state,
    restoreSpeedAfterFocusAutoSlow,
    armFocusAutoSlow,
  };
}
