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
  uniform,
  uv,
  vec2,
  vec3
} from 'three/tsl';

type TextureResolver = (path: string) => any;

export class EarthLayers {
  root: any;
  private cloudSpinPivot: any;
  private cloudsMesh: any;
  private atmosphereMesh: any;
  private uCloudSunWorldPos: any;
  private uCloudCameraWorldPos: any;
  private uCloudPhase: any;
  private uCloudOpacity: any;
  private uCloudCoverage: any;
  private uCloudSoftness: any;
  private uCloudScale: any;
  private uCloudColor: any;
  private uAtmSunWorldPos: any;
  private uAtmCameraWorldPos: any;
  private uAtmStrength: any;
  private uAtmRimPower: any;
  private uAtmSunPower: any;
  private uAtmBackscatter: any;
  private uAtmThickness: any;
  private uAtmHorizonGlow: any;
  private uAtmHorizonColor: any;
  private cloudScale = 1;
  private shellSegments = 32;
  private enableClouds = false;
  private landingCloudOpacity = 0.18;

  constructor(
    baseRadius: number,
    resolveTexture: TextureResolver,
    options?: {
      atmosphereColor?: number;
      enableClouds?: boolean;
      baseAtmosphereStrength?: number;
    }
  ) {
    this.root = new THREE.Object3D();
    this.cloudSpinPivot = new THREE.Object3D();
    this.root.add(this.cloudSpinPivot);
    this.enableClouds = Boolean(options?.enableClouds ?? false);

    this.uCloudSunWorldPos = uniform(new THREE.Vector3(0, 0, 0));
    this.uCloudCameraWorldPos = uniform(new THREE.Vector3(0, 0, 1));
    this.uCloudPhase = uniform(0.0);
    this.uAtmSunWorldPos = uniform(new THREE.Vector3(0, 0, 0));
    this.uAtmCameraWorldPos = uniform(new THREE.Vector3(0, 0, 1));

    this.cloudsMesh = this.createCloudShell(baseRadius, resolveTexture);
    this.atmosphereMesh = this.createAtmosphereShell(
      baseRadius,
      options?.atmosphereColor ?? 0x5f9fff,
      options?.baseAtmosphereStrength ?? 0.035
    );
    this.cloudsMesh.visible = this.enableClouds;
    this.cloudSpinPivot.add(this.cloudsMesh);
    this.root.add(this.atmosphereMesh);
  }

  private createCloudShell(baseRadius: number, _resolveTexture: TextureResolver) {
    const cloudGeo = new THREE.SphereGeometry(
      baseRadius * 1.03,
      this.shellSegments,
      this.shellSegments,
    );
    this.uCloudOpacity = uniform(0.18);
    this.uCloudCoverage = uniform(0.88);
    this.uCloudSoftness = uniform(0.012);
    this.uCloudScale = uniform(40.0);
    this.uCloudColor = uniform(new THREE.Color(0xf4f8ff));
    const uvNode = uv();
    const p0 = uvNode.mul(this.uCloudScale).add(vec2(this.uCloudPhase, this.uCloudPhase.mul(0.37)));
    // Domain warp to break visible tiling/striping.
    const warpX = sin(p0.y.mul(0.91).add(this.uCloudPhase.mul(0.37))).mul(0.63);
    const warpY = sin(p0.x.mul(1.07).sub(this.uCloudPhase.mul(0.21))).mul(0.57);
    const p = p0.add(vec2(warpX, warpY));

    // Multi-scale pseudo noise:
    // - coarse field controls sparse cluster placement (big clouds)
    // - detail field adds smaller cloud patches
    const c1 = abs(sin(p.x.mul(0.34).add(p.y.mul(0.27)).add(0.91)));
    const c2 = abs(sin(p.x.mul(-0.23).add(p.y.mul(0.41)).sub(1.27)));
    const coarse = c1.mul(0.62).add(c2.mul(0.38));

    const d1 = abs(sin(p.x.mul(1.73).add(p.y.mul(-1.21)).add(0.37)));
    const d2 = abs(sin(p.x.mul(2.81).add(p.y.mul(1.89)).sub(0.53)));
    const d3 = abs(sin(p.x.mul(-3.47).add(p.y.mul(2.63)).add(1.78)));
    const detail = d1.mul(0.48).add(d2.mul(0.33)).add(d3.mul(0.19));

    const localCoverage = this.uCloudCoverage.add(coarse.sub(0.5).mul(0.12));
    const localSoftness = this.uCloudSoftness;
    const maskLarge = smoothstep(
      localCoverage.sub(localSoftness),
      localCoverage.add(localSoftness),
      coarse
    );
    const cloudMask = maskLarge.mul(maskLarge).mul(maskLarge).mul(0.78);

    const N = normalWorld.normalize();
    const L = this.uCloudSunWorldPos.sub(positionWorld).normalize();
    const V = this.uCloudCameraWorldPos.sub(positionWorld).normalize();
    const ndotl = max(dot(N, L), 0.0);
    const ndotv = max(dot(N, V), 0.0);
    // Suppress clouds on night side to avoid glowing clouds when landed in dark regions.
    const sunMask = smoothstep(0.01, 0.24, ndotl);
    const rim = ndotv.mul(-1.0).add(1.0).pow(2.2);
    const forwardScatter = max(dot(V, L), 0.0).pow(4.0).mul(0.18).mul(sunMask);
    const thicknessShade = cloudMask.mul(0.28).add(0.72);
    const lightTerm = ndotl.pow(0.62).mul(0.95).add(rim.mul(0.12)).add(forwardScatter);
    const litCloud = this.uCloudColor.mul(lightTerm).mul(thicknessShade);

    const cloudMat = new MeshBasicNodeMaterial();
    (cloudMat as any).colorNode = litCloud;
    (cloudMat as any).opacityNode = cloudMask.mul(this.uCloudOpacity);
    cloudMat.transparent = true;
    cloudMat.depthWrite = false;
    cloudMat.side = THREE.DoubleSide;

    const mesh = new THREE.Mesh(cloudGeo, cloudMat);
    mesh.renderOrder = 6;
    return mesh;
  }

