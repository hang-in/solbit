import type { PlanetVisualPreset } from './types.js';

export const earthVisualPreset: PlanetVisualPreset = {
  landingHighAlbedo: '/textures/nasa/raw/earth_blue_marble_5400x2700_jan.jpg',
  landingShader: {
    detailStrength: 1.2,
    detailFreq: 28.0,
    grazingStrength: 0.45,
    grazingPower: 2.2,
    triDetailStrength: 0.32,
    triDetailFreq: 2.5,
  },
  atmosphere: {
    enabled: true,
    color: 0x5f9fff,
    baseStrength: 0.04,
    landing: {
      rimPower: 2.9,
      sunPower: 1.05,
      backscatter: 0.32,
      thickness: 0.52,
      strength: 0.028,
    },
    space: {
      rimPower: 2.4,
      sunPower: 0.95,
      backscatter: 0.22,
      thickness: 0.38,
      strength: 0.02,
    },
  },
};

