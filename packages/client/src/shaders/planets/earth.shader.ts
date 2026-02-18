import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import {
  abs,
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
  const uCameraWorldPos = uniform(new THREE.Vector3(0, 0, 1));
  const uDebugNdotl = uniform(0.0);
  const uBaseColorScale = uniform(1.0);
  const uNightAmbient = uniform(0.05);
  const uShadowAtten = uniform(1.0);
  const uOceanBoost = uniform(1.2);
  const uOceanShallow = uniform(new THREE.Color(0x2fa9ff));
  const uOceanTint = uniform(new THREE.Color(0x0063ff));
  const uOceanDeep = uniform(new THREE.Color(0x14127e));
  const uBumpStrength = uniform(1.25);
  const uBumpFreq = uniform(5.0);
  const uDetailStrength = uniform(0.2);
  const uDetailFreq = uniform(18.0);
  const uGrazingStrength = uniform(0.0);
  const uGrazingPower = uniform(2.1);
  const uTriDetailStrength = uniform(0.0);
  const uTriDetailFreq = uniform(2.3);
  const uNightLightIntensity = uniform(0.75);
  const uNormalMapStrength = uniform(0.5);
  const uSpecularStrength = uniform(0.45);
  const uDebugBump = uniform(0.0);
  const uBaseColor = uniform(new THREE.Color(opts.albedoTint ?? 0xffffff));
  const uvNode = uv();
  const albedoTexNode = opts.albedoMap ? texture(opts.albedoMap, uvNode).rgb : vec3(1.0, 1.0, 1.0);
  const nightTexNode = opts.nightMap ? texture(opts.nightMap, uvNode).rgb : vec3(0.0, 0.0, 0.0);
  const normalTexNode = opts.normalMap ? texture(opts.normalMap, uvNode).rgb : vec3(0.5, 0.5, 1.0);
  const roughnessTexNode = opts.roughnessMap ? texture(opts.roughnessMap, uvNode).rgb : vec3(0.72, 0.72, 0.72);
  const specularTexNode = opts.specularMap ? texture(opts.specularMap, uvNode).rgb : vec3(0.35, 0.35, 0.35);
  const bathymetryTexNode = opts.bathymetryMap ? texture(opts.bathymetryMap, uvNode).rgb : albedoTexNode;
  const albedoNode = albedoTexNode.mul(uBaseColor).mul(uBaseColorScale);
  // Strong ocean brighten: detect blue-dominant regions and apply both gain + additive lift.
  const oceanSignal = albedoTexNode.b.sub(max(albedoTexNode.r, albedoTexNode.g));
  const oceanMask = smoothstep(-0.01, 0.1, oceanSignal);
  const landMask = oceanMask.mul(-1.0).add(1.0);
  const bathymetryLuma = dot(bathymetryTexNode, vec3(0.299, 0.587, 0.114));
  const oceanDepthRaw = smoothstep(0.12, 0.78, bathymetryLuma).mul(-1.0).add(1.0);
  const oceanDepthFactor = oceanDepthRaw.pow(1.35).mul(oceanMask);
  const oceanShallowFactor = oceanMask.mul(oceanDepthFactor.mul(-1.0).add(1.0));
  const oceanGain = vec3(1.08, 1.18, 1.5);
  const oceanTintDynamic = uOceanShallow
    .mul(oceanShallowFactor.mul(0.62))
    .add(uOceanTint.mul(oceanMask.mul(0.18)))
    .add(uOceanDeep.mul(oceanDepthFactor.mul(0.92)));
  const earthAlbedo = albedoNode
    .mul(
      vec3(1.0, 1.0, 1.0).add(
        oceanGain.sub(vec3(1.0, 1.0, 1.0)).mul(oceanMask).mul(uOceanBoost)
      )
    )
    .add(oceanTintDynamic.mul(uOceanBoost));

  const baseNormal = normalWorld.normalize();
  // World-space (normal-space) pseudo 3D noise: seam-free and less spiral than UV sampling.
  const p = baseNormal.mul(uBumpFreq);
  const n1 = sin(p.x.mul(1.27).add(p.y.mul(0.73)).add(p.z.mul(0.41)));
  const n2 = sin(p.y.mul(1.11).sub(p.z.mul(0.67)).add(p.x.mul(0.59)));
  const n3 = sin(p.z.mul(1.43).add(p.x.mul(0.83)).sub(p.y.mul(0.37)));
  const landReliefBoost = landMask.mul(0.95).add(0.45);
  const perturb = vec3(n1, n2, n3).mul(0.12).mul(uBumpStrength).mul(landReliefBoost);
  const dP = baseNormal.mul(uDetailFreq);
  const d1 = sin(dP.x.mul(2.31).add(dP.y.mul(1.47)).add(dP.z.mul(0.93)));
  const d2 = sin(dP.y.mul(2.07).sub(dP.z.mul(1.23)).add(dP.x.mul(1.11)));
  const d3 = sin(dP.z.mul(2.51).add(dP.x.mul(1.63)).sub(dP.y.mul(0.77)));
  const detailPerturb = vec3(d1, d2, d3).mul(0.035).mul(uDetailStrength).mul(landReliefBoost);
  const pseudoNormalMap = normalTexNode.mul(2.0).sub(vec3(1.0, 1.0, 1.0));
  const polarMask = smoothstep(0.72, 0.98, abs(baseNormal.y));
  const polarNormalDamp = polarMask.mul(0.75).mul(-1.0).add(1.0);
  const pseudoMapPerturb = vec3(
    pseudoNormalMap.r.mul(0.65),
    pseudoNormalMap.g.mul(0.65),
    pseudoNormalMap.b.mul(0.45).sub(0.22)
  ).mul(uNormalMapStrength).mul(polarNormalDamp).mul(landReliefBoost);
  const bumpedNormal = baseNormal.add(perturb).add(detailPerturb).add(pseudoMapPerturb).normalize();

  const triPos = positionWorld.mul(uTriDetailFreq);
  const w = vec3(abs(baseNormal.x), abs(baseNormal.y), abs(baseNormal.z));
  const wSum = w.x.add(w.y).add(w.z).add(1e-5);
  const wx = w.x.div(wSum);
  const wy = w.y.div(wSum);
  const wz = w.z.div(wSum);
  const triX = sin(triPos.y.mul(1.47).add(triPos.z.mul(1.19))).mul(0.5).add(0.5);
  const triY = sin(triPos.x.mul(1.33).add(triPos.z.mul(1.13))).mul(0.5).add(0.5);
  const triZ = sin(triPos.x.mul(1.29).add(triPos.y.mul(1.41))).mul(0.5).add(0.5);
  const triBlend = triX.mul(wx).add(triY.mul(wy)).add(triZ.mul(wz));
  const triFactor = triBlend.sub(0.5).mul(uTriDetailStrength).add(1.0);

  const L = uSunWorldPos.sub(positionWorld).normalize();
  const V = uCameraWorldPos.sub(positionWorld).normalize();
  const ndotl = max(dot(bumpedNormal, L), 0.0);
  const ndotv = max(dot(bumpedNormal, V), 0.0);
  const roughness = roughnessTexNode.r
    .mul(0.72)
    .add(0.12)
    .add(oceanDepthFactor.mul(0.12))
    .sub(oceanShallowFactor.mul(0.06));
  const specMaskRaw = specularTexNode.r;
  // Keep specular tightly ocean-weighted and suppress bright land/ice highlights.
  const oceanSpecMask = smoothstep(0.05, 0.22, oceanSignal);
  const albedoLuma = dot(albedoTexNode, vec3(0.299, 0.587, 0.114));
  const iceLandMask = smoothstep(0.62, 0.9, albedoLuma).mul(landMask);
  const iceSpecDamp = iceLandMask.mul(0.92).mul(-1.0).add(1.0);
  const specMask = specMaskRaw.mul(oceanSpecMask).mul(iceSpecDamp);
  const H = L.add(V).normalize();
  const ndoth = max(dot(bumpedNormal, H), 0.0);
  const specPow = roughness.mul(-88.0).add(96.0);
  const specular = ndoth.pow(specPow).mul(specMask).mul(uSpecularStrength).mul(ndotl);
  const grazing = ndotv.mul(-1.0).add(1.0).pow(uGrazingPower).mul(uGrazingStrength).add(1.0);
  const dayLit = earthAlbedo.mul(triFactor).mul(ndotl.add(uNightAmbient)).mul(uShadowAtten).mul(grazing);
  const nightMask = smoothstep(0.03, 0.34, ndotl).mul(-1.0).add(1.0);
  const nightGlow = nightTexNode.mul(uNightLightIntensity).mul(nightMask).mul(uShadowAtten);
  const litColor = dayLit
    .add(nightGlow)
    .add(vec3(specular, specular, specular));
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
      uCameraWorldPos,
      uDebugNdotl,
      uBaseColorScale,
      uNightAmbient,
      uShadowAtten,
      uOceanBoost,
      uOceanShallow,
      uOceanTint,
      uOceanDeep,
      uBumpStrength,
      uBumpFreq,
      uDetailStrength,
      uDetailFreq,
      uGrazingStrength,
      uGrazingPower,
      uTriDetailStrength,
      uTriDetailFreq,
      uNightLightIntensity,
      uNormalMapStrength,
      uSpecularStrength,
      uDebugBump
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
    setOceanBoost: (boost: number) => {
      uOceanBoost.value = THREE.MathUtils.clamp(boost, 0.0, 2.0);
    },
    setOceanTint: (color: any) => {
      uOceanTint.value.set(color);
    },
    setOceanShallow: (color: any) => {
      uOceanShallow.value.set(color);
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
    setDetailStrength: (v: number) => {
      uDetailStrength.value = THREE.MathUtils.clamp(v, 0.0, 2.0);
    },
    setDetailFreq: (v: number) => {
      uDetailFreq.value = THREE.MathUtils.clamp(v, 2.0, 120.0);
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
    },
    setNightLightIntensity: (v: number) => {
      uNightLightIntensity.value = THREE.MathUtils.clamp(v, 0.0, 2.0);
    },
    setNormalMapStrength: (v: number) => {
      uNormalMapStrength.value = THREE.MathUtils.clamp(v, 0.0, 1.2);
    },
    setSpecularStrength: (v: number) => {
      uSpecularStrength.value = THREE.MathUtils.clamp(v, 0.0, 2.0);
    },
    setDebugBump: (enabled: boolean) => {
      uDebugBump.value = enabled ? 1.0 : 0.0;
    }
  };

  return mat;
}

