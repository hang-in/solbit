import { ORBITAL_DATA } from "@solbit/shared";
import type { SpeedPreset } from "./HudOverlay.js";

export const BASE_VISUAL_SPEED = ORBITAL_DATA.Earth.period / 60;
export const BASE_VISUAL_ROTATION = BASE_VISUAL_SPEED / 24;

export const SPEED_PRESETS: SpeedPreset[] = [
  { label: "초저속", value: 0.05, symbol: "UL" },
  { label: "느림", value: 0.2, symbol: "L" },
  { label: "보통", value: 0.8, symbol: "M" },
  { label: "빠름", value: 3.0, symbol: "H" },
  { label: "초고속", value: 5.0, symbol: "UH" },
];

const ROTATION_SPEED_BY_PRESET: Record<number, number> = {
  0.05: 0.008,
  0.2: 0.4,
  0.8: 0.8,
  3.0: 0.8,
  5.0: 0.8,
};

export function getRotationSpeedBoostForOrbitBoost(orbitBoost: number): number {
  return ROTATION_SPEED_BY_PRESET[orbitBoost] ?? 1.0;
}
