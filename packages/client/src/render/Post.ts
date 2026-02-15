import { WebGPURenderer } from 'three/webgpu';

export class Post {
  private renderer: any;
  private exposure = 1.0;

  constructor(renderer: any) {
    this.renderer = renderer;
  }

  setExposure(x: number) {
    this.exposure = x;
    this.renderer.toneMappingExposure = x;
  }

  enableBloom(_enabled: boolean) {}
}
