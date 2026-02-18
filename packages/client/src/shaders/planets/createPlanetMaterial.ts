import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import { abs, dot, max, normalWorld, positionWorld, sin, smoothstep, texture, uniform, uv, vec3 } from 'three/tsl';
import type { PlanetShaderOpts } from './types.js';

export function createPlanetMaterial(opts: PlanetShaderOpts) {
  const uSunWorldPos = uniform(new THREE.Vector3(0, 0, 0));
  const uCameraWorldPos = uniform(new THREE.Vector3(0, 0, 1));
  const uDebugNdotl = uniform(0.0);
  const uBaseColorScale = uniform(1.0);
  const uNightAmbient = uniform(0.05);
  const uShadowAtten = uniform(1.0);
  const uHeightStrength = uniform(opts.heightStrength ?? 0.0);
  const uDetailStrength = uniform(opts.detailStrength ?? 0.0);
  const uDetailFreq = uniform(opts.detailFreq ?? 8.0);
  const uGrazingStrength = uniform(opts.grazingStrength ?? 0.0);
  const uGrazingPower = uniform(opts.grazingPower ?? 2.0);
  const uTriDetailStrength = uniform(opts.triDetailStrength ?? 0.0);
  const uTriDetailFreq = uniform(opts.triDetailFreq ?? 2.0);
  const uBaseColor = uniform(new THREE.Color(opts.albedoTint ?? 0xffffff));

  const albedoTexNode = opts.albedoMap ? texture(opts.albedoMap, uv()).rgb : vec3(1.0, 1.0, 1.0);
  const heightTexNode = opts.heightMap ? texture(opts.heightMap, uv()).rgb : albedoTexNode;
  const albedoNode = albedoTexNode.mul(uBaseColor).mul(uBaseColorScale);

  const L = uSunWorldPos.sub(positionWorld).normalize();
  const baseNormal = normalWorld.normalize();
  const camDist = uCameraWorldPos.sub(positionWorld).length();
  // Fade high-frequency procedural relief at distance to reduce shimmer/noise.
  const detailDistanceFade = smoothstep(1.2, 6.0, camDist).mul(-1.0).add(1.0);
  const p = baseNormal.mul(uDetailFreq);
  const heightLuma = dot(heightTexNode, vec3(0.299, 0.587, 0.114));
  const heightSigned = heightLuma.mul(2.0).sub(1.0);
  const craterWeight = abs(heightSigned).pow(1.25).mul(uHeightStrength);
  const n1 = sin(p.x.mul(1.17).add(p.y.mul(0.63)).add(p.z.mul(0.47)));
  const n2 = sin(p.y.mul(1.29).sub(p.z.mul(0.57)).add(p.x.mul(0.41)));
  const n3 = sin(p.z.mul(1.37).add(p.x.mul(0.79)).sub(p.y.mul(0.33)));
  const c1 = sin(p.x.mul(2.43).add(heightLuma.mul(6.11)).add(p.y.mul(0.81)));
  const c2 = sin(p.y.mul(2.19).sub(heightLuma.mul(5.57)).add(p.z.mul(0.73)));
  const c3 = sin(p.z.mul(2.37).add(heightLuma.mul(4.89)).sub(p.x.mul(0.69)));
  const craterPerturb = vec3(c1, c2, c3).mul(0.048).mul(craterWeight).mul(detailDistanceFade);
  const detailNormal = baseNormal
    .add(vec3(n1, n2, n3).mul(0.07).mul(uDetailStrength).mul(detailDistanceFade))
    .add(craterPerturb)
    .normalize();

  const triPos = positionWorld.mul(uTriDetailFreq);
  const w = vec3(abs(baseNormal.x), abs(baseNormal.y), abs(baseNormal.z));
  const wSum = w.x.add(w.y).add(w.z).add(1e-5);
  const wx = w.x.div(wSum);
  const wy = w.y.div(wSum);
  const wz = w.z.div(wSum);
  const triX = sin(triPos.y.mul(1.37).add(triPos.z.mul(1.11))).mul(0.5).add(0.5);
  const triY = sin(triPos.x.mul(1.31).add(triPos.z.mul(1.07))).mul(0.5).add(0.5);
  const triZ = sin(triPos.x.mul(1.23).add(triPos.y.mul(1.43))).mul(0.5).add(0.5);
  const triBlend = triX.mul(wx).add(triY.mul(wy)).add(triZ.mul(wz));
  const triFactor = triBlend
    .sub(0.5)
    .mul(uTriDetailStrength)
    .mul(detailDistanceFade)
    .add(1.0);

  const ndotl = max(dot(detailNormal, L), 0.0);
  const V = uCameraWorldPos.sub(positionWorld).normalize();
  const ndotv = max(dot(detailNormal, V), 0.0);
  const grazing = ndotv.mul(-1.0).add(1.0).pow(uGrazingPower).mul(uGrazingStrength).add(1.0);

  // Day/night model with a small night-side floor so planets don't collapse to pure black.
  const litColor = albedoNode.mul(triFactor).mul(ndotl.add(uNightAmbient)).mul(uShadowAtten).mul(grazing);
  const debugColor = vec3(ndotl);
  const outputColor = litColor.mul(uDebugNdotl.mul(-1.0).add(1.0)).add(debugColor.mul(uDebugNdotl));

  const mat = new MeshBasicNodeMaterial();
  (mat as any).colorNode = outputColor;

  (mat as any).userData = {
    ...(mat as any).userData,
    sunDirection: opts.sunDirection.clone(),
    sunColor: opts.sunColor.clone(),
    uniforms: {
      uSunWorldPos,
      uCameraWorldPos,
      uDebugNdotl,
      uBaseColorScale,
      uNightAmbient,
      uShadowAtten,
      uHeightStrength,
      uDetailStrength,
      uDetailFreq,
      uGrazingStrength,
      uGrazingPower,
      uTriDetailStrength,
      uTriDetailFreq
    },
    setSunWorldPos: (pos: any) => {
      uSunWorldPos.value.copy(pos);
    },
    setCameraWorldPos: (pos: any) => {
      uCameraWorldPos.value.copy(pos);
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
    setHeightStrength: (v: number) => {
      uHeightStrength.value = THREE.MathUtils.clamp(v, 0.0, 3.0);
    },
    setDetailStrength: (v: number) => {
      uDetailStrength.value = THREE.MathUtils.clamp(v, 0.0, 2.0);
    },
    setDetailFreq: (v: number) => {
      uDetailFreq.value = THREE.MathUtils.clamp(v, 2.0, 80.0);
    },
    setGrazingStrength: (v: number) => {
      uGrazingStrength.value = THREE.MathUtils.clamp(v, 0.0, 1.5);
    },
    setGrazingPower: (v: number) => {
      uGrazingPower.value = THREE.MathUtils.clamp(v, 0.5, 6.0);
    },
    setTriDetailStrength: (v: number) => {
      uTriDetailStrength.value = THREE.MathUtils.clamp(v, 0.0, 1.5);
    },
    setTriDetailFreq: (v: number) => {
      uTriDetailFreq.value = THREE.MathUtils.clamp(v, 0.5, 10.0);
    }
  };

  return mat;
}
