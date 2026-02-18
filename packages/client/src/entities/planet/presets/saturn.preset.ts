import type { PlanetVisualPreset } from './types.js';
import { BASE_LANDING_SHADER_PRESET } from './types.js';

export const saturnVisualPreset: PlanetVisualPreset = {
  landingHighAlbedo: '/textures/planets/saturn/albedo.jpg',
  landingShader: BASE_LANDING_SHADER_PRESET,
  atmosphere: {
    enabled: true,
    color: 0xe6d3ad,
    baseStrength: 0.028,
    landing: {
      rimPower: 2.2,
      sunPower: 0.9,
      backscatter: 0.16,
      thickness: 0.28,
      strength: 0.022,
    },
    space: {
      rimPower: 2.0,
      sunPower: 0.86,
      backscatter: 0.11,
      thickness: 0.22,
      strength: 0.016,
    },
  },
};

