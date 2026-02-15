import * as THREE from 'three';
import { LineBasicNodeMaterial } from 'three/webgpu';
import { attribute, vec3 } from 'three/tsl';
import { PlanetElements, getOrbitPosition, EPOCH_MS } from '@solbit/shared';
import { scaleOrbitPositionLog } from './scale.js';
import { shrinkWorldUnits } from '../config/cinematic.js';

export class Planet {
  root: any;
  mesh: any;
  private material: any;
  private baseColorVec: any;
  elements: PlanetElements;
  sceneScale: number;
  name: string;
  radiusMeters: number;
  radius: number;
  private sizeMultiplier = 1;
  private sizeCompressionPower = 0.5;
  private logScaleFactor = 1;
  private lastSizeMultiplier = -1;
  private lastSizePower = -1;
  private orbitSpeedX = 1;
  private rotationMult = 1;
  private trailEnabled = false;
  private trailGeom: any;
  private trailLine: any;
  private trailPositions: Float32Array | null = null;
  private trailAlpha: Float32Array | null = null;
  private trailMax = 0;
  private trailCount = 0;
  private trailColor = 0xffffff;
  private trailOpacity = 0.6;
  private orbitVisibilityBoost = 8;
  private trailCurvature = 0.45;
  private perspectiveContrast = 0.25;
  private baseColor = 0xffffff;
  private currentVisualScale = 1;
  private bloomIsolation = false;

  constructor(name: string, elements: PlanetElements, radiusMeters: number, color: number, sceneScale = 1) {
    this.name = name;
    this.elements = elements;
    this.sceneScale = sceneScale;
    this.radiusMeters = radiusMeters;
    this.baseColor = color;
    this.baseColorVec = new THREE.Color(color);
    this.radius = Math.sqrt(radiusMeters) * 1;
    const geo = new THREE.SphereGeometry(this.radius, 32, 32);
    this.material = new THREE.MeshStandardMaterial({
      color,
      emissive: new THREE.Color(color),
      emissiveIntensity: 1.25,
      roughness: 1,
      metalness: 0
    });
    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.name = name;
    this.mesh.userData.planet = this;
    this.root = new THREE.Object3D();
    this.root.add(this.mesh);
    this.applyAxialTilt();
  }

  private applyAxialTilt() {
    const tiltRad = THREE.MathUtils.degToRad(this.elements.axialTilt ?? 0);
    this.mesh.rotation.z = tiltRad;
  }

  private ensureRadius() {
    const targetRadius = shrinkWorldUnits(Math.pow(this.radiusMeters, this.sizeCompressionPower) * this.sizeMultiplier);
    if (
      this.lastSizeMultiplier !== this.sizeMultiplier ||
      this.lastSizePower !== this.sizeCompressionPower ||
      Math.abs(targetRadius - this.radius) > 1e-9
    ) {
      this.radius = targetRadius;
      this.mesh.geometry.dispose();
      this.mesh.geometry = new THREE.SphereGeometry(this.radius, 32, 32);
      this.lastSizeMultiplier = this.sizeMultiplier;
      this.lastSizePower = this.sizeCompressionPower;
    }
  }

