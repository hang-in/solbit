import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import { dot, max, normalWorld, positionWorld, texture, uniform, uv, vec3 } from 'three/tsl';
import type { PlanetShaderOpts } from './types.js';

export function createPlanetMaterial(opts: PlanetShaderOpts) {
  const uSunWorldPos = uniform(new THREE.Vector3(0, 0, 0));
  const uDebugNdotl = uniform(0.0);
  const uBaseColorScale = uniform(1.0);
  const uNightAmbient = uniform(0.05);
  const uShadowAtten = uniform(1.0);
  const uBaseColor = uniform(new THREE.Color(opts.albedoTint ?? 0xffffff));

  const albedoTexNode = opts.albedoMap ? texture(opts.albedoMap, uv()).rgb : vec3(1.0, 1.0, 1.0);
  const albedoNode = albedoTexNode.mul(uBaseColor).mul(uBaseColorScale);

  const L = uSunWorldPos.sub(positionWorld).normalize();
  const ndotl = max(dot(normalWorld.normalize(), L), 0.0);

  // Day/night model with a small night-side floor so planets don't collapse to pure black.
  const litColor = albedoNode.mul(ndotl.add(uNightAmbient)).mul(uShadowAtten);
  const debugColor = vec3(ndotl);
  const outputColor = litColor.mul(uDebugNdotl.mul(-1.0).add(1.0)).add(debugColor.mul(uDebugNdotl));

  const mat = new MeshBasicNodeMaterial();
  (mat as any).colorNode = outputColor;

  (mat as any).userData = {
    ...(mat as any).userData,
    sunDirection: opts.sunDirection.clone(),
    sunColor: opts.sunColor.clone(),
    uniforms: { uSunWorldPos, uDebugNdotl, uBaseColorScale, uNightAmbient, uShadowAtten },
    setSunWorldPos: (pos: any) => {
      uSunWorldPos.value.copy(pos);
    },
    setDebugNdotl: (enabled: boolean) => {
      uDebugNdotl.value = enabled ? 1.0 : 0.0;
    },
    setBaseColorScale: (scale: number) => {
      uBaseColorScale.value = Math.max(0, scale);
    },
    setNightAmbient: (ambient: number) => {
      uNightAmbient.value = THREE.MathUtils.clamp(ambient, 0.0, 0.15);
    },
    setShadowAttenuation: (atten: number) => {
      uShadowAtten.value = THREE.MathUtils.clamp(atten, 0.0, 1.0);
    }
  };

  return mat;
}
