import type { PlanetVisualPreset } from './types.js';
import { BASE_LANDING_SHADER_PRESET, NO_ATMOSPHERE_PRESET } from './types.js';

export const mercuryVisualPreset: PlanetVisualPreset = {
  landingHighAlbedo:
    '/textures/nasa/raw/usgs_landing/selected/mercury_messenger_mdis_global_color_mosaic_665m__mercury_messenger_clrmosaic_global_1024.jpg',
  landingShader: BASE_LANDING_SHADER_PRESET,
  atmosphere: NO_ATMOSPHERE_PRESET,
};

