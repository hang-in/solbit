import { earthVisualPreset } from './earth.preset.js';
import { jupiterVisualPreset } from './jupiter.preset.js';
import { marsVisualPreset } from './mars.preset.js';
import { mercuryVisualPreset } from './mercury.preset.js';
import { moonVisualPreset } from './moon.preset.js';
import { neptuneVisualPreset } from './neptune.preset.js';
import { saturnVisualPreset } from './saturn.preset.js';
import { uranusVisualPreset } from './uranus.preset.js';
import { venusVisualPreset } from './venus.preset.js';
import type { PlanetBodyName, PlanetVisualPreset } from './types.js';
import { BASE_LANDING_SHADER_PRESET, NO_ATMOSPHERE_PRESET } from './types.js';

export * from './types.js';

export const DEFAULT_PLANET_VISUAL_PRESET: PlanetVisualPreset = {
  landingShader: BASE_LANDING_SHADER_PRESET,
  atmosphere: NO_ATMOSPHERE_PRESET,
};

export const PLANET_VISUAL_PRESETS: Record<PlanetBodyName, PlanetVisualPreset> = {
  Mercury: mercuryVisualPreset,
  Venus: venusVisualPreset,
  Earth: earthVisualPreset,
  Mars: marsVisualPreset,
  Jupiter: jupiterVisualPreset,
  Saturn: saturnVisualPreset,
  Uranus: uranusVisualPreset,
  Neptune: neptuneVisualPreset,
  Moon: moonVisualPreset,
};

