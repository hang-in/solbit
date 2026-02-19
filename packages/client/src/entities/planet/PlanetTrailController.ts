import * as THREE from 'three';
import { LineBasicNodeMaterial } from 'three/webgpu';
import { attribute, vec3 } from 'three/tsl';

export class PlanetTrailController {
  private enabled = false;
  private geom: any = null;
  private line: any = null;
  private positions: Float32Array | null = null;
  private alpha: Float32Array | null = null;
  private max = 0;
  private count = 0;
  private color = 0xffffff;
  private opacity = 0.6;

  get isEnabled() {
    return this.enabled;
  }

  enable(scene: any, maxPoints = 256, color?: number, opacity = 0.6) {
    if (this.enabled) return;
    this.enabled = true;
    this.max = maxPoints;
    this.color = color ?? this.color;
    this.opacity = opacity;
    this.positions = new Float32Array(maxPoints * 3);
    this.alpha = new Float32Array(maxPoints);
    this.geom = new THREE.BufferGeometry();
    const posAttr = new THREE.BufferAttribute(this.positions, 3);
    posAttr.setUsage((THREE as any).DynamicDrawUsage ?? 35048);
    this.geom.setAttribute('position', posAttr);
    const alphaAttr = new THREE.BufferAttribute(this.alpha, 1);
    alphaAttr.setUsage((THREE as any).DynamicDrawUsage ?? 35048);
    this.geom.setAttribute('trailAlpha', alphaAttr);
    this.geom.setIndex(null);
    this.geom.setDrawRange(0, 0);
    const c = new THREE.Color(this.color);
    const mat = new LineBasicNodeMaterial({
      transparent: true,
      opacity: THREE.MathUtils.clamp(this.opacity, 0.45, 0.95),
      depthWrite: false,
      blending: THREE.AdditiveBlending
    } as any);
    (mat as any).colorNode = vec3(
      Math.max(0.18, c.r * 0.78),
      Math.max(0.18, c.g * 0.78),
      Math.max(0.18, c.b * 0.78)
    );
    (mat as any).opacityNode = attribute('trailAlpha', 'float');
    this.line = new THREE.Line(this.geom, mat);
    this.line.frustumCulled = false;
    this.line.visible = false;
    scene.add(this.line);
    this.count = 0;
  }

  disable(scene: any) {
    if (!this.enabled) return;
    scene.remove(this.line);
    this.geom.dispose();
    this.line.material?.dispose?.();
    this.enabled = false;
    this.positions = null;
    this.alpha = null;
    this.geom = null;
    this.line = null;
    this.count = 0;
  }

  setLength(scene: any, maxPoints: number) {
    const nextMax = Math.max(32, Math.floor(maxPoints));
    if (!this.enabled) {
      this.max = nextMax;
      return;
    }
    this.disable(scene);
    this.enable(scene, nextMax, this.color, this.opacity);
  }

  reset() {
    if (!this.enabled || !this.positions || !this.alpha || !this.geom) return;
    this.positions.fill(0);
    this.alpha.fill(0);
    this.count = 0;
    this.geom.setDrawRange(0, 0);
    if (this.line) this.line.visible = false;
    (this.geom.attributes as any).trailAlpha.needsUpdate = true;
    (this.geom.attributes as any).position.needsUpdate = true;
  }

  setRenderOffset(offset: any) {
    if (!this.line) return;
    this.line.position.copy(offset);
  }

  update(point: any) {
    if (!this.positions || !this.alpha || !this.geom) return;
    const n = this.count;
    if (n < this.max) this.count++;
    else {
      this.positions.copyWithin(0, 3, this.max * 3);
      this.alpha.copyWithin(0, 1, this.max);
    }
    const idx = Math.min(n, this.max - 1) * 3;
    this.positions[idx] = point.x;
    this.positions[idx + 1] = point.y;
    this.positions[idx + 2] = point.z;
    const drawCount = Math.min(this.count, this.max);
    for (let i = 0; i < drawCount; i++) {
      const t = drawCount > 1 ? i / (drawCount - 1) : 1;
      const base = Math.pow(t, 1.2);
      const headTaper = 1 - 0.55 * THREE.MathUtils.smoothstep(t, 0.88, 1.0);
      const targetAlpha = THREE.MathUtils.clamp(base * headTaper, 0.06, 0.82);
      // Smooth alpha updates to avoid frame-to-frame luminance shimmer in additive trails.
      this.alpha[i] = THREE.MathUtils.lerp(this.alpha[i] ?? targetAlpha, targetAlpha, 0.25);
    }
    this.geom.setDrawRange(0, drawCount);
    if (this.line) this.line.visible = drawCount >= 2;
    (this.geom.attributes as any).trailAlpha.needsUpdate = true;
    (this.geom.attributes as any).position.needsUpdate = true;
  }
}
