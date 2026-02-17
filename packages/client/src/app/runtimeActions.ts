import {
  applyFrameModeCameraPose,
  getLandingRadius,
  type FrameMode,
} from "./frameModeController.js";
import {
  SPEED_PRESETS,
  BASE_VISUAL_ROTATION,
  getRotationSpeedBoostForOrbitBoost,
} from "./speedPresets.js";

export function createRuntimeActions(params: {
  engine: any;
  sun: any;
  hud: () => any;
  frameParams: { mode: FrameMode; modeLabel: string };
  galacticParams: { enabled: boolean };
  state: any;
  cineParams: { distanceScaleFactor: number };
  timeParams: { orbitSpeedBoost: number; rotationSpeedBoost: number };
  rebuildAllTrails: () => void;
  triggerTrailReset: (frames?: number) => void;
  applyAdaptiveTrailLengths: () => void;
  initialSpeedPresetIndex: number;
  onFrameModeChange?: (mode: FrameMode) => void;
}) {
  const {
    engine,
    sun,
    hud,
    frameParams,
    galacticParams,
    state,
    cineParams,
    timeParams,
    rebuildAllTrails,
    triggerTrailReset,
    applyAdaptiveTrailLengths,
    initialSpeedPresetIndex,
    onFrameModeChange,
  } = params;

  let speedPresetIndex = initialSpeedPresetIndex;

  function setFrameMode(mode: FrameMode): void {
    frameParams.mode = mode;
    frameParams.modeLabel = mode;
    hud()?.setFrame(mode);
    const enabled = mode === "galactic";
    galacticParams.enabled = enabled;
    sun.setGalacticParams({ enabled });
    state.trailsPausedUntilMs = performance.now() + 1100;
    rebuildAllTrails();
    triggerTrailReset(5);
    applyAdaptiveTrailLengths();
    applyFrameModeCameraPose({
      mode,
      engine,
      sun,
      landingRadius: getLandingRadius({ sun, cineParams }),
    });
    requestAnimationFrame(() => triggerTrailReset(3));
    onFrameModeChange?.(mode);
  }

  function toggleFrameMode(): void {
    setFrameMode(frameParams.mode === "galactic" ? "cinematic" : "galactic");
  }

  function applySpeedPreset(index: number): void {
    speedPresetIndex = (index + SPEED_PRESETS.length) % SPEED_PRESETS.length;
    const preset = SPEED_PRESETS[speedPresetIndex];
    const rotationVisualMultiplier = getRotationSpeedBoostForOrbitBoost(
      preset.value,
    );
    timeParams.orbitSpeedBoost = preset.value;
    timeParams.rotationSpeedBoost = rotationVisualMultiplier;
    sun.setRotationMultiplier(
      BASE_VISUAL_ROTATION * timeParams.rotationSpeedBoost,
    );
    applyAdaptiveTrailLengths();
    hud()?.setSpeed(preset);
  }

  function toggleSpeedPreset(): void {
    applySpeedPreset(speedPresetIndex + 1);
  }

  function getSpeedPresetIndex(): number {
    return speedPresetIndex;
  }

  return {
    setFrameMode,
    toggleFrameMode,
    applySpeedPreset,
    toggleSpeedPreset,
    getSpeedPresetIndex,
  };
}
