import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import {
  Fn,
  abs,
  max,
  mix,
  mx_noise_float,
  pow,
  sin,
  smoothstep,
  uniform,
  uv,
  vec2,
  vec3
} from 'three/tsl';

export type SpaceBackgroundParams = {
  starsIntensity: number;
  starsThreshold: number;
  milkyWayIntensity: number;
  nebulaIntensity: number;
  milkyWayPurple: number | string | any;
  milkyWayBlue: number | string | any;
  milkyWayOrange: number | string | any;
  nebulaColor: number | string | any;
};

export const DEFAULT_SPACE_BACKGROUND_PARAMS: SpaceBackgroundParams = {
  starsIntensity: 1.35,
  starsThreshold: 0.93,
  milkyWayIntensity: 1.25,
  nebulaIntensity: 0.8,
  milkyWayPurple: 0x6e59f4,
  milkyWayBlue: 0x3d7cff,
  milkyWayOrange: 0xf2a15e,
  nebulaColor: 0x4a67b8
};

const fbm2 = Fn(({ p }: any) => {
  const n1 = mx_noise_float(p);
  const n2 = mx_noise_float(p.mul(2.03).add(vec2(13.7, 7.9))).mul(0.5);
  const n3 = mx_noise_float(p.mul(4.17).add(vec2(-9.1, 31.3))).mul(0.25);
  const n4 = mx_noise_float(p.mul(8.01).add(vec2(23.4, -11.5))).mul(0.125);
  return n1.add(n2).add(n3).add(n4).div(1.875).mul(0.5).add(0.5);
}).setLayout({
  name: 'fbm2',
  type: 'float',
  inputs: [{ name: 'p', type: 'vec2' }]
});

export function createSpaceBackgroundNodes(
  initial: Partial<SpaceBackgroundParams> = {}
) {
  const params: SpaceBackgroundParams = { ...DEFAULT_SPACE_BACKGROUND_PARAMS, ...initial };

  const uTime = uniform(0.0);
  const uResolution = uniform(new THREE.Vector2(1920, 1080));

  const uStarsIntensity = uniform(params.starsIntensity);
  const uStarsThreshold = uniform(params.starsThreshold);
  const uMilkyWayIntensity = uniform(params.milkyWayIntensity);
  const uNebulaIntensity = uniform(params.nebulaIntensity);

  const uMilkyWayPurple = uniform(new THREE.Color(params.milkyWayPurple));
  const uMilkyWayBlue = uniform(new THREE.Color(params.milkyWayBlue));
  const uMilkyWayOrange = uniform(new THREE.Color(params.milkyWayOrange));
  const uNebulaColor = uniform(new THREE.Color(params.nebulaColor));

  const st = uv();
  const aspect = uResolution.x.div(max(uResolution.y, 1.0));
  const uvAspect = vec2(st.x.sub(0.5).mul(aspect).add(0.5), st.y);

  // Stars: high-frequency noise + threshold + temporal twinkle.
  const starCoord = uvAspect.mul(1200.0).add(vec2(uTime.mul(0.006), 0.0));
  const starBase = mx_noise_float(starCoord).mul(0.5).add(0.5);
  const starFine = mx_noise_float(starCoord.mul(3.9).add(vec2(17.0, 43.0)))
    .mul(0.5)
    .add(0.5);
  const starMask = smoothstep(uStarsThreshold, 1.0, starBase)
    .mul(smoothstep(0.72, 1.0, starFine));
  const twinkle = sin(uTime.mul(1.2).add(starCoord.x.mul(0.033)).add(starCoord.y.mul(0.021)))
    .mul(0.5)
    .add(0.5);
  const stars = starMask.mul(twinkle.mul(0.6).add(0.4)).mul(uStarsIntensity);

  // Milky Way: broad band + fbm for cloud structures.
  const bandShape = abs(st.y.mul(2.0).sub(1.0)).mul(-1.0).add(1.0);
  const band = pow(max(0.0, bandShape), 2.6);
  const mwCoord = uvAspect.mul(vec2(5.2, 2.0)).add(vec2(uTime.mul(0.002), 0.0));
  const mwNoise = fbm2({ p: mwCoord });
  const mwMask = smoothstep(0.28, 0.9, mwNoise).mul(band).mul(uMilkyWayIntensity);
  const mwBase = mix(uMilkyWayBlue, uMilkyWayPurple, smoothstep(0.2, 0.85, mwNoise));
  const mwAccent = uMilkyWayOrange.mul(pow(max(mwNoise.sub(0.62), 0.0), 1.3)).mul(0.9);
  const milkyWay = mwBase.add(mwAccent).mul(mwMask);

  // Nebula: low-frequency colored gas layer.
  const nebCoord = uvAspect.mul(vec2(1.6, 1.2)).add(vec2(0.0, uTime.mul(0.0013)));
  const neb = fbm2({ p: nebCoord });
  const nebMask = smoothstep(0.18, 0.96, neb).mul(uNebulaIntensity);
  const nebula = uNebulaColor.mul(nebMask).mul(0.55);

  const baseSpace = vec3(0.02, 0.026, 0.045);
  const starsColor = vec3(stars);
  const colorNode = baseSpace.add(nebula).add(milkyWay).add(starsColor);

  const setParams = (patch: Partial<SpaceBackgroundParams>) => {
    if (patch.starsIntensity !== undefined) uStarsIntensity.value = Math.max(0, patch.starsIntensity);
    if (patch.starsThreshold !== undefined) uStarsThreshold.value = THREE.MathUtils.clamp(patch.starsThreshold, 0.8, 0.9999);
    if (patch.milkyWayIntensity !== undefined) uMilkyWayIntensity.value = Math.max(0, patch.milkyWayIntensity);
    if (patch.nebulaIntensity !== undefined) uNebulaIntensity.value = Math.max(0, patch.nebulaIntensity);
    if (patch.milkyWayPurple !== undefined) uMilkyWayPurple.value.set(patch.milkyWayPurple);
    if (patch.milkyWayBlue !== undefined) uMilkyWayBlue.value.set(patch.milkyWayBlue);
    if (patch.milkyWayOrange !== undefined) uMilkyWayOrange.value.set(patch.milkyWayOrange);
    if (patch.nebulaColor !== undefined) uNebulaColor.value.set(patch.nebulaColor);
  };

  return {
    colorNode,
    uniforms: {
      uTime,
      uResolution,
      uStarsIntensity,
      uStarsThreshold,
      uMilkyWayIntensity,
      uNebulaIntensity,
      uMilkyWayPurple,
      uMilkyWayBlue,
      uMilkyWayOrange,
      uNebulaColor
    },
    setParams,
    setTime: (t: number) => {
      uTime.value = t;
    },
    setResolution: (w: number, h: number) => {
      uResolution.value.set(Math.max(1, w), Math.max(1, h));
    }
  };
}

export function createSpaceBackgroundMaterial(
  initial: Partial<SpaceBackgroundParams> = {}
) {
  const nodes = createSpaceBackgroundNodes(initial);
  const material = new MeshBasicNodeMaterial();
  (material as any).colorNode = nodes.colorNode;
  (material as any).side = THREE.BackSide;
  (material as any).depthWrite = false;
  return { material, ...nodes };
}
