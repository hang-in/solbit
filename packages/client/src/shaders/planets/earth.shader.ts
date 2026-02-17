import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import {
  dot,
  max,
  normalWorld,
  positionWorld,
  sin,
  smoothstep,
  texture,
  uniform,
  uv,
  vec3
} from 'three/tsl';
import type { PlanetShaderOpts } from './types.js';

export function createEarthMaterial(opts: PlanetShaderOpts) {
  const uSunWorldPos = uniform(new THREE.Vector3(0, 0, 0));
  const uDebugNdotl = uniform(0.0);
  const uBaseColorScale = uniform(1.0);
  const uNightAmbient = uniform(0.05);
  const uShadowAtten = uniform(1.0);
  const uOceanBoost = uniform(1.2);
  const uOceanTint = uniform(new THREE.Color(0x0063ff));
  const uOceanDeep = uniform(new THREE.Color(0x14127e));
  const uBumpStrength = uniform(1.0);
  const uBumpFreq = uniform(5.0);
  const uDebugBump = uniform(0.0);
  const uBaseColor = uniform(new THREE.Color(opts.albedoTint ?? 0xffffff));
  const uvNode = uv();
  const albedoTexNode = opts.albedoMap ? texture(opts.albedoMap, uvNode).rgb : vec3(1.0, 1.0, 1.0);
  const albedoNode = albedoTexNode.mul(uBaseColor).mul(uBaseColorScale);
  // Strong ocean brighten: detect blue-dominant regions and apply both gain + additive lift.
  const oceanSignal = albedoTexNode.b.sub(max(albedoTexNode.r, albedoTexNode.g));
  const oceanMask = smoothstep(-0.04, 0.12, oceanSignal);
  const oceanGain = vec3(1.06, 1.14, 1.42);
  const oceanAdd = uOceanTint.mul(0.12).add(uOceanDeep.mul(0.24));
  const earthAlbedo = albedoNode
    .mul(
      vec3(1.0, 1.0, 1.0).add(
        oceanGain.sub(vec3(1.0, 1.0, 1.0)).mul(oceanMask).mul(uOceanBoost)
      )
    )
    .add(oceanAdd.mul(oceanMask).mul(uOceanBoost));

  const baseNormal = normalWorld.normalize();
  // World-space (normal-space) pseudo 3D noise: seam-free and less spiral than UV sampling.
  const p = baseNormal.mul(uBumpFreq);
  const n1 = sin(p.x.mul(1.27).add(p.y.mul(0.73)).add(p.z.mul(0.41)));
  const n2 = sin(p.y.mul(1.11).sub(p.z.mul(0.67)).add(p.x.mul(0.59)));
  const n3 = sin(p.z.mul(1.43).add(p.x.mul(0.83)).sub(p.y.mul(0.37)));
  const perturb = vec3(n1, n2, n3).mul(0.12).mul(uBumpStrength);
  const bumpedNormal = baseNormal.add(perturb).normalize();

  const L = uSunWorldPos.sub(positionWorld).normalize();
  const ndotl = max(dot(bumpedNormal, L), 0.0);
  const litColor = earthAlbedo.mul(ndotl.add(uNightAmbient)).mul(uShadowAtten);
  const debugColor = vec3(ndotl);
  const bumpDebugColor = bumpedNormal.mul(0.5).add(vec3(0.5, 0.5, 0.5));
  const ndotlOrLit = litColor.mul(uDebugNdotl.mul(-1.0).add(1.0)).add(debugColor.mul(uDebugNdotl));
  const outputColor = ndotlOrLit.mul(uDebugBump.mul(-1.0).add(1.0)).add(bumpDebugColor.mul(uDebugBump));

  const mat = new MeshBasicNodeMaterial();
  (mat as any).colorNode = outputColor;

  (mat as any).userData = {
    ...(mat as any).userData,
    sunDirection: opts.sunDirection.clone(),
    sunColor: opts.sunColor.clone(),
    uniforms: {
      uSunWorldPos,
      uDebugNdotl,
      uBaseColorScale,
      uNightAmbient,
      uShadowAtten,
      uOceanBoost,
      uOceanTint,
      uOceanDeep,
      uBumpStrength,
      uBumpFreq,
      uDebugBump
    },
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
    },
    setOceanBoost: (boost: number) => {
      uOceanBoost.value = THREE.MathUtils.clamp(boost, 0.0, 2.0);
    },
    setOceanTint: (color: any) => {
      uOceanTint.value.set(color);
    },
    setOceanDeep: (color: any) => {
      uOceanDeep.value.set(color);
    },
    setBumpStrength: (strength: number) => {
      uBumpStrength.value = THREE.MathUtils.clamp(strength, 0.0, 2.0);
    },
    setBumpFreq: (freq: number) => {
      uBumpFreq.value = THREE.MathUtils.clamp(freq, 1.0, 120.0);
    },
    setDebugBump: (enabled: boolean) => {
      uDebugBump.value = enabled ? 1.0 : 0.0;
    }
  };

  return mat;
}

