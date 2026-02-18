import * as THREE from 'three';

const RING_SEGMENTS = 512;
const RING_PROFILE_TEXTURE_URL = '/textures/planets/saturn/rings_alpha.png';

function createBandTexture() {
  const width = 512;
  const data = new Uint8Array(width * 4);
  // Approximate Saturn main ring span for profile mapping (km).
  const ringInnerKm = 74658;
  const ringOuterKm = 136775;
  const kmToT = (km: number) => (km - ringInnerKm) / (ringOuterKm - ringInnerKm);
  // Cassini Division: ~117,580 km to ~122,170 km.
  const cassiniStart = kmToT(117580);
  const cassiniEnd = kmToT(122170);
  const cassiniCenter = (cassiniStart + cassiniEnd) * 0.5;
  const cassiniHalf = Math.max(1e-4, (cassiniEnd - cassiniStart) * 0.5);
  // Encke gap: ~133,590 km (very narrow; stylized wider for readability).
  const enckeCenter = kmToT(133590);
  const enckeHalf = 0.0045;
  for (let i = 0; i < width; i++) {
    const t = i / (width - 1);
    const bandLow = 0.64 + 0.16 * Math.sin(t * 62.0 + 0.35);
    const bandMid = 0.12 * Math.sin(t * 168.0 + 1.12);
    const bandHi = 0.05 * Math.sin(t * 388.0 + 0.67);
    const base = THREE.MathUtils.clamp(bandLow + bandMid + bandHi, 0.0, 1.0);
    const cassini = 1.0 - 0.95 * Math.exp(-Math.pow((t - cassiniCenter) / cassiniHalf, 2.0));
    const encke = 1.0 - 0.45 * Math.exp(-Math.pow((t - enckeCenter) / enckeHalf, 2.0));
    const profile = THREE.MathUtils.clamp(base * cassini * encke, 0.0, 1.0);
    const alpha = THREE.MathUtils.clamp(0.16 + 0.84 * profile, 0.0, 1.0);
    const cRing = THREE.MathUtils.smoothstep(t, 0.02, 0.28) * (1.0 - THREE.MathUtils.smoothstep(t, 0.30, 0.40));
    const bRing = THREE.MathUtils.smoothstep(t, 0.30, 0.46) * (1.0 - THREE.MathUtils.smoothstep(t, 0.64, 0.74));
    const aRing = THREE.MathUtils.smoothstep(t, 0.70, 0.82);
    const tintR = 1.0 + cRing * 0.14 + bRing * 0.04 - aRing * 0.06;
    const tintG = 1.0 + cRing * 0.06 - bRing * 0.04 - aRing * 0.02;
    const tintB = 1.0 - cRing * 0.10 - bRing * 0.06 + aRing * 0.09;
    const r = THREE.MathUtils.clamp((0.73 + 0.14 * profile + 0.02 * (1.0 - t)) * tintR, 0.0, 1.0);
    const g = THREE.MathUtils.clamp((0.68 + 0.12 * profile + 0.015 * (1.0 - t)) * tintG, 0.0, 1.0);
    const b = THREE.MathUtils.clamp((0.60 + 0.10 * profile) * tintB, 0.0, 1.0);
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
  private sunDistanceLocal = 1e6;
  private cameraLocal = new THREE.Vector3(0, 0, 10);

  // WebGPU fallback: dynamic vertex lighting state
  private fallbackColorAttr: any = null;
  private fallbackPositionAttr: any = null;
  private fallbackColorData: Float32Array | null = null;
  private fallbackDirty = true;
  private fallbackLastUpdateSec = -999;
  private tmpPoint = new THREE.Vector3();
  private tmpView = new THREE.Vector3();
  private textureLoader: any = null;
  private ringProfileAlphaLut: Float32Array | null = null;

  constructor(planetRadius: number) {
    this.planetRadius = planetRadius;
    this.innerRadius = planetRadius * 1.12;
    this.outerRadius = planetRadius * 2.10;

    const geom = new THREE.RingGeometry(this.innerRadius, this.outerRadius, RING_SEGMENTS, 12);
    geom.rotateX(-Math.PI / 2);
    this.material = this.createMaterial();
    this.mesh = new THREE.Mesh(geom, this.material);
    this.mesh.frustumCulled = true;
    this.mesh.renderOrder = 5;

    this.root = new THREE.Object3D();
    this.root.add(this.mesh);

    if (!this.shaderMode) this.initWebGpuFallbackVertexColors();
    this.tryApplyImageRingTexture();
  }

  updateRadius(planetRadius: number) {
    this.planetRadius = planetRadius;
    this.innerRadius = planetRadius * 1.12;
    this.outerRadius = planetRadius * 2.10;
    this.mesh.geometry.dispose();
    const geom = new THREE.RingGeometry(this.innerRadius, this.outerRadius, RING_SEGMENTS, 12);
    geom.rotateX(-Math.PI / 2);
    this.mesh.geometry = geom;

    if (this.shaderMode && this.shaderUniforms) {
      this.shaderUniforms.uRingInner.value = this.innerRadius;
      this.shaderUniforms.uRingOuter.value = this.outerRadius;
      this.shaderUniforms.uPlanetRadius.value = this.planetRadius;
    } else if (this.material) {
      // Rebuild static fallback texture for new radius ratio.
      const nextTex = this.createWebGpuBandTexture();
      (this.material as any).map = nextTex;
      (this.material as any).alphaMap = nextTex;
      (this.material as any).needsUpdate = true;
      this.initWebGpuFallbackVertexColors();
      this.fallbackDirty = true;
    }
  }

  setTime(seconds: number) {
    if (this.shaderMode && this.shaderUniforms) {
      this.shaderUniforms.uTime.value = seconds % 100000.0;
      return;
    }
    this.updateWebGpuFallbackVertexColors(seconds);
  }

  updateVisualScale(scale: number) {
    this.root.scale.setScalar(Math.max(0.01, scale));
  }

  setSunWorldPosition(sunWorld: any) {
    if (!sunWorld) return;
    const local = this.mesh.worldToLocal(sunWorld.clone());
    const dist = local.length();
    if (dist > 1e-12) {
      this.sunDistanceLocal = dist;
      this.sunLocal.copy(local.multiplyScalar(1 / dist));
    }
    if (this.shaderMode && this.shaderUniforms) {
      this.shaderUniforms.uSunDirLocal.value.copy(this.sunLocal);
      this.shaderUniforms.uSunDistanceLocal.value = this.sunDistanceLocal;
    } else {
      this.fallbackDirty = true;
    }
  }

  setCameraWorldPosition(cameraWorld: any) {
    if (!cameraWorld) return;
    const local = this.mesh.worldToLocal(cameraWorld.clone());
    this.cameraLocal.copy(local);
    if (this.shaderMode && this.shaderUniforms) {
      this.shaderUniforms.uCameraPosLocal.value.copy(this.cameraLocal);
    } else {
      this.fallbackDirty = true;
    }
  }

  private createMaterial() {
    const backend = (globalThis as any).__SOLBIT_RENDER_BACKEND__ ?? 'webgpu';
    if (backend === 'webgpu') {
      console.info('[SaturnRings] renderer path: webgpu-fallback');
      this.shaderMode = false;
      this.shaderUniforms = null;
      return this.createWebGpuFallbackMaterial();
    }
    console.info('[SaturnRings] renderer path: webgl-shader');

    const uniforms = {
      uTime: { value: 0 },
      uPlanetRadius: { value: this.planetRadius },
      uRingInner: { value: this.innerRadius },
      uRingOuter: { value: this.outerRadius },
      uSunDirLocal: { value: this.sunLocal.clone().normalize() },
      uSunDistanceLocal: { value: this.sunDistanceLocal },
      uCameraPosLocal: { value: this.cameraLocal.clone() },
      uBandTex: { value: createBandTexture() },
      uBackscatterPower: { value: 2.2 },
      uBackscatterIntensity: { value: 0.65 },
      uShadowStrength: { value: 1.0 }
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
        uniform float uSunDistanceLocal;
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

        float sphereShadowMask(vec3 ro, vec3 rd, float r) {
          float b = dot(ro, rd);
          float c = dot(ro, ro) - r * r;
          float h = b * b - c;
          if (h < 0.0) return 1.0;
          float t = -b - sqrt(h);
          if (t > 0.0) {
            // Dynamic penumbra width: closer sun => wider penumbra.
            float impact = sqrt(max(0.0, dot(ro, ro) - b * b));
            float dist = max(1.0, uSunDistanceLocal);
            float radiusRef = max(1e-3, uPlanetRadius);
            float normalizedDist = dist / radiusRef;
            float distFactor = clamp(58.0 / normalizedDist, 0.35, 5.0);
            float soft = clamp(r * (0.03 + 0.085 * distFactor), r * 0.015, r * 0.26);
            float shade = 1.0 - smoothstep(r - soft, r, impact);
            return 1.0 - uShadowStrength * shade;
          }
          return 1.0;
        }

        float profileAlphaFromBand(vec4 band, float r01) {
          float a = pow(clamp((band.a - 0.015) * 1.3, 0.0, 1.0), 0.86);
          a = clamp(a + 0.22 * (1.0 - smoothstep(0.18, 0.42, r01)), 0.0, 1.0);
          return a;
        }

        float sampleProfileAlphaAt(vec2 localXZ, float ringInner, float ringOuter) {
          float radius = length(localXZ);
          float ringWidth = max(1e-6, ringOuter - ringInner);
          float r01 = (radius - ringInner) / ringWidth;
          if (r01 <= 0.0 || r01 >= 1.0) return 0.0;
          vec4 b = texture2D(uBandTex, vec2(clamp(r01, 0.0, 1.0), 0.5));
          return profileAlphaFromBand(b, r01);
        }

        void main() {
          vec2 xz = vLocalPos.xz;
          float radius = length(xz);
          if (radius <= uRingInner || radius >= uRingOuter) discard;

          float r01 = (radius - uRingInner) / max(1e-6, (uRingOuter - uRingInner));
          float theta = atan(xz.y, xz.x);

          float flow = uTime * 1.05;
          float grain = noise(vec2(theta * 22.0 + flow * 1.7, r01 * 38.0 - flow));
          float swirl = sin(theta * 64.0 + flow * 6.0 + grain * 3.14) * 0.5 + 0.5;
          float asymDetail =
            0.94 +
            0.06 * sin(theta * 3.0 + flow * 1.1) +
            0.03 * sin(theta * 7.0 - flow * 0.7 + r01 * 4.0);
          float bandU = clamp(r01 + (grain - 0.5) * 0.015, 0.0, 1.0);
          vec4 band = texture2D(uBandTex, vec2(bandU, 0.5));
          float profileAlpha = profileAlphaFromBand(band, r01);

          vec3 N = normalize(vLocalNormal);
          vec3 L = normalize(uSunDirLocal);
          vec3 V = normalize(uCameraPosLocal - vLocalPos);
          float ndotl = max(abs(dot(N, L)), 0.0);

          float backscatter = pow(max(0.0, 1.0 - abs(dot(V, L))), uBackscatterPower) * uBackscatterIntensity;
          float lighting = 0.08 + ndotl * 0.62 + backscatter;

          vec2 light2D = normalize(vec2(L.x, L.z) + vec2(1e-6, 0.0));
          vec2 perp2D = vec2(-light2D.y, light2D.x);
          float lyAbs = max(abs(L.y), 0.08);
          float axisAlong = dot(xz, light2D) * lyAbs;
          float axisAcross = dot(xz, perp2D);
          // Fan-shaped umbra/penumbra: shadow spreads wider as it propagates on anti-sun side.
          float downstream = max(0.0, -axisAlong);
          float fanSpreadStrength = 1.3;
          float fanWidth = 1.0 + fanSpreadStrength * (downstream / max(1e-6, uPlanetRadius));
          float acrossFan = axisAcross / fanWidth;
          float alongSoft = axisAlong * 0.92;
          float projectedFanDist = length(vec2(alongSoft, acrossFan));
          float projectedOcc = 1.0 - smoothstep(uPlanetRadius * 0.90, uPlanetRadius * 1.12, projectedFanDist);
          // Shadow only on anti-sun side of the ring plane.
          float antiSunGate = 1.0 - smoothstep(-uPlanetRadius * 0.02, uPlanetRadius * 0.08, axisAlong);
          projectedOcc *= antiSunGate;

          float shadowRay = sphereShadowMask(vLocalPos, L, uPlanetRadius);
          float rayOcc = 1.0 - shadowRay;
          float geomOcc = max(projectedOcc, rayOcc);

          float ringWidth = max(1e-6, uRingOuter - uRingInner);
          float stepDist = min(ringWidth * 0.18, (uPlanetRadius * 0.28) / lyAbs);
          vec2 shadowWalkDir = -light2D;
          float a0 = profileAlpha;
          float a1 = sampleProfileAlphaAt(xz + shadowWalkDir * stepDist, uRingInner, uRingOuter);
          float densityAccum = clamp((a0 + a1 * 0.85) / 1.85, 0.0, 1.0);
          float densityOcc = smoothstep(0.14, 0.78, densityAccum);

          float occ = geomOcc * densityOcc * uShadowStrength;
          float shadowWeighted = 1.0 - occ;
          lighting *= mix(0.08, 1.0, shadowWeighted);

          float alpha = profileAlpha * 1.22 * (0.68 + 0.45 * swirl) * asymDetail * 1.2;
          vec3 color = band.rgb * lighting * asymDetail;

          float innerFade = smoothstep(0.0, 0.04, r01);
          float outerFade = 1.0 - smoothstep(0.96, 1.0, r01);
          alpha *= innerFade * outerFade;
          if (alpha < 0.01) discard;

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
      opacity: 1.0,
      alphaTest: 0.008,
      color: new THREE.Color(0xffffff),
      vertexColors: true,
      blending: THREE.NormalBlending
    } as any);
    return mat;
  }

  private getTextureLoader() {
    if (!this.textureLoader) this.textureLoader = new THREE.TextureLoader();
    return this.textureLoader;
  }

  private tryApplyImageRingTexture() {
    const loader = this.getTextureLoader();
    loader.load(
      RING_PROFILE_TEXTURE_URL,
      (profileTex: any) => {
        profileTex.wrapS = THREE.ClampToEdgeWrapping;
        profileTex.wrapT = THREE.ClampToEdgeWrapping;
        profileTex.minFilter = THREE.LinearMipmapLinearFilter;
        profileTex.magFilter = THREE.LinearFilter;
        profileTex.anisotropy = 8;
        if ((THREE as any).SRGBColorSpace) {
          profileTex.colorSpace = (THREE as any).SRGBColorSpace;
        }
        this.ringProfileAlphaLut = this.buildProfileAlphaLut(profileTex.image);
        if (this.shaderMode && this.shaderUniforms?.uBandTex) {
          const prev = this.shaderUniforms.uBandTex.value;
          this.shaderUniforms.uBandTex.value = profileTex;
          prev?.dispose?.();
          return;
        }
        const radialTex = this.createWebGpuBandTextureFromProfileImage(profileTex.image);
        const mat: any = this.material;
        const prevMap = mat.map;
        const prevAlphaMap = mat.alphaMap;
        mat.map = radialTex;
        mat.alphaMap = radialTex;
        mat.needsUpdate = true;
        if (prevMap && prevMap !== radialTex) prevMap.dispose?.();
        if (prevAlphaMap && prevAlphaMap !== radialTex && prevAlphaMap !== prevMap) {
          prevAlphaMap.dispose?.();
        }
      },
      undefined,
      () => {
        // Keep procedural fallback when image profile is unavailable.
      },
    );
  }

  private createWebGpuBandTexture() {
    const size = 256;
    const data = new Uint8ClampedArray(size * size * 4);
    const cx = size * 0.5;
    const cy = size * 0.5;
    const outer = size * 0.48;
    const inner = outer * (this.innerRadius / Math.max(this.outerRadius, 1e-6));
    const invRange = 1.0 / Math.max(1e-6, outer - inner);

    const ringInnerKm = 74658;
    const ringOuterKm = 136775;
    const kmToT = (km: number) => (km - ringInnerKm) / (ringOuterKm - ringInnerKm);
    const cassiniStart = kmToT(117580);
    const cassiniEnd = kmToT(122170);
    const cassiniCenter = (cassiniStart + cassiniEnd) * 0.5;
    const cassiniHalf = Math.max(1e-4, (cassiniEnd - cassiniStart) * 0.5);
    const enckeCenter = kmToT(133590);
    const enckeHalf = 0.0045;
    for (let y = 0; y < size; y++) {
      const dy = y - cy;
      for (let x = 0; x < size; x++) {
        const dx = x - cx;
        const idx = (y * size + x) * 4;
        const radius = Math.sqrt(dx * dx + dy * dy);
        if (radius < inner || radius > outer) {
          data[idx + 0] = 0;
          data[idx + 1] = 0;
          data[idx + 2] = 0;
          data[idx + 3] = 0;
          continue;
        }

        const t = (radius - inner) * invRange;
        const theta = Math.atan2(dy, dx);

        const band0 = 0.64 + 0.16 * Math.sin(t * 62.0 + 0.35);
        const band1 = 0.12 * Math.sin(t * 168.0 + 1.12);
        const band2 = 0.05 * Math.sin(t * 388.0 + 0.67);
        const radial = THREE.MathUtils.clamp(band0 + band1 + band2, 0.0, 1.0);
        const cassiniMain = 1.0 - 0.95 * Math.exp(-Math.pow((t - cassiniCenter) / cassiniHalf, 2.0));
        const encke = 1.0 - 0.45 * Math.exp(-Math.pow((t - enckeCenter) / enckeHalf, 2.0));

        const azimuth =
          0.92 +
          0.08 * Math.sin(theta * 21.0 + t * 34.0) +
          0.03 * Math.sin(theta * 57.0 - t * 19.0);

        const innerFade = THREE.MathUtils.smoothstep(t, 0.0, 0.045);
        const outerFade = 1.0 - THREE.MathUtils.smoothstep(t, 0.955, 1.0);
        const edgeFade = THREE.MathUtils.clamp(innerFade * outerFade, 0.0, 1.0);

        const shade = THREE.MathUtils.clamp(radial * cassiniMain * encke * azimuth, 0.0, 1.0);
        const alpha = THREE.MathUtils.clamp((0.28 + 0.70 * shade) * edgeFade, 0.0, 1.0);

        const cRing = THREE.MathUtils.smoothstep(t, 0.02, 0.28) * (1.0 - THREE.MathUtils.smoothstep(t, 0.30, 0.40));
        const bRing = THREE.MathUtils.smoothstep(t, 0.30, 0.46) * (1.0 - THREE.MathUtils.smoothstep(t, 0.64, 0.74));
        const aRing = THREE.MathUtils.smoothstep(t, 0.70, 0.82);
        const tintR = 1.0 + cRing * 0.14 + bRing * 0.04 - aRing * 0.06;
        const tintG = 1.0 + cRing * 0.06 - bRing * 0.04 - aRing * 0.02;
        const tintB = 1.0 - cRing * 0.10 - bRing * 0.06 + aRing * 0.09;
        const r = THREE.MathUtils.clamp((0.60 + 0.17 * shade + 0.02 * (1.0 - t)) * tintR, 0.0, 1.0);
        const g = THREE.MathUtils.clamp((0.56 + 0.15 * shade + 0.015 * (1.0 - t)) * tintG, 0.0, 1.0);
        const b = THREE.MathUtils.clamp((0.49 + 0.13 * shade) * tintB, 0.0, 1.0);

        data[idx + 0] = Math.floor(r * 255);
        data[idx + 1] = Math.floor(g * 255);
        data[idx + 2] = Math.floor(b * 255);
        data[idx + 3] = Math.floor(alpha * 255);
      }
    }

    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const image = ctx.createImageData(size, size);
    image.data.set(data);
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

  private createWebGpuBandTextureFromProfileImage(image: any) {
    const size = 512;
    const srcCanvas = document.createElement('canvas');
    srcCanvas.width = Math.max(1, Number(image?.width ?? 1));
    srcCanvas.height = Math.max(1, Number(image?.height ?? 1));
    const srcCtx = srcCanvas.getContext('2d')!;
    srcCtx.drawImage(image, 0, 0, srcCanvas.width, srcCanvas.height);
    const srcData = srcCtx.getImageData(0, 0, srcCanvas.width, srcCanvas.height).data;
    const sampleY = Math.floor(srcCanvas.height * 0.5);

    const data = new Uint8ClampedArray(size * size * 4);
    const cx = size * 0.5;
    const cy = size * 0.5;
    const outer = size * 0.48;
    const inner = outer * (this.innerRadius / Math.max(this.outerRadius, 1e-6));
    const invRange = 1.0 / Math.max(1e-6, outer - inner);

    for (let y = 0; y < size; y++) {
      const dy = y - cy;
      for (let x = 0; x < size; x++) {
        const dx = x - cx;
        const idx = (y * size + x) * 4;
        const radius = Math.sqrt(dx * dx + dy * dy);
        if (radius < inner || radius > outer) {
          data[idx + 0] = 0;
          data[idx + 1] = 0;
          data[idx + 2] = 0;
          data[idx + 3] = 0;
          continue;
        }
        const t = THREE.MathUtils.clamp((radius - inner) * invRange, 0, 1);
        const sx = Math.floor(t * (srcCanvas.width - 1));
        const sidx = (sampleY * srcCanvas.width + sx) * 4;
        const alphaRaw = (srcData[sidx + 3] ?? 0) / 255;
        const alphaBoosted = Math.pow(
          THREE.MathUtils.clamp((alphaRaw - 0.015) * 1.3, 0.0, 1.0),
          0.86,
        );
        // Recover visibility of inner C-ring area that is often too faint in PNG profiles.
        const innerComp = 0.22 * (1.0 - THREE.MathUtils.smoothstep(t, 0.18, 0.42));
        const alphaFinal = THREE.MathUtils.clamp(alphaBoosted + innerComp, 0.0, 1.0);
        data[idx + 0] = srcData[sidx + 0];
        data[idx + 1] = srcData[sidx + 1];
        data[idx + 2] = srcData[sidx + 2];
        data[idx + 3] = Math.floor(alphaFinal * 255);
      }
    }

    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const imageData = ctx.createImageData(size, size);
    imageData.data.set(data);
    ctx.putImageData(imageData, 0, 0);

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

  private buildProfileAlphaLut(image: any) {
    const width = Math.max(1, Number(image?.width ?? 1));
    const height = Math.max(1, Number(image?.height ?? 1));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(image, 0, 0, width, height);
    const data = ctx.getImageData(0, 0, width, height).data;
    const y = Math.floor(height * 0.5);
    const lut = new Float32Array(width);
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const a = (data[i + 3] ?? 0) / 255;
      const t = x / Math.max(1, width - 1);
      const boosted = Math.pow(
        THREE.MathUtils.clamp((a - 0.015) * 1.3, 0.0, 1.0),
        0.86,
      );
      const innerComp = 0.22 * (1.0 - THREE.MathUtils.smoothstep(t, 0.18, 0.42));
      lut[x] = THREE.MathUtils.clamp(boosted + innerComp, 0.0, 1.0);
    }
    return lut;
  }

  private sampleProfileAlpha(r01: number) {
    const lut = this.ringProfileAlphaLut;
    if (!lut || lut.length === 0) return 1.0;
    const t = THREE.MathUtils.clamp(r01, 0, 1);
    const f = t * (lut.length - 1);
    const i0 = Math.floor(f);
    const i1 = Math.min(lut.length - 1, i0 + 1);
    const a = f - i0;
    return THREE.MathUtils.lerp(lut[i0] ?? 1.0, lut[i1] ?? 1.0, a);
  }

  private initWebGpuFallbackVertexColors() {
    if (this.shaderMode || !this.mesh?.geometry) return;
    const pos = this.mesh.geometry.getAttribute('position');
    if (!pos) return;
    const colorData = new Float32Array(pos.count * 4);
    for (let i = 0; i < pos.count; i++) {
      const i4 = i * 4;
      colorData[i4 + 0] = 1.0;
      colorData[i4 + 1] = 1.0;
      colorData[i4 + 2] = 1.0;
      colorData[i4 + 3] = 1.0;
    }
    const colorAttr = new THREE.BufferAttribute(colorData, 4);
    this.mesh.geometry.setAttribute('color', colorAttr);
    this.fallbackPositionAttr = pos;
    this.fallbackColorAttr = colorAttr;
    this.fallbackColorData = colorData;
    this.fallbackDirty = true;
  }

  private updateWebGpuFallbackVertexColors(seconds: number) {
    if (this.shaderMode) return;
    if (!this.fallbackColorAttr || !this.fallbackPositionAttr || !this.fallbackColorData) return;

    const minInterval = 1 / 10;
    if (!this.fallbackDirty && seconds - this.fallbackLastUpdateSec < minInterval) return;
    this.fallbackLastUpdateSec = seconds;
    this.fallbackDirty = false;

    const posArr = this.fallbackPositionAttr.array as ArrayLike<number>;
    const colorArr = this.fallbackColorData;
    const count = this.fallbackPositionAttr.count as number;

    const L = this.sunLocal.clone().normalize();
    const lx = L.x;
    const ly = L.y;
    const lz = L.z;

    const backscatterPower = 2.1;
    const backscatterIntensity = 0.62;
    const shadowStrength = 1.0;
    const sunDist = Math.max(1.0, this.sunDistanceLocal);
    const normalizedDist = sunDist / Math.max(1e-3, this.planetRadius);
    const distFactor = THREE.MathUtils.clamp(58.0 / normalizedDist, 0.35, 5.0);
    const softScale = THREE.MathUtils.clamp(0.03 + 0.085 * distFactor, 0.015, 0.26);
    const ringWidth = Math.max(1e-6, this.outerRadius - this.innerRadius);
    const invWidth = 1.0 / ringWidth;

    const sphereShadowMask = (x: number, y: number, z: number, r: number) => {
      const b = x * lx + y * ly + z * lz;
      const c = x * x + y * y + z * z - r * r;
      const h = b * b - c;
      if (h < 0.0) return 1.0;
      const t = -b - Math.sqrt(h);
      if (t > 0.0) {
        const impact = Math.sqrt(Math.max(0.0, x * x + y * y + z * z - b * b));
        const soft = THREE.MathUtils.clamp(r * softScale, r * 0.015, r * 0.26);
        const shade = 1.0 - THREE.MathUtils.smoothstep(impact, r - soft, r);
        return 1.0 - shadowStrength * shade;
      }
      return 1.0;
    };

    const sampleAlphaAhead = (
      baseRadius01: number,
      lightDirX: number,
      lightDirZ: number,
      stepR01: number,
      mul: number,
    ) => {
      const offset = stepR01 * mul;
      // Approximate projected walk along light direction in radial profile domain.
      const sign = lightDirX * lightDirX + lightDirZ * lightDirZ > 1e-8 ? 1 : 0;
      if (!sign) return 0;
      const next = THREE.MathUtils.clamp(baseRadius01 + offset, 0, 1);
      return this.sampleProfileAlpha(next);
    };

    for (let i = 0; i < count; i++) {
      const i3 = i * 3;
      const i4 = i * 4;
      const x = posArr[i3] as number;
      const y = posArr[i3 + 1] as number;
      const z = posArr[i3 + 2] as number;

      const radius = Math.sqrt(x * x + z * z);
      const r01 = THREE.MathUtils.clamp((radius - this.innerRadius) * invWidth, 0, 1);
      const profileAlpha = this.sampleProfileAlpha(r01);
      const theta = Math.atan2(z, x);

      const flow = seconds * 0.8;
      const swirl = Math.sin(theta * 42.0 + flow * 2.8 + Math.sin(r01 * 25.0 + flow) * 1.3) * 0.5 + 0.5;
      const grain = 0.94 + 0.06 * Math.sin(theta * 18.0 + r01 * 22.0 + flow);
      const asymDetail =
        0.94 +
        0.06 * Math.sin(theta * 3.0 + flow * 1.1) +
        0.03 * Math.sin(theta * 7.0 - flow * 0.7 + r01 * 4.0);

      const band0 = 0.62 + 0.20 * Math.sin(r01 * 58.0 + 0.3);
      const band1 = 0.14 * Math.sin(r01 * 170.0 + 1.2);
      const band2 = 0.06 * Math.sin(r01 * 390.0 + 0.7);
      const radial = THREE.MathUtils.clamp(band0 + band1 + band2, 0.0, 1.0);
      const cassiniMain = 1.0 - 0.95 * Math.exp(-Math.pow((r01 - 0.687) / 0.037, 2.0));
      const encke = 1.0 - 0.45 * Math.exp(-Math.pow((r01 - 0.948) / 0.0045, 2.0));
      const shade = THREE.MathUtils.clamp(radial * cassiniMain * encke * grain, 0.0, 1.0);

      this.tmpPoint.set(x, y, z);
      this.tmpView.subVectors(this.cameraLocal, this.tmpPoint);
      if (this.tmpView.lengthSq() > 1e-10) this.tmpView.normalize();
      const vdotl = Math.abs(this.tmpView.x * lx + this.tmpView.y * ly + this.tmpView.z * lz);

      const backscatter = Math.pow(Math.max(0.0, 1.0 - vdotl), backscatterPower) * backscatterIntensity;
      const l2x = lx;
      const l2z = lz;
      const l2Len = Math.hypot(l2x, l2z);
      const light2Dx = l2Len > 1e-8 ? l2x / l2Len : 1.0;
      const light2Dz = l2Len > 1e-8 ? l2z / l2Len : 0.0;
      const perp2Dx = -light2Dz;
      const perp2Dz = light2Dx;
      const lyAbs = Math.max(Math.abs(ly), 0.08);
      const axisAlong = (x * light2Dx + z * light2Dz) * lyAbs;
      const axisAcross = x * perp2Dx + z * perp2Dz;
      const downstream = Math.max(0.0, -axisAlong);
      const fanSpreadStrength = 1.3;
      const fanWidth = 1.0 + fanSpreadStrength * (downstream / Math.max(1e-6, this.planetRadius));
      const acrossFan = axisAcross / fanWidth;
      const alongSoft = axisAlong * 0.92;
      const projectedEllipseDist = Math.hypot(alongSoft, acrossFan);
      let projectedOcc =
        1.0 - THREE.MathUtils.smoothstep(projectedEllipseDist, this.planetRadius * 0.9, this.planetRadius * 1.12);
      const antiSunGate =
        1.0 -
        THREE.MathUtils.smoothstep(axisAlong, -this.planetRadius * 0.02, this.planetRadius * 0.08);
      projectedOcc *= antiSunGate;

      const shadowRay = sphereShadowMask(x, y, z, this.planetRadius);
      const rayOcc = 1.0 - shadowRay;
      const geomOcc = Math.max(projectedOcc, rayOcc);

      const stepR01 = Math.min(0.18, (this.planetRadius * 0.28) / Math.max(1e-6, lyAbs * ringWidth));
      const a0 = profileAlpha;
      const a1 = sampleAlphaAhead(r01, light2Dx, light2Dz, stepR01, 1.0);
      const densityAccum = THREE.MathUtils.clamp((a0 + a1 * 0.85) / 1.85, 0.0, 1.0);
      const densityOcc = THREE.MathUtils.smoothstep(densityAccum, 0.14, 0.78);
      const occ = geomOcc * densityOcc * shadowStrength;
      const shadowWeighted = 1.0 - occ;
      const ndotl = Math.max(Math.abs(ly), 0.0);
      const lighting =
        (0.12 + ndotl * 0.56 + backscatter) *
        THREE.MathUtils.lerp(0.08, 1.0, shadowWeighted) *
        (0.90 + 0.10 * swirl);
      const light = THREE.MathUtils.clamp(lighting * (0.72 + 0.35 * shade) * asymDetail, 0.03, 1.28);

      colorArr[i4 + 0] = light;
      colorArr[i4 + 1] = light;
      colorArr[i4 + 2] = light;
      const alphaDyn = THREE.MathUtils.clamp(
        (0.88 + 0.12 * shadowWeighted * (0.75 + 0.25 * swirl)) *
          asymDetail *
          THREE.MathUtils.lerp(0.84, 1.06, profileAlpha) *
          1.2,
        0.78,
        1.0,
      );
      colorArr[i4 + 3] = alphaDyn;
    }

    this.fallbackColorAttr.needsUpdate = true;
  }
}
