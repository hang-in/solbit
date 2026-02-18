import type { PlanetVisualPreset } from './types.js';
import { BASE_LANDING_SHADER_PRESET } from './types.js';

export const neptuneVisualPreset: PlanetVisualPreset = {
  landingHighAlbedo: '/textures/planets/neptune/albedo.jpg',
  landingShader: BASE_LANDING_SHADER_PRESET,
  atmosphere: {
    enabled: true,
    color: 0x4f7dff,
    baseStrength: 0.032,
    landing: {
      rimPower: 2.35,
      sunPower: 0.92,
      backscatter: 0.2,
      thickness: 0.36,
      strength: 0.025,
    },
    space: {
      rimPower: 2.1,
      sunPower: 0.88,
      backscatter: 0.14,
      thickness: 0.28,
      strength: 0.018,
    },
  },
};