  updateAtTime(
    epochMs: number,
    sunPos: any,
    opts?: {
      logScale?: number;
      sizeMult?: number;
      orbitSpeedX?: number;
      orbitProfileBoost?: number;
      orbitDistanceMultiplier?: number;
      rotationMult?: number;
      sizePower?: number;
      orbitVisibilityBoost?: number;
      trailCurvature?: number;
      trailSunWeight?: number;
      trailOrbitBoost?: number;
      perspectiveContrast?: number;
      perspectiveBaseScale?: number;
    }
  ) {
    if (opts) {
      if (opts.logScale !== undefined) this.logScaleFactor = opts.logScale;
      if (opts.sizeMult !== undefined) this.sizeMultiplier = opts.sizeMult;
      if (opts.sizePower !== undefined) this.sizeCompressionPower = THREE.MathUtils.clamp(opts.sizePower, 0.2, 0.75);
      if (opts.orbitSpeedX !== undefined) this.orbitSpeedX = opts.orbitSpeedX;
      if (opts.rotationMult !== undefined) this.rotationMult = opts.rotationMult;
      if (opts.orbitVisibilityBoost !== undefined) this.orbitVisibilityBoost = Math.max(0.1, opts.orbitVisibilityBoost);
      if (opts.trailCurvature !== undefined) this.trailCurvature = THREE.MathUtils.clamp(opts.trailCurvature, 0, 1);
      if (opts.perspectiveContrast !== undefined) this.perspectiveContrast = Math.max(0, opts.perspectiveContrast);
    }
    this.ensureRadius();
    const orbitProfileBoost = Math.max(0, opts?.orbitProfileBoost ?? 1);
    const orbitDistanceMultiplier = Math.max(0.1, opts?.orbitDistanceMultiplier ?? 1);
    const effMs = EPOCH_MS + (epochMs - EPOCH_MS) * this.orbitSpeedX * this.orbitVisibilityBoost * orbitProfileBoost;
    const p = getOrbitPosition(this.elements, effMs);
    const scaledPos = scaleOrbitPositionLog(p, this.logScaleFactor);
    const scaled = new THREE.Vector3(scaledPos.x, scaledPos.y, scaledPos.z).multiplyScalar(orbitDistanceMultiplier);
    this.root.position.copy(sunPos).add(scaled);
    this.applyPerspectiveContrast(
      opts?.perspectiveBaseScale,
      opts?.perspectiveContrast
    );

    const periodH = Math.abs(this.elements.rotationPeriod ?? 0);
    if (periodH > 0) {
      const angle = (epochMs * 2 * Math.PI) / (periodH * 3600 * 1000) * this.rotationMult * Math.sign(this.elements.rotationPeriod ?? 1);
      this.mesh.rotation.y = angle;
    }
    if (this.trailEnabled) {
      const trailPoint = this.root.position.clone();
      this.updateTrail(trailPoint);
    }
  }

  setSceneScale(scale: number) {
    this.sceneScale = scale;
    // sceneScale는 현재 비선형 거리/크기엔 직접 사용하지 않지만, 향후 드리프트/보조 스케일에 활용 가능
  }
  setRadiusMeters(radiusMeters: number) {
    this.radiusMeters = Math.max(1, radiusMeters);
    this.ensureRadius();
  }

  setCinematicParams(logScale: number, sizeMult: number, orbitSpeedX: number, rotationMult: number, sizePower = 0.5) {
    this.logScaleFactor = logScale;
    this.sizeMultiplier = sizeMult;
    this.orbitSpeedX = orbitSpeedX;
    this.rotationMult = rotationMult;
    this.sizeCompressionPower = THREE.MathUtils.clamp(sizePower, 0.2, 0.75);
    this.ensureRadius();
  }
  setBloomIsolation(enabled: boolean) {
    this.bloomIsolation = Boolean(enabled);
  }

  getRenderRadius() { return this.radius; }

  enableTrail(scene: any, maxPoints = 256, color?: number, opacity = 0.6) {
    if (this.trailEnabled) return;
    this.trailEnabled = true;
    this.trailMax = maxPoints;
    this.trailColor = color ?? this.baseColor;
    this.trailOpacity = opacity;
    this.trailPositions = new Float32Array(maxPoints * 3);
    this.trailAlpha = new Float32Array(maxPoints);
    this.trailGeom = new THREE.BufferGeometry();
    const posAttr = new THREE.BufferAttribute(this.trailPositions, 3);
    posAttr.setUsage((THREE as any).DynamicDrawUsage ?? 35048);
    this.trailGeom.setAttribute('position', posAttr);
    const alphaAttr = new THREE.BufferAttribute(this.trailAlpha, 1);
    alphaAttr.setUsage((THREE as any).DynamicDrawUsage ?? 35048);
    this.trailGeom.setAttribute('trailAlpha', alphaAttr);
    this.trailGeom.setIndex(null);
    this.trailGeom.setDrawRange(0, 0);
    const c = new THREE.Color(this.trailColor);
    const mat = new LineBasicNodeMaterial({
      transparent: true,
      opacity: THREE.MathUtils.clamp(this.trailOpacity, 0.45, 0.95),
      depthWrite: false,
      blending: THREE.AdditiveBlending
    } as any);
    (mat as any).colorNode = vec3(
      Math.max(0.18, c.r * 0.78),
      Math.max(0.18, c.g * 0.78),
      Math.max(0.18, c.b * 0.78)
    );
    (mat as any).opacityNode = attribute('trailAlpha', 'float');
    this.trailLine = new THREE.Line(this.trailGeom, mat);
    this.trailLine.frustumCulled = false;
    scene.add(this.trailLine);
    this.trailCount = 0;
  }