  private createAtmosphereShell(baseRadius: number, atmosphereColor: number, baseStrength: number) {
    const atmGeo = new THREE.SphereGeometry(
      baseRadius * 1.1,
      this.shellSegments,
      this.shellSegments,
    );
    const uAtmColor = uniform(new THREE.Color(atmosphereColor));
    this.uAtmRimPower = uniform(2.4);
    this.uAtmSunPower = uniform(0.95);
    this.uAtmBackscatter = uniform(0.22);
    this.uAtmThickness = uniform(0.38);
    this.uAtmHorizonGlow = uniform(0.75);
    this.uAtmHorizonColor = uniform(new THREE.Color(0xffb36a));
    this.uAtmStrength = uniform(THREE.MathUtils.clamp(baseStrength, 0.0, 0.8));

    const N = normalWorld.normalize();
    const V = this.uAtmCameraWorldPos.sub(positionWorld).normalize();
    const L = this.uAtmSunWorldPos.sub(positionWorld).normalize();
    const ndotv = max(dot(N, V), 0.0);
    const rimBase = ndotv.mul(-1.0).add(1.0);
    const rim = rimBase.pow(this.uAtmRimPower);
    const softHaze = smoothstep(0.0, 0.78, rimBase).mul(0.38);
    const sun = max(dot(N, L), 0.0);
    const sunTerm = sun.pow(this.uAtmSunPower);
    const vdotl = max(dot(V, L), 0.0);
    const backscatter = vdotl.pow(2.4).mul(this.uAtmBackscatter);
    // Sunset/sunrise horizon glow: strongest near terminator and near horizon rim.
    const sunSigned = dot(N, L);
    // Start pre-dawn glow earlier while sun is still below horizon.
    const preDawn = smoothstep(-0.42, -0.03, sunSigned);
    const horizonPeak = max(abs(sunSigned.add(0.1).mul(1.25)).mul(-1.0).add(1.0), 0.0).pow(1.0);
    const horizonView = smoothstep(0.08, 0.92, rimBase);
    const horizonGlow = this.uAtmHorizonColor
      .mul(horizonPeak)
      .mul(horizonView)
      .mul(preDawn.mul(0.85).add(0.15))
      .mul(this.uAtmHorizonGlow);
    const thickness = smoothstep(0.02, 0.95, rimBase).mul(this.uAtmThickness).add(1.0);
    const edgeSoftCut = smoothstep(0.97, 1.0, rimBase);
    const farHaze = smoothstep(0.76, 0.98, rimBase).mul(0.12);

    const atm = uAtmColor
      .mul(rim.mul(sunTerm).add(softHaze).add(backscatter))
      .add(horizonGlow)
      .add(uAtmColor.mul(farHaze).mul(0.35))
      .mul(this.uAtmStrength)
      .mul(thickness);
    const baseOpacity = rim
      .mul(0.92)
      .add(softHaze.mul(0.62))
      .add(backscatter.mul(0.45))
      .add(horizonPeak.mul(horizonView).mul(this.uAtmHorizonGlow).mul(0.65));
    const atmOpacity = baseOpacity
      .mul(edgeSoftCut.mul(-0.35).add(1.0))
      .add(farHaze.mul(0.18));

    const atmMat = new MeshBasicNodeMaterial();
    (atmMat as any).colorNode = atm;
    (atmMat as any).opacityNode = atmOpacity.mul(this.uAtmStrength.mul(4.6));
    atmMat.transparent = true;
    atmMat.depthWrite = false;
    atmMat.blending = THREE.AdditiveBlending;
    atmMat.side = THREE.BackSide;

    const mesh = new THREE.Mesh(atmGeo, atmMat);
    mesh.renderOrder = 5;
    return mesh;
  }

