export type PlanetBodyName =
  | 'Mercury'
  | 'Venus'
  | 'Earth'
  | 'Mars'
  | 'Jupiter'
  | 'Saturn'
  | 'Uranus'
  | 'Neptune'
  | 'Moon';

export type LandingShaderPreset = {
  detailStrength: number;
  detailFreq: number;
  grazingStrength: number;
  grazingPower: number;
  triDetailStrength: number;
  triDetailFreq: number;
};

export type AtmospherePreset = {
  enabled: boolean;
  color: number;
  baseStrength: number;
  landing: {
    rimPower: number;
    sunPower: number;
    backscatter: number;
    thickness: number;
    strength: number;
  };
  space: {
    rimPower: number;
    sunPower: number;
    backscatter: number;
    thickness: number;
    strength: number;
  };
};

export type PlanetVisualPreset = {
  landingHighAlbedo?: string;
  landingShader: LandingShaderPreset;
  atmosphere: AtmospherePreset;
};

export const BASE_LANDING_SHADER_PRESET: LandingShaderPreset = {
  detailStrength: 0.0,
  detailFreq: 8.0,
  grazingStrength: 0.0,
  grazingPower: 2.0,
  triDetailStrength: 0.0,
  triDetailFreq: 2.0,
};

export const NO_ATMOSPHERE_PRESET: AtmospherePreset = {
  enabled: false,
  color: 0xffffff,
  baseStrength: 0.0,
  landing: {
    rimPower: 2.0,
    sunPower: 1.0,
    backscatter: 0.0,
    thickness: 0.0,
    strength: 0.0,
  },
  space: {
    rimPower: 2.0,
    sunPower: 1.0,
    backscatter: 0.0,
    thickness: 0.0,
    strength: 0.0,
  },
};