  disableTrail(scene: any) {
    if (!this.trailEnabled) return;
    scene.remove(this.trailLine);
    this.trailGeom.dispose();
    (this.trailLine.material as any).dispose?.();
    this.trailEnabled = false;
    this.trailPositions = null as any;
    this.trailAlpha = null as any;
    this.trailGeom = null;
    this.trailLine = null;
    this.trailCount = 0;
  }

  setTrailLength(scene: any, maxPoints: number) {
    const nextMax = Math.max(32, Math.floor(maxPoints));
    if (!this.trailEnabled) {
      this.trailMax = nextMax;
      return;
    }
    this.disableTrail(scene);
    this.enableTrail(scene, nextMax, this.trailColor, this.trailOpacity);
  }

  private updateTrail(point: any) {
    if (!this.trailPositions || !this.trailAlpha || !this.trailGeom) return;
    const n = this.trailCount;
    // Shift older points
    if (n < this.trailMax) {
      this.trailCount++;
    } else {
      this.trailPositions.copyWithin(0, 3, this.trailMax * 3);
      this.trailAlpha.copyWithin(0, 1, this.trailMax);
    }
    const idx = Math.min(n, this.trailMax - 1) * 3;
    this.trailPositions[idx] = point.x;
    this.trailPositions[idx + 1] = point.y;
    this.trailPositions[idx + 2] = point.z;
    const drawCount = Math.min(this.trailCount, this.trailMax);
    for (let i = 0; i < drawCount; i++) {
      const t = drawCount > 1 ? i / (drawCount - 1) : 1;
      const base = Math.pow(t, 1.2);
      const headTaper = 1 - 0.55 * THREE.MathUtils.smoothstep(t, 0.88, 1.0);
      this.trailAlpha[i] = THREE.MathUtils.clamp(base * headTaper, 0.06, 0.82);
    }
    this.trailGeom.setDrawRange(0, drawCount);
    (this.trailGeom.attributes as any).trailAlpha.needsUpdate = true;
    (this.trailGeom.attributes as any).position.needsUpdate = true;
  }

  private applyPerspectiveContrast(
    perspectiveBaseScale = 1,
    perspectiveContrast = this.perspectiveContrast
  ) {
    const targetScale = Math.pow(
      Math.max(perspectiveBaseScale, 1e-6),
      Math.max(0.1, perspectiveContrast)
    );
    this.currentVisualScale = targetScale;
    this.mesh.scale.setScalar(THREE.MathUtils.clamp(this.currentVisualScale, 0.55, 2500));
    if (this.material) {
      // "sun only bloom" mode: keep planets visible but below bloom threshold.
      const baseColorScale = this.bloomIsolation ? 0.32 : 0.9;
      this.material.color.copy(this.baseColorVec).multiplyScalar(baseColorScale);
      if ((this.material as any).emissive) {
        if (this.bloomIsolation) {
          (this.material as any).emissive.setRGB(0, 0, 0);
        } else {
          (this.material as any).emissive.copy(this.baseColorVec);
        }
      }
      if ((this.material as any).emissiveIntensity !== undefined) {
        (this.material as any).emissiveIntensity = this.bloomIsolation ? 0.0 : 1.35;
      }
    }
  }
}
