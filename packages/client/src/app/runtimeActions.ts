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
  let lastClassicSpeedPresetIndex = initialSpeedPresetIndex;
  const INDEX_BY_SYMBOL = Object.fromEntries(
    SPEED_PRESETS.map((p, i) => [p.symbol, i]),
  ) as Record<"UL" | "L" | "M" | "H" | "UH", number>;

  function getAllowedPresetIndices(mode: FrameMode): number[] {
    return mode === "galactic"
      ? [INDEX_BY_SYMBOL.M, INDEX_BY_SYMBOL.H, INDEX_BY_SYMBOL.UH]
      : [INDEX_BY_SYMBOL.UL, INDEX_BY_SYMBOL.L, INDEX_BY_SYMBOL.M, INDEX_BY_SYMBOL.H];
  }

  function getDefaultPresetIndexForMode(mode: FrameMode): number {
    return INDEX_BY_SYMBOL.M;
  }

  function isPresetAllowedForMode(index: number, mode: FrameMode): boolean {
    return getAllowedPresetIndices(mode).includes(index);
  }

  function getNextAllowedPresetIndex(mode: FrameMode): number {
    const allowed = getAllowedPresetIndices(mode);
    const pos = allowed.indexOf(speedPresetIndex);
    if (pos < 0) return getDefaultPresetIndexForMode(mode);
    return allowed[(pos + 1) % allowed.length]!;
  }

  function setFrameMode(mode: FrameMode): void {
    const prevMode = frameParams.mode;
    if (mode === prevMode) return;

    frameParams.mode = mode;
    frameParams.modeLabel = mode;
    hud()?.setFrame(mode);

    // Keep transition camera animation stable; follow is re-enabled by tick loop.
    engine.setFollowTarget(null);

    if (mode === "galactic" && prevMode !== "galactic") {
      if (isPresetAllowedForMode(speedPresetIndex, "cinematic")) {
        lastClassicSpeedPresetIndex = speedPresetIndex;
      }
      // Always enter galactic at M, regardless of previous classic speed.
      applySpeedPreset(INDEX_BY_SYMBOL.M);
    } else if (mode === "cinematic" && prevMode === "galactic") {
      // Restore previous classic speed when coming back from galactic.
      if (isPresetAllowedForMode(lastClassicSpeedPresetIndex, "cinematic")) {
        applySpeedPreset(lastClassicSpeedPresetIndex);
      } else {
        applySpeedPreset(getDefaultPresetIndexForMode(mode));
      }
    } else if (!isPresetAllowedForMode(speedPresetIndex, mode)) {
      // Keep speed valid for the current frame mode constraints.
      applySpeedPreset(getDefaultPresetIndexForMode(mode));
    }
    const enabled = mode === "galactic";
    galacticParams.enabled = enabled;
    sun.setGalacticParams({ enabled });
    state.trailsPausedUntilMs = performance.now() + 1100;
    // Prevent one-frame camera snap caused by immediate follow re-attachment
    // while mode-transition camera animation is still settling.
    state.followHoldUntilMs = performance.now() + 1400;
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
    const normalized = (index + SPEED_PRESETS.length) % SPEED_PRESETS.length;
    speedPresetIndex = isPresetAllowedForMode(normalized, frameParams.mode)
      ? normalized
      : getDefaultPresetIndexForMode(frameParams.mode);
    const preset = SPEED_PRESETS[speedPresetIndex];
    const rotationVisualMultiplier = getRotationSpeedBoostForOrbitBoost(
      preset.value,
    );
    timeParams.orbitSpeedBoost = preset.value;
    timeParams.rotationSpeedBoost = rotationVisualMultiplier;
    sun.setRotationMultiplier(
      BASE_VISUAL_ROTATION * timeParams.rotationSpeedBoost,
    );
    state.trailsPausedUntilMs = performance.now() + 250;
    triggerTrailReset(3);
    applyAdaptiveTrailLengths();
    hud()?.setSpeed(preset);
  }

  function toggleSpeedPreset(): void {
    applySpeedPreset(getNextAllowedPresetIndex(frameParams.mode));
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
