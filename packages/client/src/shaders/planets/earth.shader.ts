import * as THREE from 'three';
import type { PlanetShaderOpts } from './types.js';
import { createPlanetMaterial } from './createPlanetMaterial.js';

export function createEarthMaterial(opts: PlanetShaderOpts) {
  return createPlanetMaterial({
    ...opts,
    roughness: opts.roughness,
    metalness: opts.metalness,
    albedoTint: opts.albedoTint ?? new THREE.Color(0xffffff)
  });
}

