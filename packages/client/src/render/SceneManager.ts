import * as THREE from 'three';
import { MeshStandardNodeMaterial, WebGPURenderer } from 'three/webgpu';
import { uniform, vec3 } from 'three/tsl';
import { Pane } from 'tweakpane';
import { Post } from './Post.js';

export class SceneManager {
  private container: HTMLElement;
  private renderer: any;
  private scene: any;
  private camera: any;
  private controls: any;
  private sun: any;
  private pane: any;
  private glowIntensity = uniform(1.0);
  private exposure = 1.0;
  private post: Post;
  private syncedTime = Date.now();
  private latencyMs = 0;
  private raf = 0;

  constructor(container: HTMLElement) {
    this.container = container;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x000000);

    this.renderer = new WebGPURenderer({ antialias: true, logarithmicDepthBuffer: true });
    this.renderer.toneMappingExposure = this.exposure;
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    container.appendChild(this.renderer.domElement);
    this.post = new Post(this.renderer);

    this.camera = new THREE.PerspectiveCamera(60, container.clientWidth / container.clientHeight, 0.1, 1e16);
    this.camera.position.set(0, 0, 3 * 1.495978707e11);

    // controls will be loaded in init()

    const sunMat = new MeshStandardNodeMaterial();
    sunMat.colorNode = vec3(1.0, 0.9, 0.6);
    sunMat.emissiveNode = vec3(1.0, 0.85, 0.5).mul(this.glowIntensity);

    this.sun = new THREE.Mesh(new THREE.SphereGeometry(6.9634e8, 64, 64), sunMat);
    this.scene.add(this.sun);

    this.pane = new Pane({ title: 'solbit' });
    const postFolder = (this.pane as any).addFolder({ title: 'post' }) as any;
    const postParams = { exposure: this.exposure };
    postFolder.addBinding(postParams, 'exposure', { min: 0.1, max: 5, step: 0.01 }).on('change', (ev: any) => {
      this.exposure = ev.value;
      this.post.setExposure(this.exposure);
    });
    const sunFolder = (this.pane as any).addFolder({ title: 'sun' }) as any;
    const sunParams = { glow: 1.0 };
    sunFolder.addBinding(sunParams, 'glow', { min: 0, max: 5, step: 0.01 }).on('change', (ev: any) => {
      this.glowIntensity.value = ev.value;
    });

    window.addEventListener('resize', () => this.onResize());
  }
  async init() {
    const mod: any = await import('three/addons/controls/OrbitControls.js');
    this.controls = new mod.OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
  }

  setSyncedTime(t: number, latencyMs: number) {
    this.syncedTime = t;
    this.latencyMs = latencyMs;
  }

  private onResize() {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  private update(dt: number) {
    this.camera.lookAt(0, 0, 0);
    this.controls.update();
  }

  start() {
    const loop = (t: number) => {
      this.update(t);
      this.renderer.render(this.scene, this.camera);
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  stop() {
    cancelAnimationFrame(this.raf);
  }
}
