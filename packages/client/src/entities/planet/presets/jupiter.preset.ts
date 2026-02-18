import type { PlanetVisualPreset } from './types.js';
import { BASE_LANDING_SHADER_PRESET } from './types.js';

export const jupiterVisualPreset: PlanetVisualPreset = {
  landingHighAlbedo: '/textures/planets/jupiter/albedo.jpg',
  landingShader: BASE_LANDING_SHADER_PRESET,
  atmosphere: {
    enabled: true,
    color: 0xd8c4a6,
    baseStrength: 0.03,
    landing: {
      rimPower: 2.2,
      sunPower: 0.92,
      backscatter: 0.16,
      thickness: 0.3,
      strength: 0.024,
    },
    space: {
      rimPower: 2.0,
      sunPower: 0.9,
      backscatter: 0.12,
      thickness: 0.24,
      strength: 0.018,
    },
  },
};

