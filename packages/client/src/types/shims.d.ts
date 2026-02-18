declare module 'three/webgpu' {
  export * from 'three';
  export const WebGPURenderer: any;
  export const PostProcessing: any;
  export const MeshStandardNodeMaterial: any;
  export const MeshBasicNodeMaterial: any;
  export const LineBasicNodeMaterial: any;
}

declare module 'three/tsl' {
  export const uniform: any;
  export const vec2: any;
  export const vec3: any;
  export const attribute: any;
  export const Fn: any;
  export const sin: any;
  export const cos: any;
  export const pass: any;
  export const normalView: any;
  export const normalLocal: any;
  export const positionLocal: any;
  export const positionWorld: any;
  export const normalWorld: any;
  export const positionViewDirection: any;
  export const texture: any;
  export const uv: any;
  export const dot: any;
  export const max: any;
  export const abs: any;
  export const mix: any;
  export const mx_noise_float: any;
  export const pow: any;
  export const smoothstep: any;
  export const color: any;
}

declare module 'three/examples/jsm/tsl/display/BloomNode.js' {
  export const bloom: any;
  const BloomNode: any;
  export default BloomNode;
}

declare module 'three/addons/controls/OrbitControls.js' {
  export class OrbitControls {
    constructor(object: any, domElement?: HTMLElement);
    enableDamping: boolean;
    update(): void;
  }
}

declare module 'three/addons/controls/ArcballControls.js' {
  export class ArcballControls {
    constructor(object: any, domElement?: HTMLElement, scene?: any);
    enabled: boolean;
    update(): void;
  }
}

declare module 'three/addons/geometries/RoundedBoxGeometry.js' {
  export class RoundedBoxGeometry {
    constructor(width?: number, height?: number, depth?: number, segments?: number, radius?: number);
  }
}

declare module 'three/addons/*' {
  export const OrbitControls: any;
  const _default: any;
  export default _default;
}

declare module 'three/src/renderers/WebGLRenderer.js' {
  export const WebGLRenderer: any;
  const _default: any;
  export default _default;
}

declare const __SOLBIT_ROOT_VERSION__: string;

declare module 'three' {
  const three: any;
  export = three;
}
