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
  private cloudScale = 1;

  constructor(baseRadius: number, resolveTexture: TextureResolver) {
    this.root = new THREE.Object3D();
    this.cloudSpinPivot = new THREE.Object3D();
    this.root.add(this.cloudSpinPivot);

    this.uCloudSunWorldPos = uniform(new THREE.Vector3(0, 0, 0));
    this.uCloudCameraWorldPos = uniform(new THREE.Vector3(0, 0, 1));
    this.uCloudPhase = uniform(0.0);
    this.uAtmSunWorldPos = uniform(new THREE.Vector3(0, 0, 0));
    this.uAtmCameraWorldPos = uniform(new THREE.Vector3(0, 0, 1));

    this.cloudsMesh = this.createCloudShell(baseRadius, resolveTexture);
    this.atmosphereMesh = this.createAtmosphereShell(baseRadius);
    this.cloudsMesh.visible = false;
    this.cloudSpinPivot.add(this.cloudsMesh);
    this.root.add(this.atmosphereMesh);
  }

  private createCloudShell(baseRadius: number, _resolveTexture: TextureResolver) {
    const cloudGeo = new THREE.SphereGeometry(baseRadius * 1.03, 32, 32);
    this.uCloudOpacity = uniform(0.0);
    this.uCloudCoverage = uniform(0.7);
    this.uCloudSoftness = uniform(0.05);
    this.uCloudScale = uniform(29.0);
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

    const localCoverage = this.uCloudCoverage.add(coarse.sub(0.5).mul(0.24));
    const localSoftness = this.uCloudSoftness.add(detail.sub(0.5).mul(0.05));
    const maskLarge = smoothstep(
      localCoverage.sub(localSoftness),
      localCoverage.add(localSoftness),
      coarse
    );
    const cloudMask = maskLarge.mul(0.9);

    const N = normalWorld.normalize();
    const L = this.uCloudSunWorldPos.sub(positionWorld).normalize();
    const V = this.uCloudCameraWorldPos.sub(positionWorld).normalize();
    const ndotl = max(dot(N, L), 0.0);
    const ndotv = max(dot(N, V), 0.0);
    const rim = ndotv.mul(-1.0).add(1.0).pow(2.2);
    const forwardScatter = max(dot(V, L), 0.0).pow(4.0).mul(0.22);
    const thicknessShade = cloudMask.mul(0.28).add(0.72);
    const lightTerm = ndotl.mul(0.78).add(0.18).add(rim.mul(0.22)).add(forwardScatter);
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

  private createAtmosphereShell(baseRadius: number) {
    const atmGeo = new THREE.SphereGeometry(baseRadius * 1.1, 32, 32);
    const uAtmColor = uniform(new THREE.Color(0x5f9fff));
    const uRimPower = uniform(2.0);
    const uSunPower = uniform(0.9);
    this.uAtmStrength = uniform(0.02);

    const N = normalWorld.normalize();
    const V = this.uAtmCameraWorldPos.sub(positionWorld).normalize();
    const L = this.uAtmSunWorldPos.sub(positionWorld).normalize();
    const ndotv = max(dot(N, V), 0.0);
    const rimBase = ndotv.mul(-1.0).add(1.0);
    const rim = rimBase.pow(uRimPower);
    const softHaze = smoothstep(0.0, 0.7, rimBase).mul(0.35);
    const sun = max(dot(N, L), 0.0);
    const sunTerm = sun.pow(uSunPower);
    const atm = uAtmColor.mul(rim.mul(sunTerm).add(softHaze).mul(this.uAtmStrength));

    const atmMat = new MeshBasicNodeMaterial();
    (atmMat as any).colorNode = atm;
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
    this.cloudsMesh.geometry = new THREE.SphereGeometry(baseRadius * 1.03, 32, 32);
    this.atmosphereMesh.geometry = new THREE.SphereGeometry(baseRadius * 1.1, 32, 32);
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
}
