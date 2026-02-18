import type { PlanetVisualPreset } from './types.js';
import { BASE_LANDING_SHADER_PRESET, NO_ATMOSPHERE_PRESET } from './types.js';

export const moonVisualPreset: PlanetVisualPreset = {
  landingHighAlbedo:
    '/textures/nasa/raw/usgs_landing/selected/moon_lro_lroc_wac_global_morphology_mosaic_100m__moon_lro_lroc-wac_mosaic_global_1024.jpg',
  landingShader: BASE_LANDING_SHADER_PRESET,
  atmosphere: NO_ATMOSPHERE_PRESET,
};

