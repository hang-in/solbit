import * as THREE from "three";

export function createFocusAutoSlowController(opts: {
  firstPersonLandingState: { active: boolean; transitioning: boolean };
  getFocusBodyRenderRadius: (bodyName: string) => number;
  getFocusBodyOrbitPeriodSec: (bodyName: string) => number;
  applySpeedPreset: (index: number) => void;
  getSpeedPresetIndex: () => number;
  timeParams: { orbitSpeedBoost: number; rotationSpeedBoost: number };
  sun: { setRotationMultiplier: (value: number) => void };
  baseVisualRotation: number;
  getFrameMode: () => "cinematic" | "galactic";
  mSpeedPresetIndex: number;
  ulSpeedPresetIndex: number;
  ulOrbitSpeedValue: number;
  ulRotationSpeedValue: number;
  getFocusClickSlowOrbitBoost: (bodyName: string) => number;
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
    // Focus escape at about 2/3 of previous zoom-out threshold.
    state.restoreDistance = THREE.MathUtils.clamp(focusRadius * 14.67, 60, 40000);
    state.active = true;
    state.armedAtMs = performance.now();
    // Galactic mode does not allow UL preset; use M as the slow focus preset there.
    opts.applySpeedPreset(
      opts.getFrameMode() === "galactic" ? opts.mSpeedPresetIndex : opts.ulSpeedPresetIndex,
    );
    if (opts.getFrameMode() === "cinematic") {
      // Focus-slow mode: normalize per-body render orbit pace (target seconds per rendered day).
      const scaledBoost = THREE.MathUtils.clamp(
        Number(opts.getFocusClickSlowOrbitBoost(bodyName) || opts.ulOrbitSpeedValue),
        0.0002,
        0.18,
      );
      const ulScale = scaledBoost / Math.max(1e-6, opts.ulOrbitSpeedValue);
      const scaledRotation = THREE.MathUtils.clamp(
        opts.ulRotationSpeedValue * ulScale,
        opts.ulRotationSpeedValue * 0.25,
        opts.ulRotationSpeedValue * 3.2,
      );
      opts.timeParams.orbitSpeedBoost = scaledBoost;
      opts.timeParams.rotationSpeedBoost = scaledRotation;
      opts.sun.setRotationMultiplier(
        opts.baseVisualRotation * opts.timeParams.rotationSpeedBoost,
      );
    }
  };

  return {
    state,
    restoreSpeedAfterFocusAutoSlow,
    armFocusAutoSlow,
  };
}
