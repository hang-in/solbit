import * as THREE from 'three';

function createBandTexture() {
  const width = 512;
  const data = new Uint8Array(width * 4);
  for (let i = 0; i < width; i++) {
    const t = i / (width - 1);
    const base = 0.68 + 0.18 * Math.sin(t * 70.0) + 0.07 * Math.sin(t * 190.0 + 0.7);
    // Approximate Cassini-like gap around mid-outer ring.
    const cassini = 1.0 - Math.exp(-Math.pow((t - 0.58) / 0.025, 2.0));
    const alpha = THREE.MathUtils.clamp((0.25 + 0.75 * base) * cassini, 0.0, 1.0);
    const r = THREE.MathUtils.clamp(0.75 + 0.12 * base, 0.0, 1.0);
    const g = THREE.MathUtils.clamp(0.70 + 0.10 * base, 0.0, 1.0);
    const b = THREE.MathUtils.clamp(0.62 + 0.08 * base, 0.0, 1.0);
    data[i * 4 + 0] = Math.floor(r * 255);
    data[i * 4 + 1] = Math.floor(g * 255);
    data[i * 4 + 2] = Math.floor(b * 255);
    data[i * 4 + 3] = Math.floor(alpha * 255);
  }
  const tex = new THREE.DataTexture(data, width, 1, THREE.RGBAFormat);
  tex.colorSpace = (THREE as any).SRGBColorSpace ?? tex.colorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

export class SaturnRings {
  root: any;
  mesh: any;
  private material: any;
  private shaderUniforms: any = null;
  private shaderMode = false;
  private innerRadius: number;
  private outerRadius: number;
  private planetRadius: number;
  private sunLocal = new THREE.Vector3(1, 0.2, 0.1);
  private cameraLocal = new THREE.Vector3(0, 0, 10);

  constructor(planetRadius: number) {
    this.planetRadius = planetRadius;
    this.innerRadius = planetRadius * 1.28;
    this.outerRadius = planetRadius * 2.10;

    const geom = new THREE.RingGeometry(this.innerRadius, this.outerRadius, 384, 1);
    geom.rotateX(-Math.PI / 2);
    this.material = this.createMaterial();
    this.mesh = new THREE.Mesh(geom, this.material);
    this.mesh.frustumCulled = true;
    this.mesh.renderOrder = 5;

    this.root = new THREE.Object3D();
    this.root.add(this.mesh);
  }

  updateRadius(planetRadius: number) {
    this.planetRadius = planetRadius;
    this.innerRadius = planetRadius * 1.28;
    this.outerRadius = planetRadius * 2.10;
    this.mesh.geometry.dispose();
    const geom = new THREE.RingGeometry(this.innerRadius, this.outerRadius, 384, 1);
    geom.rotateX(-Math.PI / 2);
    this.mesh.geometry = geom;
    if (this.shaderMode && this.shaderUniforms) {
      this.shaderUniforms.uRingInner.value = this.innerRadius;
      this.shaderUniforms.uRingOuter.value = this.outerRadius;
      this.shaderUniforms.uPlanetRadius.value = this.planetRadius;
    } else if (this.material) {
      // Rebuild fallback texture to match new ring radius ratio.
      const nextTex = this.createWebGpuBandTexture();
      (this.material as any).map = nextTex;
      (this.material as any).alphaMap = nextTex;
      (this.material as any).needsUpdate = true;
    }
  }

  setTime(seconds: number) {
    if (this.shaderMode && this.shaderUniforms) {
      this.shaderUniforms.uTime.value = seconds % 100000.0;
    }
  }

  updateVisualScale(scale: number) {
    this.root.scale.setScalar(Math.max(0.01, scale));
  }

  setSunWorldPosition(sunWorld: any) {
    if (!this.shaderMode || !this.shaderUniforms) return;
    if (!sunWorld) return;
    const local = this.mesh.worldToLocal(sunWorld.clone());
    if (local.lengthSq() > 1e-12) this.sunLocal.copy(local.normalize());
    this.shaderUniforms.uSunDirLocal.value.copy(this.sunLocal);
  }

  setCameraWorldPosition(cameraWorld: any) {
    if (!this.shaderMode || !this.shaderUniforms) return;
    if (!cameraWorld) return;
    const local = this.mesh.worldToLocal(cameraWorld.clone());
    this.cameraLocal.copy(local);
    this.shaderUniforms.uCameraPosLocal.value.copy(this.cameraLocal);
  }

  private createMaterial() {
    const backend = (globalThis as any).__SOLBIT_RENDER_BACKEND__ ?? 'webgpu';
    if (backend === 'webgpu') {
      this.shaderMode = false;
      this.shaderUniforms = null;
      return this.createWebGpuFallbackMaterial();
    }

    const uniforms = {
      uTime: { value: 0 },
      uPlanetRadius: { value: this.planetRadius },
      uRingInner: { value: this.innerRadius },
      uRingOuter: { value: this.outerRadius },
      uSunDirLocal: { value: this.sunLocal.clone().normalize() },
      uCameraPosLocal: { value: this.cameraLocal.clone() },
      uBandTex: { value: createBandTexture() },
      uBackscatterPower: { value: 2.2 },
      uBackscatterIntensity: { value: 0.65 },
      uShadowStrength: { value: 0.7 }
    };
    this.shaderMode = true;
    this.shaderUniforms = uniforms;

    return new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.NormalBlending,
      vertexShader: `
        varying vec3 vLocalPos;
        varying vec3 vWorldPos;
        varying vec3 vLocalNormal;
        void main() {
          vLocalPos = position;
          vLocalNormal = normal;
          vec4 worldPos = modelMatrix * vec4(position, 1.0);
          vWorldPos = worldPos.xyz;
          gl_Position = projectionMatrix * viewMatrix * worldPos;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uPlanetRadius;
        uniform float uRingInner;
        uniform float uRingOuter;
        uniform vec3 uSunDirLocal;
        uniform vec3 uCameraPosLocal;
        uniform sampler2D uBandTex;
        uniform float uBackscatterPower;
        uniform float uBackscatterIntensity;
        uniform float uShadowStrength;

        varying vec3 vLocalPos;
        varying vec3 vLocalNormal;

        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }

        float noise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          float a = hash(i);
          float b = hash(i + vec2(1.0, 0.0));
          float c = hash(i + vec2(0.0, 1.0));
          float d = hash(i + vec2(1.0, 1.0));
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(a, b, u.x) + (c - a) * u.y * (1.0 - u.x) + (d - b) * u.x * u.y;
        }

        // Sphere-ray intersection from ring point to sun direction.
        float sphereShadowMask(vec3 ro, vec3 rd, float r) {
          float b = dot(ro, rd);
          float c = dot(ro, ro) - r * r;
          float h = b * b - c;
          if (h < 0.0) return 1.0;
          float t = -b - sqrt(h);
          if (t > 0.0) return 1.0 - uShadowStrength;
          return 1.0;
        }

        void main() {
          vec2 xz = vLocalPos.xz;
          float radius = length(xz);
          if (radius <= uRingInner || radius >= uRingOuter) discard;

          float r01 = (radius - uRingInner) / max(1e-6, (uRingOuter - uRingInner));
          float theta = atan(xz.y, xz.x);

          // Animated micro-particle flow around ring direction.
          float flow = uTime * 0.42;
          float grain = noise(vec2(theta * 22.0 + flow * 1.7, r01 * 38.0 - flow));
          float swirl = sin(theta * 64.0 + flow * 6.0 + grain * 3.14) * 0.5 + 0.5;
          float bandU = clamp(r01 + (grain - 0.5) * 0.015, 0.0, 1.0);
          vec4 band = texture2D(uBandTex, vec2(bandU, 0.5));

          vec3 N = normalize(vLocalNormal);
          vec3 L = normalize(uSunDirLocal);
          vec3 V = normalize(uCameraPosLocal - vLocalPos);
          float ndotl = max(abs(dot(N, L)), 0.0);

          float backscatter = pow(max(0.0, 1.0 - abs(dot(V, L))), uBackscatterPower) * uBackscatterIntensity;
          float lighting = 0.30 + ndotl * 0.62 + backscatter;

          float shadow = sphereShadowMask(vLocalPos, L, uPlanetRadius);
          lighting *= shadow;

          float alpha = band.a * (0.55 + 0.45 * swirl);
          vec3 color = band.rgb * lighting;

          // Soft radial edge fade.
          float innerFade = smoothstep(0.0, 0.04, r01);
          float outerFade = 1.0 - smoothstep(0.96, 1.0, r01);
          alpha *= innerFade * outerFade;
          if (alpha < 0.02) discard;

          gl_FragColor = vec4(color, alpha);
        }
      `
    });
  }

  private createWebGpuFallbackMaterial() {
    const tex = this.createWebGpuBandTexture();
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      alphaMap: tex,
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: false,
      opacity: 0.84,
      alphaTest: 0.015,
      color: new THREE.Color(0xe9dcc8),
      blending: THREE.NormalBlending
    } as any);
    return mat;
  }

  private createWebGpuBandTexture() {
    const size = 768;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const cx = size * 0.5;
    const cy = size * 0.5;
    const outer = size * 0.48;
    const inner = outer * (this.innerRadius / Math.max(this.outerRadius, 1e-6));
    const image = ctx.createImageData(size, size);
    const data = image.data;
    const invRange = 1.0 / Math.max(1e-6, outer - inner);

    for (let y = 0; y < size; y++) {
      const dy = y - cy;
      for (let x = 0; x < size; x++) {
        const dx = x - cx;
        const idx = (y * size + x) * 4;
        const radius = Math.sqrt(dx * dx + dy * dy);
        if (radius < inner || radius > outer) {
          data[idx + 3] = 0;
          continue;
        }

        const t = (radius - inner) * invRange; // 0..1 radial coordinate
        const theta = Math.atan2(dy, dx);

        // Radial ring profile: multi-band tones + Cassini-like gaps.
        const band0 = 0.62 + 0.20 * Math.sin(t * 58.0 + 0.3);
        const band1 = 0.14 * Math.sin(t * 170.0 + 1.2);
        const band2 = 0.06 * Math.sin(t * 390.0 + 0.7);
        const radial = THREE.MathUtils.clamp(band0 + band1 + band2, 0.0, 1.0);

        const cassiniMain = 1.0 - 0.72 * Math.exp(-Math.pow((t - 0.585) / 0.022, 2.0));
        const cassiniInner = 1.0 - 0.38 * Math.exp(-Math.pow((t - 0.465) / 0.018, 2.0));
        const cassiniOuter = 1.0 - 0.32 * Math.exp(-Math.pow((t - 0.705) / 0.018, 2.0));

        // Subtle azimuthal micro-variation to avoid "record plate" look.
        const azimuthGrain =
          0.92 +
          0.08 * Math.sin(theta * 21.0 + t * 34.0) +
          0.03 * Math.sin(theta * 57.0 - t * 19.0);

        // Soft edge falloff keeps inner/outer edge from appearing hard.
        const innerFade = THREE.MathUtils.smoothstep(t, 0.0, 0.045);
        const outerFade = 1.0 - THREE.MathUtils.smoothstep(t, 0.955, 1.0);
        const edgeFade = THREE.MathUtils.clamp(innerFade * outerFade, 0.0, 1.0);

        const shade = THREE.MathUtils.clamp(
          radial * cassiniMain * cassiniInner * cassiniOuter * azimuthGrain,
          0.0,
          1.0
        );
        const alpha = THREE.MathUtils.clamp((0.18 + 0.66 * shade) * edgeFade, 0.0, 1.0);

        // Saturn-like warm neutral palette with radial color drift.
        const r = THREE.MathUtils.clamp(0.60 + 0.17 * shade + 0.02 * (1.0 - t), 0.0, 1.0);
        const g = THREE.MathUtils.clamp(0.56 + 0.15 * shade + 0.015 * (1.0 - t), 0.0, 1.0);
        const b = THREE.MathUtils.clamp(0.49 + 0.13 * shade, 0.0, 1.0);

        data[idx + 0] = Math.floor(r * 255);
        data[idx + 1] = Math.floor(g * 255);
        data[idx + 2] = Math.floor(b * 255);
        data[idx + 3] = Math.floor(alpha * 255);
      }
    }

    ctx.putImageData(image, 0, 0);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = (THREE as any).SRGBColorSpace ?? tex.colorSpace;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = 8;
    tex.needsUpdate = true;
    return tex;
  }
}
