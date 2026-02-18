import type { PlanetVisualPreset } from './types.js';
import { BASE_LANDING_SHADER_PRESET } from './types.js';

export const venusVisualPreset: PlanetVisualPreset = {
  landingHighAlbedo:
    '/textures/nasa/raw/usgs_landing/selected/venus_magellan_global_c3_mdir_synthetic_color_mosaic_4641m__venus_magellan_c3-mdir_colorized_global_mosaic_1024.jpg',
  landingShader: BASE_LANDING_SHADER_PRESET,
  atmosphere: {
    enabled: true,
    color: 0xd0b08a,
    baseStrength: 0.035,
    landing: {
      rimPower: 2.8,
      sunPower: 0.9,
      backscatter: 0.22,
      thickness: 0.42,
      strength: 0.03,
    },
    space: {
      rimPower: 2.4,
      sunPower: 0.85,
      backscatter: 0.16,
      thickness: 0.32,
      strength: 0.022,
    },
  },
};

