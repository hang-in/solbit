import type { PlanetVisualPreset } from './types.js';
import { BASE_LANDING_SHADER_PRESET } from './types.js';

export const uranusVisualPreset: PlanetVisualPreset = {
  landingHighAlbedo: '/textures/planets/uranus/albedo.jpg',
  landingShader: BASE_LANDING_SHADER_PRESET,
  atmosphere: {
    enabled: true,
    color: 0x8bd9e8,
    baseStrength: 0.03,
    landing: {
      rimPower: 2.3,
      sunPower: 0.9,
      backscatter: 0.18,
      thickness: 0.34,
      strength: 0.023,
    },
    space: {
      rimPower: 2.05,
      sunPower: 0.86,
      backscatter: 0.12,
      thickness: 0.26,
      strength: 0.017,
    },
  },
};