  setSunWorldPosition(sunWorldPos: any) {
    this.uCloudSunWorldPos.value.copy(sunWorldPos);
    this.uAtmSunWorldPos.value.copy(sunWorldPos);
  }

  setCameraWorldPosition(cameraWorldPos: any) {
    this.uCloudCameraWorldPos.value.copy(cameraWorldPos);
    this.uAtmCameraWorldPos.value.copy(cameraWorldPos);
  }

  updateRadius(baseRadius: number) {
    this.cloudsMesh.geometry.dispose();
    this.atmosphereMesh.geometry.dispose();
    this.cloudsMesh.geometry = new THREE.SphereGeometry(
      baseRadius * 1.03,
      this.shellSegments,
      this.shellSegments,
    );
    this.atmosphereMesh.geometry = new THREE.SphereGeometry(
      baseRadius * 1.1,
      this.shellSegments,
      this.shellSegments,
    );
  }

  setLandingDetail(enabled: boolean) {
    const nextSegments = enabled ? 64 : 32;
    if (this.shellSegments === nextSegments) return;
    this.shellSegments = nextSegments;
    const cloudRadius = this.cloudsMesh.geometry.parameters.radius;
    const atmRadius = this.atmosphereMesh.geometry.parameters.radius;
    this.cloudsMesh.geometry.dispose();
    this.atmosphereMesh.geometry.dispose();
    this.cloudsMesh.geometry = new THREE.SphereGeometry(
      cloudRadius,
      this.shellSegments,
      this.shellSegments,
    );
    this.atmosphereMesh.geometry = new THREE.SphereGeometry(
      atmRadius,
      this.shellSegments,
      this.shellSegments,
    );
    this.cloudsMesh.visible = this.enableClouds && enabled;
    this.uCloudOpacity.value = this.enableClouds && enabled ? this.landingCloudOpacity : 0.0;
  }

  updateSpin(surfaceSpinAngle: number) {
    this.cloudSpinPivot.rotation.y = surfaceSpinAngle * 1.05;
    this.uCloudPhase.value = surfaceSpinAngle * 0.18;
  }

  updateVisualScale(scale: number) {
    this.cloudScale = Math.max(0.1, scale);
    this.root.scale.setScalar(this.cloudScale);
  }

  setCloudParams(patch: {
    opacity?: number;
    coverage?: number;
    softness?: number;
    scale?: number;
  }) {
    if (patch.opacity !== undefined) {
      this.uCloudOpacity.value = THREE.MathUtils.clamp(patch.opacity, 0.0, 1.0);
    }
    if (patch.coverage !== undefined) {
      this.uCloudCoverage.value = THREE.MathUtils.clamp(patch.coverage, 0.0, 1.0);
    }
    if (patch.softness !== undefined) {
      this.uCloudSoftness.value = THREE.MathUtils.clamp(patch.softness, 0.01, 0.4);
    }
    if (patch.scale !== undefined) {
      this.uCloudScale.value = THREE.MathUtils.clamp(patch.scale, 4.0, 80.0);
    }
  }

  setAtmosphereStrength(v: number) {
    this.uAtmStrength.value = THREE.MathUtils.clamp(v, 0.0, 0.8);
  }

  setLandingAtmosphereDetail(preset?: {
    rimPower?: number;
    sunPower?: number;
    backscatter?: number;
    thickness?: number;
    strength?: number;
    horizonGlow?: number;
  }) {
    this.uAtmRimPower.value = THREE.MathUtils.clamp(preset?.rimPower ?? 2.4, 0.5, 5.0);
    this.uAtmSunPower.value = THREE.MathUtils.clamp(preset?.sunPower ?? 0.95, 0.2, 4.0);
    this.uAtmBackscatter.value = THREE.MathUtils.clamp(preset?.backscatter ?? 0.22, 0.0, 1.5);
    this.uAtmThickness.value = THREE.MathUtils.clamp(preset?.thickness ?? 0.38, 0.0, 2.0);
    this.uAtmHorizonGlow.value = THREE.MathUtils.clamp(preset?.horizonGlow ?? 0.75, 0.0, 2.0);
    this.uAtmStrength.value = THREE.MathUtils.clamp(
      preset?.strength ?? this.uAtmStrength.value,
      0.0,
      0.8,
    );
  }
}
