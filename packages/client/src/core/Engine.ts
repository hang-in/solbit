import * as THREE from 'three';
import { PostProcessing, WebGPURenderer } from 'three/webgpu';
import { pass } from 'three/tsl';
import { ArcballControls } from 'three/addons/controls/ArcballControls.js';
import { bloom } from '../render/BloomNode.js';
import { computeFocusCameraPosition, computeFocusDistance } from './cameraMath.js';
import { ExposureController, type ExposureControllerParams } from '../render/ExposureController.js';

type TickFn = (dt: number, elapsed: number) => void;

export class Engine {
  private static inst: Engine | null = null;
  static async get(container: HTMLElement) {
    if (!Engine.inst) {
      Engine.inst = new Engine(container);
      await Engine.inst.init();
    }
    return Engine.inst;
  }

  private container: HTMLElement;
  private renderer: any;
  private scene: any;
  private camera: any;
  private controls: any;
  private followTarget: any = null;
  private raf = 0;
  private ticks: Set<TickFn> = new Set();
  private lastTime = performance.now();
  private startTime = this.lastTime;
  private timeScale = 100000;
  private sceneScale = 1;
  private followOffset: any = null;
  private animActive = false;
  private animStartTime = 0;
  private animDuration = 0;
  private animFromPos: any = null;
  private animFromTarget: any = null;
  private animToPos: any = null;
  private animToTarget: any = null;
  private postProcessing: any = null;
  private scenePassNode: any = null;
  private bloomNode: any = null;
  private bloomEnabled = true;
  private selectiveSunBloom = false;
  private bloomThreshold = 0.85;
  private bloomStrength = 1.35;
  private bloomRadius = 0.25;
  private selectiveSunThreshold = 2.2;
  private exposureController = new ExposureController();
  private backgroundLayer: number | null = null;
  private onResizeBound = () => this.resize();

