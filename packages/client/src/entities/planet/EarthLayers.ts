import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import {
  dot,
  max,
  normalWorld,
  positionWorld,
  texture,
  uniform,
  uv,
  vec3
} from 'three/tsl';

type TextureResolver = (path: string) => any;

export class EarthLayers {
  root: any;
  private cloudSpinPivot: any;
  private cloudsMesh: any;
  private atmosphereMesh: any;
  private uCloudSunWorldPos: any;
  private uAtmSunWorldPos: any;
  private uAtmCameraWorldPos: any;
  private cloudScale = 1;

  constructor(baseRadius: number, resolveTexture: TextureResolver) {
    this.root = new THREE.Object3D();
    this.cloudSpinPivot = new THREE.Object3D();
    this.root.add(this.cloudSpinPivot);

    this.uCloudSunWorldPos = uniform(new THREE.Vector3(0, 0, 0));
    this.uAtmSunWorldPos = uniform(new THREE.Vector3(0, 0, 0));
    this.uAtmCameraWorldPos = uniform(new THREE.Vector3(0, 0, 1));

    this.cloudsMesh = this.createCloudShell(baseRadius, resolveTexture);
    this.atmosphereMesh = this.createAtmosphereShell(baseRadius);
    this.cloudSpinPivot.add(this.cloudsMesh);
    this.root.add(this.atmosphereMesh);
  }

  private createCloudShell(baseRadius: number, resolveTexture: TextureResolver) {
    const cloudGeo = new THREE.SphereGeometry(baseRadius * 1.018, 32, 32);
    const cloudTexPath = '/textures/planets/earth/clouds.png';
    let cloudTex: any = null;
    try {
      cloudTex = resolveTexture(cloudTexPath);
    } catch {
      cloudTex = null;
    }

    const uCloudOpacity = uniform(0.46);
    const sample = cloudTex ? texture(cloudTex, uv()) : null;
    const cloudRgb = sample ? sample.rgb : vec3(0.95, 0.97, 1.0);
    const cloudAlpha = sample ? sample.a : uniform(0.42);
    const N = normalWorld.normalize();
    const L = this.uCloudSunWorldPos.sub(positionWorld).normalize();
    const ndotl = max(dot(N, L), 0.0);
    const litCloud = cloudRgb.mul(ndotl.mul(0.9).add(0.15));

    const cloudMat = new MeshBasicNodeMaterial();
    (cloudMat as any).colorNode = litCloud;
    (cloudMat as any).opacityNode = cloudAlpha.mul(uCloudOpacity);
    cloudMat.transparent = true;
    cloudMat.depthWrite = false;
    cloudMat.side = THREE.DoubleSide;

    const mesh = new THREE.Mesh(cloudGeo, cloudMat);
    mesh.renderOrder = 6;
    return mesh;
  }

  private createAtmosphereShell(baseRadius: number) {
    const atmGeo = new THREE.SphereGeometry(baseRadius * 1.045, 32, 32);
    const uAtmColor = uniform(new THREE.Color(0x5f9fff));
    const uRimPower = uniform(3.6);
    const uSunPower = uniform(1.2);
    const uStrength = uniform(0.16);

    const N = normalWorld.normalize();
    const V = this.uAtmCameraWorldPos.sub(positionWorld).normalize();
    const L = this.uAtmSunWorldPos.sub(positionWorld).normalize();
    const ndotv = max(dot(N, V), 0.0);
    const rim = ndotv.mul(-1.0).add(1.0).pow(uRimPower);
    const sun = max(dot(N, L), 0.0);
    const sunTerm = sun.pow(uSunPower);
    const atm = uAtmColor.mul(rim.mul(sunTerm).mul(uStrength));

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
    this.uAtmCameraWorldPos.value.copy(cameraWorldPos);
  }

  updateRadius(baseRadius: number) {
    this.cloudsMesh.geometry.dispose();
    this.atmosphereMesh.geometry.dispose();
    this.cloudsMesh.geometry = new THREE.SphereGeometry(baseRadius * 1.018, 32, 32);
    this.atmosphereMesh.geometry = new THREE.SphereGeometry(baseRadius * 1.045, 32, 32);
  }

  updateSpin(surfaceSpinAngle: number) {
    this.cloudSpinPivot.rotation.y = surfaceSpinAngle * 1.05;
  }

  updateVisualScale(scale: number) {
    this.cloudScale = Math.max(0.1, scale);
    this.root.scale.setScalar(this.cloudScale);
  }
}
