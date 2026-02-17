import { ORBITAL_DATA } from "@solbit/shared";
import type { SpeedPreset } from "./HudOverlay.js";

export const BASE_VISUAL_SPEED = ORBITAL_DATA.Earth.period / 60;
export const BASE_VISUAL_ROTATION = BASE_VISUAL_SPEED / 24;

export const SPEED_PRESETS: SpeedPreset[] = [
  { label: "초저속", value: 0.01, symbol: "UL" },
  { label: "느림", value: 0.2, symbol: "L" },
  { label: "보통", value: 0.5, symbol: "M" },
  { label: "빠름", value: 3.0, symbol: "H" },
];

const ROTATION_SPEED_BY_PRESET: Record<number, number> = {
  0.01: 0.008,
  0.2: 0.4,
  0.5: 0.8,
  3.0: 0.8,
};

export function getRotationSpeedBoostForOrbitBoost(orbitBoost: number): number {
  return ROTATION_SPEED_BY_PRESET[orbitBoost] ?? 1.0;
}