  private constructor(container: HTMLElement) {
    this.container = container;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x000000);
    // Use sane default clipping planes to avoid depth precision collapse.
    this.camera = new THREE.PerspectiveCamera(60, 1, 0.1, 200000);
    this.camera.position.set(0, 0, 3 * 1.495978707e11);
    // WebGPU PostProcessing(Bloom) passes can fail when log-depth writes frag_depth
    // without depth-stencil attachment. Keep depth mode standard for stable PP chain.
    this.renderer = new WebGPURenderer({ antialias: true });
    (this.renderer as any).setClearColor?.(0x000000, 1);
  }

  private async init() {
    try {
      console.log('[Engine] init starting...');
      if ((this.renderer as any).init) {
        console.log('[Engine] calling renderer.init()...');
        await (this.renderer as any).init();
        console.log('[Engine] renderer.init() completed');
      }
      this.resize();
      this.container.appendChild(this.renderer.domElement);

      console.log('[Engine] ArcballControls imported, creating instance...');
      this.controls = new ArcballControls(this.camera, this.renderer.domElement, this.scene);
      this.controls.enabled = true;
      this.controls.enableAnimations = true;
      this.controls.setGizmosVisible?.(false);
      this.controls.minDistance = 0.05;
      this.controls.maxDistance = Number.POSITIVE_INFINITY;
      if (!this.controls.target) this.controls.target = new THREE.Vector3(0, 0, 0);
      const rawUpdate = this.controls.update?.bind(this.controls);
      this.controls.getDistance = this.controls.getDistance ?? (() => {
        const t = this.controls.target ?? new THREE.Vector3(0, 0, 0);
        return this.camera.position.distanceTo(t);
      });
      this.controls.getAzimuthalAngle = this.controls.getAzimuthalAngle ?? (() => {
        const t = this.controls.target ?? new THREE.Vector3(0, 0, 0);
        const off = this.camera.position.clone().sub(t);
        return Math.atan2(off.x, off.z);
      });
      this.controls.update = () => {
        const t = this.controls.target ?? new THREE.Vector3(0, 0, 0);
        const off = this.camera.position.clone().sub(t);
        const dist = off.length();
        const dMin = Number.isFinite(this.controls.minDistance) ? this.controls.minDistance : 0;
        const dMax = Number.isFinite(this.controls.maxDistance) ? this.controls.maxDistance : Number.POSITIVE_INFINITY;
        const clamped = THREE.MathUtils.clamp(dist, Math.max(1e-6, dMin), Math.max(dMin, dMax));
        if (Math.abs(clamped - dist) > 1e-6) {
          const dir = dist > 1e-6 ? off.multiplyScalar(1 / dist) : new THREE.Vector3(0, 0, 1);
          this.camera.position.copy(t.clone().add(dir.multiplyScalar(clamped)));
        }
        if (this.controls.setTarget) this.controls.setTarget(t.x, t.y, t.z);
        rawUpdate?.();
      };
      this.controls.update();

      console.log('[Engine] setupPostProcessing...');
      this.setupPostProcessing();
      console.log('[Engine] setupPostProcessing completed');

      window.addEventListener('resize', this.onResizeBound);
      console.log('[Engine] init fully completed');
    } catch (e) {
      console.error('[Engine] CRITICAL INIT ERROR:', e);
      throw e;
    }
  }

  add(object: any) {
    this.scene.add(object);
  }
  remove(object: any) {
    this.scene.remove(object);
  }
  onTick(fn: TickFn) {
    this.ticks.add(fn);
    return () => this.ticks.delete(fn);
  }
  setExposure(x: number) {
    this.exposureController.configure({ exposureCompEV: x });
  }
  setExposureParams(params: Partial<ExposureControllerParams>) {
    this.exposureController.configure(params);
  }
  setExposureMeteringSamples(lumaSamples: number[], maskWeights?: number[]) {
    this.exposureController.setMeteringSamples(lumaSamples, maskWeights);
  }
  getExposureStats() {
    return this.exposureController.getStats();
  }
  getTimeScale() { return this.timeScale; }
  setTimeScale(x: number) { this.timeScale = x; }
  getSceneScale() { return this.sceneScale; }
  setSceneScale(x: number) {
    this.sceneScale = x;
    if (this.followTarget) {
      const targetPos = this.followTarget.position.clone();
      this.followOffset = (this.camera as any).position.clone().sub(targetPos);
    }
  }
  getFollowTarget() { return this.followTarget; }

  private resize() {
    const w = this.container.clientWidth || 1;
    const h = this.container.clientHeight || 1;
    const coarse =
      typeof window !== 'undefined'
        ? window.matchMedia?.('(pointer: coarse)')?.matches ?? false
        : false;
    const dprCap = coarse ? 1.25 : 2;
    this.renderer.setPixelRatio?.(Math.min(window.devicePixelRatio || 1, dprCap));
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (this.postProcessing) this.postProcessing.needsUpdate = true;
  }

  private setupPostProcessing() {
    this.scenePassNode = pass(this.scene, this.camera);
    this.bloomNode = bloom(
      this.scenePassNode,
      this.bloomStrength,
      this.bloomRadius,
      this.selectiveSunBloom ? Math.max(this.bloomThreshold, this.selectiveSunThreshold) : this.bloomThreshold
    );
    const outputNode = this.buildPostProcessingOutputNode();
    this.postProcessing = new (PostProcessing as any)(this.renderer, outputNode);
    this.postProcessing.needsUpdate = true;
  }

  private buildPostProcessingOutputNode() {
    if (!this.scenePassNode) return null;
    return this.bloomEnabled
      ? this.scenePassNode.add(this.bloomNode)
      : this.scenePassNode;
  }

  start() {
    const loop = (t: number) => {
      const dt = t - this.lastTime;
      const elapsed = t - this.startTime;
      this.lastTime = t;
      for (const fn of this.ticks) fn(dt, elapsed);
      if (this.animActive) {
        const k = Math.min(1, (t - this.animStartTime) / this.animDuration);
        const kk = 1 - Math.pow(1 - k, 3);
        (this.camera as any).position.lerpVectors(this.animFromPos, this.animToPos, kk);
        if (this.controls) {
          const tmp = this.animFromTarget.clone().lerp(this.animToTarget, kk);
          this.controls.target.copy(tmp);
        }
        if (k >= 1) {
          this.animActive = false;
          // 애니메이션 종료 후, 이후 프레임에선 동적 거리 유지 로직이 적용됨
        }
      } else if (this.followTarget && this.controls) {
        const prevTarget = this.controls.target.clone();
        const target = this.followTarget.position.clone();
        const dir = (this.camera as any).position.clone().sub(prevTarget);
        const dist = Math.max(1e-6, dir.length());
        const dirN = dist > 0 ? dir.normalize() : new (THREE as any).Vector3(0, 0, 1);
        const newPos = target.clone().add(dirN.multiplyScalar(dist));
        (this.camera as any).position.copy(newPos);
        this.controls.target.copy(target);
      }
      if (this.controls?.enabled) this.controls.update();
      this.exposureController.update(Math.max(0, dt) / 1000);
      (this.renderer as any).toneMappingExposure = this.exposureController.getExposureMultiplier();
      if (this.backgroundLayer !== null) {
        const prevMask = this.camera.layers.mask;
        const prevAutoClear = this.renderer.autoClear;
        this.camera.layers.disable(this.backgroundLayer);
        if (this.postProcessing) this.postProcessing.render();
        else this.renderer.render(this.scene, this.camera);
        this.renderer.autoClear = false;
        this.camera.layers.set(this.backgroundLayer);
        this.renderer.render(this.scene, this.camera);
        this.renderer.autoClear = prevAutoClear;
        this.camera.layers.mask = prevMask;
      } else {
        if (this.postProcessing) this.postProcessing.render();
        else this.renderer.render(this.scene, this.camera);
      }
      this.raf = requestAnimationFrame(loop);
    };
    this.lastTime = performance.now();
    this.startTime = this.lastTime;
    this.raf = requestAnimationFrame(loop);
  }
  stop() {
    cancelAnimationFrame(this.raf);
  }

  getScene() { return this.scene; }
  getCamera() { return this.camera; }
  getRenderer() { return this.renderer; }
  getControls() { return this.controls; }
  isCameraAnimating() { return this.animActive; }
  setBloomParams(params: {
    enabled?: boolean;
    strength?: number;
    radius?: number;
    threshold?: number;
    selectiveSunBloom?: boolean;
    selectiveSunThreshold?: number;
  }) {
    if (params.enabled !== undefined) this.bloomEnabled = Boolean(params.enabled);
    if (params.strength !== undefined) this.bloomStrength = Math.max(0, params.strength);
    if (params.radius !== undefined) this.bloomRadius = Math.max(0, params.radius);
    if (params.threshold !== undefined) this.bloomThreshold = Math.max(0, params.threshold);
    if (params.selectiveSunBloom !== undefined) this.selectiveSunBloom = Boolean(params.selectiveSunBloom);
    if (params.selectiveSunThreshold !== undefined) this.selectiveSunThreshold = Math.max(0, params.selectiveSunThreshold);
    if (!this.postProcessing || !this.bloomNode || !this.scenePassNode) return;
    this.bloomNode.strength.value = this.bloomStrength;
    this.bloomNode.radius.value = this.bloomRadius;
    this.bloomNode.threshold.value = this.selectiveSunBloom
      ? Math.max(this.bloomThreshold, this.selectiveSunThreshold)
      : this.bloomThreshold;
    this.postProcessing.outputNode = this.buildPostProcessingOutputNode();
    this.postProcessing.needsUpdate = true;
  }
  setBackgroundLayer(layer: number | null) {
    if (layer === null || layer === undefined) {
      this.backgroundLayer = null;
      return;
    }
    this.backgroundLayer = Math.max(0, Math.min(30, Math.floor(layer)));
  }

  focusOn(pos: any, distance: number) {
    const p = new (THREE as any).Vector3(pos.x, pos.y, pos.z);
    const camPos = (this.camera as any).position;
    const next = computeFocusCameraPosition(
      { x: p.x, y: p.y, z: p.z },
      { x: camPos.x, y: camPos.y, z: camPos.z },
      distance
    );
    const newPos = new (THREE as any).Vector3(next.x, next.y, next.z);
    (this.camera as any).position.copy(newPos);
    if (this.controls) {
      this.controls.target.copy(p);
      this.controls.update();
    }
  }
  focusOnSphere(pos: any, radius: number, fillFraction = 0.6) {
    const fov = (this.camera as any).fov ?? 60;
    const aspect = (this.camera as any).aspect ?? 1;
    const d = computeFocusDistance(fov, radius, fillFraction, aspect);
    this.focusOn(pos, d);
  }
  focusOnSphereAnimated(pos: any, radius: number, fillFraction = 0.6, durationMs = 800) {
    const fov = (this.camera as any).fov ?? 60;
    const aspect = (this.camera as any).aspect ?? 1;
    const d = computeFocusDistance(fov, radius, fillFraction, aspect);
    const p = new (THREE as any).Vector3(pos.x, pos.y, pos.z);
    const camPos = (this.camera as any).position.clone();
    const next = computeFocusCameraPosition(
      { x: p.x, y: p.y, z: p.z },
      { x: camPos.x, y: camPos.y, z: camPos.z },
      d
    );
    const newPos = new (THREE as any).Vector3(next.x, next.y, next.z);
    this.animActive = true;
    this.animStartTime = performance.now();
    this.animDuration = Math.max(1, durationMs);
    this.animFromPos = camPos.clone();
    this.animFromTarget = this.controls ? this.controls.target.clone() : p.clone();
    this.animToPos = newPos.clone();
    this.animToTarget = p.clone();
  }
  animateCameraTo(pos: any, target: any, durationMs = 700) {
    const camPos = (this.camera as any).position.clone();
    const nextPos = new (THREE as any).Vector3(pos.x, pos.y, pos.z);
    const nextTarget = new (THREE as any).Vector3(target.x, target.y, target.z);
    this.animActive = true;
    this.animStartTime = performance.now();
    this.animDuration = Math.max(1, durationMs);
    this.animFromPos = camPos.clone();
    this.animFromTarget = this.controls ? this.controls.target.clone() : nextTarget.clone();
    this.animToPos = nextPos.clone();
    this.animToTarget = nextTarget.clone();
  }
  setFollowTarget(obj: any) {
    this.followTarget = obj;
    if (obj) {
      this.followOffset = (this.camera as any).position.clone().sub(obj.position.clone());
    } else {
      this.followOffset = null;
    }
  }

  dispose() {
    this.stop();
    window.removeEventListener('resize', this.onResizeBound);
    this.controls?.dispose?.();
    this.postProcessing?.dispose?.();
    this.renderer?.dispose?.();
    if (this.renderer?.domElement?.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
