import type { PlanetVisualPreset } from './types.js';

export const marsVisualPreset: PlanetVisualPreset = {
  landingHighAlbedo: '/textures/planets/mars/albedo_landing_8k.jpg',
  landingShader: {
    detailStrength: 1.1,
    detailFreq: 20.0,
    grazingStrength: 0.33,
    grazingPower: 2.0,
    triDetailStrength: 0.24,
    triDetailFreq: 2.2,
  },
  atmosphere: {
    enabled: true,
    color: 0xc77a5a,
    baseStrength: 0.02,
    landing: {
      rimPower: 2.5,
      sunPower: 0.95,
      backscatter: 0.18,
      thickness: 0.28,
      strength: 0.03,
    },
    space: {
      rimPower: 2.2,
      sunPower: 0.88,
      backscatter: 0.12,
      thickness: 0.22,
      strength: 0.02,
    },
  },
};

