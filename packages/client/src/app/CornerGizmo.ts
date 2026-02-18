import * as THREE from 'three';
import { WebGLRenderer } from 'three/src/renderers/WebGLRenderer.js';

const DEFAULT_OPTIONS = {
  text: ['+Y', '+Z', '+X'],
  resolution: 128,
  cubeBackground: '#e0e6ec',
  faceBackground: '#ffffff',
  textColor: '#222222',
  hoverBg: '#93d3eb',
  hoverText: '#222222',
  circleColor: '#ffffff',
  circleHoverColor: '#93d3eb',
  radius: 0.2,
  smoothness: 18
};

const PI = Math.PI;
const HALF_PI = Math.PI / 2;
const AXIS = ['x', 'y', 'z'] as const;
const FACE_TRANSFORMS = [
  // posComponent, posValue, rotComponent, rotValue
  0, -1, 1, -HALF_PI,
  1, 1, 0, -HALF_PI,
  2, 1, 0, 0,
  0, 1, 1, HALF_PI,
  1, -1, 0, HALF_PI,
  2, -1, 1, -PI
];
const FACE_AXES = [
  new THREE.Vector3(-1, 0, 0),
  new THREE.Vector3(0, 1, 0),
  new THREE.Vector3(0, 0, 1),
  new THREE.Vector3(1, 0, 0),
  new THREE.Vector3(0, -1, 0),
  new THREE.Vector3(0, 0, -1)
];
const CORNER_POSITIONS = [
  1, 1, 1,
  -1, 1, 1,
  1, -1, 1,
  -1, -1, 1,
  1, 1, -1,
  -1, 1, -1,
  1, -1, -1,
  -1, -1, -1
].map((v) => v * 0.85);

function createCubeFaceTexture(label: string, backgroundHex: string) {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = backgroundHex;
  ctx.fillRect(0, 0, size, size);
  ctx.strokeStyle = 'rgba(0,0,0,0.28)';
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, size - 8, size - 8);
  ctx.fillStyle = 'rgba(20,20,20,0.92)';
  ctx.font = '700 74px "Roboto Mono", "Roboto", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, size / 2, size / 2 + 2);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createFaceDirectionTexture(label: string) {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);
  ctx.font = '700 156px "Roboto Mono", "Roboto", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 14;
  ctx.strokeStyle = 'rgba(0,0,0,0.95)';
  ctx.strokeText(label, size / 2, size / 2 + 2);
  ctx.fillStyle = 'rgba(255,255,255,0.98)';
  ctx.fillText(label, size / 2, size / 2 + 2);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createToonGradientMap() {
  const data = new Uint8Array([
    70, 70, 70, 255,
    165, 165, 165, 255,
    245, 245, 245, 255,
  ]);
  const tex = new THREE.DataTexture(data, 3, 1, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

function createAxisToneMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      cWhite: { value: new THREE.Color('#ffffff') },
      cLight: { value: new THREE.Color('#dfe4ea') },
      cMid: { value: new THREE.Color('#b9c0c8') },
    },
    vertexShader: `
      varying vec3 vN;
      void main() {
        vN = normalize(normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec3 vN;
      uniform vec3 cWhite;
      uniform vec3 cLight;
      uniform vec3 cMid;
      void main() {
        vec3 n = normalize(vN);
        vec3 an = abs(n);
        vec3 col = cLight;
        if (an.x >= an.y && an.x >= an.z) {
          col = (n.x >= 0.0) ? cWhite : cLight;
        } else if (an.y >= an.x && an.y >= an.z) {
          col = (n.y >= 0.0) ? cWhite : cLight;
        } else {
          col = cMid;
        }
        gl_FragColor = vec4(col, 1.0);
      }
    `,
    side: THREE.DoubleSide,
    transparent: false,
    depthWrite: true,
    depthTest: true,
  });
}

function createDepthFadeLineMaterial(camera: any) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uNear: { value: Number(camera?.near ?? 0.1) },
      uFar: { value: Number(camera?.far ?? 20.0) },
      uColorNear: { value: new THREE.Color('#111111') },
      uColorFar: { value: new THREE.Color('#9fa6af') },
      uAlphaNear: { value: 0.9 },
      uAlphaFar: { value: 0.2 },
    },
    vertexShader: `
      varying float vDepth01;
      uniform float uNear;
      uniform float uFar;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        float viewZ = -mv.z;
        vDepth01 = clamp((viewZ - uNear) / max(1e-6, (uFar - uNear)), 0.0, 1.0);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      varying float vDepth01;
      uniform vec3 uColorNear;
      uniform vec3 uColorFar;
      uniform float uAlphaNear;
      uniform float uAlphaFar;
      void main() {
        vec3 col = mix(uColorNear, uColorFar, vDepth01);
        float a = mix(uAlphaNear, uAlphaFar, vDepth01);
        gl_FragColor = vec4(col, a);
      }
    `,
    transparent: true,
    depthWrite: false,
    depthTest: true,
  });
}

function addAxisLabelsToModel(model: any) {
  const box = new THREE.Box3().setFromObject(model);
  const size = box.getSize(new THREE.Vector3());
  const half = size.clone().multiplyScalar(0.5);
  const labelSize = Math.max(size.x, size.y, size.z) * 1.0;
  const pad = Math.max(size.x, size.y, size.z) * 0.12;
  const add = (faceDir: any, label: string) => {
    const mat = new THREE.MeshBasicMaterial({
      map: createFaceDirectionTexture(label),
      transparent: true,
      depthWrite: false,
      depthTest: false,
      side: THREE.FrontSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(labelSize, labelSize), mat);
    mesh.renderOrder = 30;
    const dir = faceDir.clone().normalize();
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
    const p = new THREE.Vector3(
      dir.x * (half.x + pad),
      dir.y * (half.y + pad),
      dir.z * (half.z + pad),
    );
    mesh.position.copy(p);
    mesh.userData = { ...(mesh.userData ?? {}), isAxisLabel: true, normalLocal: new THREE.Vector3(0, 0, 1) };
    model.add(mesh);
  };
  add(new THREE.Vector3(1, 0, 0), '+X');
  add(new THREE.Vector3(-1, 0, 0), '-X');
  add(new THREE.Vector3(0, 1, 0), '+Y');
  add(new THREE.Vector3(0, -1, 0), '-Y');
  add(new THREE.Vector3(0, 0, 1), '+Z');
  add(new THREE.Vector3(0, 0, -1), '-Z');
}

function addGlbAxisHitboxes(model: any, pickTargets: any[]) {
  const box = new THREE.Box3().setFromObject(model);
  const size = box.getSize(new THREE.Vector3());
  const half = size.clone().multiplyScalar(0.5);
  const center = box.getCenter(new THREE.Vector3());
  const mkHitMat = () => new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.001, depthWrite: false });

  const addFace = (dir: any) => {
    const abs = new THREE.Vector3(Math.abs(dir.x), Math.abs(dir.y), Math.abs(dir.z));
    const sx = abs.x > 0 ? 0.08 : size.x * 0.9;
    const sy = abs.y > 0 ? 0.08 : size.y * 0.9;
    const sz = abs.z > 0 ? 0.08 : size.z * 0.9;
    const p = new THREE.Vector3(
      center.x + dir.x * (half.x + 0.02),
      center.y + dir.y * (half.y + 0.02),
      center.z + dir.z * (half.z + 0.02),
    );
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mkHitMat());
    mesh.position.copy(p);
    mesh.userData = { hotZone: true, kind: 'face', viewDir: dir.clone(), axis: dir.clone(), clickOnly: true };
    model.add(mesh);
    pickTargets.push(mesh);
  };

  const addEdge = (a: any, b: any) => {
    const dir = a.clone().add(b).normalize();
    const p = new THREE.Vector3(
      center.x + a.x * (half.x + 0.01) + b.x * (half.x + 0.01),
      center.y + a.y * (half.y + 0.01) + b.y * (half.y + 0.01),
      center.z + a.z * (half.z + 0.01) + b.z * (half.z + 0.01),
    );
    const axisLen = Math.max(size.x, size.y, size.z) * 0.48;
    const thickness = Math.max(size.x, size.y, size.z) * 0.15;
    const geo =
      Math.abs(dir.x) < 0.001 ? new THREE.BoxGeometry(axisLen, thickness, thickness)
      : Math.abs(dir.y) < 0.001 ? new THREE.BoxGeometry(thickness, axisLen, thickness)
      : new THREE.BoxGeometry(thickness, thickness, axisLen);
    const mesh = new THREE.Mesh(geo, mkHitMat());
    mesh.position.copy(p);
    mesh.userData = { hotZone: true, kind: 'edge', viewDir: dir.clone(), axis: dir.clone(), clickOnly: true };
    model.add(mesh);
    pickTargets.push(mesh);
  };

  const addCorner = (sx: number, sy: number, sz: number) => {
    const dir = new THREE.Vector3(sx, sy, sz).normalize();
    const p = new THREE.Vector3(
      center.x + sx * (half.x + 0.01),
      center.y + sy * (half.y + 0.01),
      center.z + sz * (half.z + 0.01),
    );
    const s = Math.max(size.x, size.y, size.z) * 0.22;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(s, s, s), mkHitMat());
    mesh.position.copy(p);
    mesh.userData = { hotZone: true, kind: 'corner', viewDir: dir.clone(), axis: dir.clone(), clickOnly: true };
    model.add(mesh);
    pickTargets.push(mesh);
  };

  const xP = new THREE.Vector3(1, 0, 0);
  const xN = new THREE.Vector3(-1, 0, 0);
  const yP = new THREE.Vector3(0, 1, 0);
  const yN = new THREE.Vector3(0, -1, 0);
  const zP = new THREE.Vector3(0, 0, 1);
  const zN = new THREE.Vector3(0, 0, -1);

  [xP, xN, yP, yN, zP, zN].forEach(addFace);
  [yP, yN].forEach((y) => [zP, zN].forEach((z) => addEdge(y, z)));
  [xP, xN].forEach((x) => [zP, zN].forEach((z) => addEdge(x, z)));
  [xP, xN].forEach((x) => [yP, yN].forEach((y) => addEdge(x, y)));
  [-1, 1].forEach((sx) => [-1, 1].forEach((sy) => [-1, 1].forEach((sz) => addCorner(sx, sy, sz))));
}

export function installCornerGizmoOverlay(opts: {
  root: HTMLElement;
  onFocusAxis: (axis: any, detail?: { kind: 'face' | 'edge' | 'corner'; viewDir: any }) => void;
  getCamera?: () => any;
  getControls?: () => any;
}) {
  const GLB_ONLY = true;
  const coarse = window.matchMedia?.('(pointer: coarse)')?.matches ?? false;
  const narrow = window.matchMedia?.('(max-width: 1024px)')?.matches ?? false;
  const touch = (navigator as any)?.maxTouchPoints > 0;
  const uaMobile =
    /Android|iPhone|iPad|iPod|Mobile|webOS|BlackBerry|IEMobile|Opera Mini/i.test(
      navigator.userAgent ?? ''
    );
  if (coarse || narrow || touch || uaMobile) return () => {};

  const host = document.createElement('div');
  host.style.position = 'fixed';
  host.style.left = '14px';
  host.style.bottom = '14px';
  host.style.width = '104px';
  host.style.height = '104px';
  host.style.zIndex = '35';
  host.style.border = 'none';
  host.style.borderRadius = '0';
  host.style.background = 'transparent';
  host.style.backdropFilter = 'none';
  host.style.overflow = 'hidden';
  host.style.cursor = 'auto';
  opts.root.appendChild(host);

  let renderer: any;
  try {
    renderer = new WebGLRenderer({ antialias: true, alpha: true });
  } catch {
    return installDomFallback(opts);
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(104, 104, false);
  renderer.setClearColor(0x000000, 0);
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  renderer.domElement.style.display = 'block';
  host.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 20);
  camera.position.set(0, 0, 6);
  camera.lookAt(0, 0, 0);

  const gizmoRoot = new THREE.Group();
  scene.add(gizmoRoot);

  const faceAxes = [
    new THREE.Vector3(1, 0, 0), // +X
    new THREE.Vector3(-1, 0, 0), // -X
    new THREE.Vector3(0, 1, 0), // +Y
    new THREE.Vector3(0, -1, 0), // -Y
    new THREE.Vector3(0, 0, 1), // +Z
    new THREE.Vector3(0, 0, -1), // -Z
  ];
  const pickMaterials = Array.from({ length: 6 }, () =>
    new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0.001,
      depthWrite: false,
      color: 0xffffff,
    }),
  );
  const pickCube = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.9, 1.9), pickMaterials as any);
  pickCube.userData = { type: 'pickCube', clickOnly: true };
  gizmoRoot.add(pickCube);

  const TONE_LIGHT = '#f7f8f9';
  const TONE_SHADE = '#d6dbe1';
  const keyDir = new THREE.Vector3(1, 1, 1).normalize();
  const toneForDir = (dir: any) => (dir.clone().normalize().dot(keyDir) >= 0 ? TONE_LIGHT : TONE_SHADE);

  const bevelStripMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
  });
  const innerFaceNormals = [
    new THREE.Vector3(1, 0, 0),   // +X
    new THREE.Vector3(-1, 0, 0),  // -X
    new THREE.Vector3(0, 1, 0),   // +Y
    new THREE.Vector3(0, -1, 0),  // -Y
    new THREE.Vector3(0, 0, 1),   // +Z
    new THREE.Vector3(0, 0, -1),  // -Z
  ];
  const innerFaceMaterials = innerFaceNormals.map(
    (n) => new THREE.MeshBasicMaterial({
      color: toneForDir(n),
      transparent: false,
      opacity: 1,
    }),
  );
  const innerCube = new THREE.Mesh(new THREE.BoxGeometry(1.66, 1.66, 1.66), innerFaceMaterials as any);
  innerCube.userData = { type: 'innerCube' };
  gizmoRoot.add(innerCube);
  const addFaceDirection = (axis: 'x' | 'y' | 'z', sign: number, label: string) => {
    const mat = new THREE.MeshBasicMaterial({
      map: createFaceDirectionTexture(label),
      transparent: true,
      depthWrite: false,
      depthTest: true,
      side: THREE.FrontSide,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.84, 0.84), mat);
    mesh.renderOrder = 10;
    const inset = 0.895;
    if (axis === 'x') {
      mesh.position.set(sign * inset, 0, 0);
      mesh.rotation.y = sign > 0 ? Math.PI / 2 : -Math.PI / 2;
    } else if (axis === 'y') {
      mesh.position.set(0, sign * inset, 0);
      mesh.rotation.x = sign > 0 ? -Math.PI / 2 : Math.PI / 2;
    } else {
      mesh.position.set(0, 0, sign * inset);
      mesh.rotation.y = sign > 0 ? 0 : Math.PI;
    }
    mesh.userData = { type: 'faceDirection' };
    gizmoRoot.add(mesh);
  };
  addFaceDirection('x', 1, '+X');
  addFaceDirection('x', -1, '-X');
  addFaceDirection('y', 1, '+Y');
  addFaceDirection('y', -1, '-Y');
  addFaceDirection('z', 1, '+Z');
  addFaceDirection('z', -1, '-Z');
  const addBevelStrip = (axis: 'x' | 'y' | 'z', s1: number, s2: number) => {
    // Keep strips aligned with face panel boundary (avoid "outer ring + inner cube" look).
    const h = 0.905;
    const t = 0.24;
    const l = 1.88;
    const geo =
      axis === 'x' ? new THREE.BoxGeometry(l, t, t)
      : axis === 'y' ? new THREE.BoxGeometry(t, l, t)
      : new THREE.BoxGeometry(t, t, l);
    const mat = bevelStripMat.clone();
    const stripDir =
      axis === 'x' ? new THREE.Vector3(0, s1, s2)
      : axis === 'y' ? new THREE.Vector3(s1, 0, s2)
      : new THREE.Vector3(s1, s2, 0);
    mat.color.set(toneForDir(stripDir));
    const mesh = new THREE.Mesh(geo, mat);
    if (axis === 'x') {
      mesh.position.set(0, s1 * h, s2 * h);
      mesh.rotation.x = Math.PI * 0.25 * (s1 * s2);
    } else if (axis === 'y') {
      mesh.position.set(s1 * h, 0, s2 * h);
      mesh.rotation.y = Math.PI * 0.25 * (s1 * s2);
    } else {
      mesh.position.set(s1 * h, s2 * h, 0);
      mesh.rotation.z = Math.PI * 0.25 * (s1 * s2);
    }
    mesh.userData = { type: 'bevelStrip' };
    gizmoRoot.add(mesh);

    const stripOutline = new THREE.LineSegments(
      new THREE.EdgesGeometry(geo),
      new THREE.LineBasicMaterial({
        color: 0x000000,
        transparent: true,
        opacity: 0.45,
        linewidth: 2,
      }),
    );
    stripOutline.position.copy(mesh.position);
    stripOutline.rotation.copy(mesh.rotation);
    stripOutline.userData = { type: 'bevelStripOutline' };
    gizmoRoot.add(stripOutline);
  };
  [-1, 1].forEach((s1) => {
    [-1, 1].forEach((s2) => {
      addBevelStrip('x', s1, s2);
      addBevelStrip('y', s1, s2);
      addBevelStrip('z', s1, s2);
    });
  });

  const cubeEdge = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(2.1, 2.1, 2.1)),
    new THREE.LineBasicMaterial({
      color: 0x000000,
      transparent: true,
      opacity: 0.16,
      linewidth: 2,
    }),
  );
  gizmoRoot.add(cubeEdge);

  const hotzoneMat = new THREE.MeshBasicMaterial({
    transparent: true,
    opacity: 0.001,
    depthWrite: false,
    color: 0xbfc4ca,
  });
  const cornerCapMat = new THREE.MeshBasicMaterial({
    color: 0xe6eaef,
  });
  const half = 0.95;
  const pickTargets: any[] = GLB_ONLY ? [] : [pickCube];
  const addEdgeHotzone = (axis: 'x' | 'y' | 'z', s1: number, s2: number) => {
    const size =
      axis === 'x' ? new THREE.Vector3(2.2, 0.42, 0.42)
      : axis === 'y' ? new THREE.Vector3(0.42, 2.2, 0.42)
      : new THREE.Vector3(0.42, 0.42, 2.2);
    const pos =
      axis === 'x' ? new THREE.Vector3(0, s1 * half, s2 * half)
      : axis === 'y' ? new THREE.Vector3(s1 * half, 0, s2 * half)
      : new THREE.Vector3(s1 * half, s2 * half, 0);
    const v1 =
      axis === 'x' ? new THREE.Vector3(0, s1, 0)
      : axis === 'y' ? new THREE.Vector3(s1, 0, 0)
      : new THREE.Vector3(s1, 0, 0);
    const v2 =
      axis === 'x' ? new THREE.Vector3(0, 0, s2)
      : axis === 'y' ? new THREE.Vector3(0, 0, s2)
      : new THREE.Vector3(0, s2, 0);
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(size.x, size.y, size.z),
      hotzoneMat.clone(),
    );
    mesh.position.copy(pos);
    mesh.userData = {
      hotZone: true,
      clickOnly: true,
      kind: 'edge',
      viewDir: v1.clone().add(v2).normalize(),
      axis: v1.clone().add(v2).normalize(),
    };
    gizmoRoot.add(mesh);
    if (!GLB_ONLY) pickTargets.push(mesh);
  };
  const addCornerHotzone = (sx: number, sy: number, sz: number) => {
    const mat = cornerCapMat.clone();
    mat.color.set(toneForDir(new THREE.Vector3(sx, sy, sz)));
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.28, 0.28), mat);
    mesh.position.set(sx * half, sy * half, sz * half);
    const dir = new THREE.Vector3(sx, sy, sz).normalize();
    mesh.userData = { hotZone: true, kind: 'corner', viewDir: dir, axis: dir.clone() };
    gizmoRoot.add(mesh);
    const cornerHitbox = new THREE.Mesh(
      new THREE.BoxGeometry(0.44, 0.44, 0.44),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.001, depthWrite: false }),
    );
    cornerHitbox.position.copy(mesh.position);
    cornerHitbox.userData = {
      hotZone: true,
      clickOnly: true,
      kind: 'corner',
      viewDir: dir.clone(),
      axis: dir.clone(),
    };
    gizmoRoot.add(cornerHitbox);
    if (!GLB_ONLY) pickTargets.push(cornerHitbox);

    const outline = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(0.28, 0.28, 0.28)),
      new THREE.LineBasicMaterial({
        color: 0x000000,
        transparent: true,
        opacity: 0.62,
        linewidth: 2,
      }),
    );
    outline.position.copy(mesh.position);
    outline.userData = { type: 'cornerCapOutline' };
    gizmoRoot.add(outline);
  };
  [-1, 1].forEach((s1) => {
    [-1, 1].forEach((s2) => {
      addEdgeHotzone('x', s1, s2);
      addEdgeHotzone('y', s1, s2);
      addEdgeHotzone('z', s1, s2);
      addCornerHotzone(s1, s2, -1);
      addCornerHotzone(s1, s2, 1);
    });
  });

  const setLegacyVisualsVisible = (visible: boolean) => {
    gizmoRoot.traverse((obj: any) => {
      if (obj === gizmoRoot) return;
      if (obj.userData?.clickOnly) return;
      obj.visible = visible;
    });
  };

  const loadExternalGizmo = async () => {
    try {
      // GLB-only mode: hide procedural visuals from first frame.
      setLegacyVisualsVisible(false);
      const mod: any = await import('three/addons/loaders/GLTFLoader.js');
      const loader = new mod.GLTFLoader();
      loader.load(
        '/glb/gizmo.glb',
        (gltf: any) => {
          if (disposed) return;
          const model = gltf?.scene;
          if (!model) return;
          const axisToneMat = createAxisToneMaterial();
          model.traverse((obj: any) => {
            if (!obj?.isMesh) return;
            obj.material = axisToneMat;
            const edge = new THREE.LineSegments(
              new THREE.EdgesGeometry(obj.geometry),
              createDepthFadeLineMaterial(camera),
            );
            edge.renderOrder = 20;
            obj.add(edge);
          });
          const box = new THREE.Box3().setFromObject(model);
          const size = box.getSize(new THREE.Vector3());
          const maxDim = Math.max(size.x, size.y, size.z, 1e-6);
          const targetSize = 2.1;
          const s = targetSize / maxDim;
          model.scale.setScalar(s);
          const scaledBox = new THREE.Box3().setFromObject(model);
          const center = scaledBox.getCenter(new THREE.Vector3());
          model.position.sub(center);
          addAxisLabelsToModel(model);
          addGlbAxisHitboxes(model, pickTargets);
          model.userData = { ...(model.userData ?? {}), type: 'externalGizmoModel' };
          gizmoRoot.add(model);
        },
        undefined,
        () => {},
      );
    } catch {
      // no-op: user requested GLB-only path
    }
  };
  void loadExternalGizmo();

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2(2, 2);
  let hoveredFaceIndex = -1;
  let dragging = false;
  let dragMoved = false;
  let dragStartX = 0;
  let dragStartY = 0;
  let dragStartTheta = 0;
  let dragStartPhi = 0;
  let dragTarget = new THREE.Vector3();
  let dragRadius = 0;
  let disposed = false;
  let rafId = 0;

  function resetHoverVisual(_faceIndex: number) {}
  function applyHoverVisual(_faceIndex: number) {}

  function onPointerMove(ev: PointerEvent) {
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.x = ((ev.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    pointer.y = -((ev.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;

    if (!dragging) return;
    const cam = opts.getCamera?.();
    if (!cam) return;
    const dx = ev.clientX - dragStartX;
    const dy = ev.clientY - dragStartY;
    if (!dragMoved && (Math.abs(dx) > 2 || Math.abs(dy) > 2)) dragMoved = true;

    const sensitivity = 0.01;
    const theta = dragStartTheta - dx * sensitivity;
    const phi = THREE.MathUtils.clamp(dragStartPhi - dy * sensitivity, 0.08, Math.PI - 0.08);

    const offset = new THREE.Vector3().setFromSpherical(
      new THREE.Spherical(Math.max(1e-3, dragRadius), phi, theta)
    );
    cam.position.copy(dragTarget.clone().add(offset));
    cam.lookAt(dragTarget);
    const controls = opts.getControls?.();
    if (controls?.target) {
      controls.target.copy(dragTarget);
      controls.update?.();
    }
  }

  function onPointerLeave() {
    pointer.set(2, 2);
    resetHoverVisual(hoveredFaceIndex);
    hoveredFaceIndex = -1;
    host.style.cursor = 'auto';
  }

  function onPointerDown(ev: PointerEvent) {
    const cam = opts.getCamera?.();
    if (!cam) return;
    const controls = opts.getControls?.();
    dragTarget = controls?.target?.clone?.() ?? new THREE.Vector3(0, 0, 0);
    const offset = cam.position.clone().sub(dragTarget);
    const spherical = new THREE.Spherical().setFromVector3(offset);
    dragRadius = spherical.radius;
    dragStartTheta = spherical.theta;
    dragStartPhi = spherical.phi;
    dragStartX = ev.clientX;
    dragStartY = ev.clientY;
    dragMoved = false;
    dragging = true;
    renderer.domElement.setPointerCapture?.(ev.pointerId);
    ev.stopPropagation();
  }

  function onPointerUp(ev: PointerEvent) {
    if (!dragging) return;
    dragging = false;
    renderer.domElement.releasePointerCapture?.(ev.pointerId);
  }

  function onClick(ev: MouseEvent) {
    if (dragMoved) return;
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.x = ((ev.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    pointer.y = -((ev.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const intersects = raycaster.intersectObjects(pickTargets, false);
    if (!intersects.length) return;
    ev.stopPropagation();
    const hit = intersects[0];
    const hot = hit.object?.userData?.hotZone ? hit.object.userData : null;
    if (hot) {
      const axis = hot.axis?.clone?.() ?? hot.viewDir?.clone?.();
      const viewDir = hot.viewDir?.clone?.() ?? axis?.clone?.();
      if (!axis || !viewDir) return;
      opts.onFocusAxis(axis, { kind: hot.kind, viewDir });
      return;
    }
    const materialIndex = hit.face?.materialIndex ?? hoveredFaceIndex;
    if (materialIndex < 0) return;
    const axis = faceAxes[materialIndex]?.clone?.();
    if (!axis) return;
    const local = pickCube.worldToLocal(hit.point.clone());
    const eps = 0.12;
    const faceMap = [
      { comp: 'x', sign: 1, others: ['y', 'z'] as const },
      { comp: 'x', sign: -1, others: ['y', 'z'] as const },
      { comp: 'y', sign: 1, others: ['x', 'z'] as const },
      { comp: 'y', sign: -1, others: ['x', 'z'] as const },
      { comp: 'z', sign: 1, others: ['x', 'y'] as const },
      { comp: 'z', sign: -1, others: ['x', 'y'] as const },
    ][materialIndex];
    if (!faceMap) {
      opts.onFocusAxis(axis, { kind: 'face', viewDir: axis.clone() });
      return;
    }
    const axisFromComp = (comp: 'x' | 'y' | 'z', sign: number) =>
      new THREE.Vector3(
        comp === 'x' ? sign : 0,
        comp === 'y' ? sign : 0,
        comp === 'z' ? sign : 0,
      );
    const nearAxes = faceMap.others
      .filter((comp) => half - Math.abs(local[comp]) <= eps)
      .map((comp) => axisFromComp(comp, local[comp] >= 0 ? 1 : -1));
    if (nearAxes.length >= 2) {
      const viewDir = axis.clone().add(nearAxes[0]).add(nearAxes[1]).normalize();
      opts.onFocusAxis(axis, { kind: 'corner', viewDir });
      return;
    }
    if (nearAxes.length === 1) {
      const viewDir = axis.clone().add(nearAxes[0]).normalize();
      opts.onFocusAxis(axis, { kind: 'edge', viewDir });
      return;
    }
    opts.onFocusAxis(axis, { kind: 'face', viewDir: axis.clone() });
  }

  renderer.domElement.addEventListener('pointermove', onPointerMove);
  renderer.domElement.addEventListener('pointerdown', onPointerDown);
  renderer.domElement.addEventListener('pointerup', onPointerUp);
  renderer.domElement.addEventListener('pointerleave', onPointerLeave);
  renderer.domElement.addEventListener('click', onClick);

  function animate() {
    if (disposed) return;
    rafId = requestAnimationFrame(animate);

    const mainCam = opts.getCamera?.();
    if (mainCam?.quaternion) gizmoRoot.quaternion.copy(mainCam.quaternion).invert();
    gizmoRoot.traverse((obj: any) => {
      if (!obj?.isMesh || !obj.userData?.isAxisLabel) return;
      const nLocal = obj.userData.normalLocal ?? new THREE.Vector3(0, 0, 1);
      const nWorld = nLocal.clone().applyQuaternion(obj.getWorldQuaternion(new THREE.Quaternion())).normalize();
      const pWorld = obj.getWorldPosition(new THREE.Vector3());
      const toCam = camera.position.clone().sub(pWorld).normalize();
      obj.visible = nWorld.dot(toCam) > 0.02;
    });
    raycaster.setFromCamera(pointer, camera);
    const intersects = raycaster.intersectObjects(pickTargets, false);
    const faceHit = intersects.find((it: any) => it.object === pickCube);
    const nextHoveredFace = faceHit?.face?.materialIndex ?? -1;
    if (nextHoveredFace !== hoveredFaceIndex) {
      resetHoverVisual(hoveredFaceIndex);
      hoveredFaceIndex = nextHoveredFace;
      applyHoverVisual(hoveredFaceIndex);
    }
    host.style.cursor = intersects.length > 0 ? 'pointer' : 'auto';

    renderer.render(scene, camera);
  }
  animate();

  const onResize = () => {
    if (disposed) return;
    renderer.setSize(104, 104, false);
    camera.aspect = 1;
    camera.updateProjectionMatrix();
  };
  window.addEventListener('resize', onResize);

  const disposeMaterial = (mat: any) => {
    if (!mat) return;
    if (Array.isArray(mat)) {
      mat.forEach(disposeMaterial);
      return;
    }
    const map = (mat as any).map;
    map?.dispose?.();
    mat.dispose?.();
  };

  return () => {
    if (disposed) return;
    disposed = true;
    if (rafId) cancelAnimationFrame(rafId);
    window.removeEventListener('resize', onResize);
    renderer.domElement.removeEventListener('pointermove', onPointerMove);
    renderer.domElement.removeEventListener('pointerdown', onPointerDown);
    renderer.domElement.removeEventListener('pointerup', onPointerUp);
    renderer.domElement.removeEventListener('pointerleave', onPointerLeave);
    renderer.domElement.removeEventListener('click', onClick);
    scene.traverse((obj: any) => {
      obj.geometry?.dispose?.();
      disposeMaterial(obj.material);
    });
    renderer.dispose?.();
    host.remove();
  };
}

function createAxisLabelSprite(label: string, color: string) {
  const canvas = document.createElement('canvas');
  canvas.width = 320;
  canvas.height = 136;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = 'rgba(0,0,0,0.62)';
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 3;
  const r = 16;
  ctx.beginPath();
  ctx.moveTo(r, 0);
  ctx.lineTo(canvas.width - r, 0);
  ctx.quadraticCurveTo(canvas.width, 0, canvas.width, r);
  ctx.lineTo(canvas.width, canvas.height - r);
  ctx.quadraticCurveTo(canvas.width, canvas.height, canvas.width - r, canvas.height);
  ctx.lineTo(r, canvas.height);
  ctx.quadraticCurveTo(0, canvas.height, 0, canvas.height - r);
  ctx.lineTo(0, r);
  ctx.quadraticCurveTo(0, 0, r, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.font = '700 74px "Roboto Condensed", "Roboto", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, canvas.width / 2, canvas.height / 2 + 2);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.needsUpdate = true;
  const mat = new THREE.SpriteMaterial({
    map,
    transparent: true,
    depthTest: false,
    depthWrite: false
  });
  return new THREE.Sprite(mat);
}

function installDomFallback(opts: {
  root: HTMLElement;
  onFocusAxis: (axis: any, detail?: { kind: 'face' | 'edge' | 'corner'; viewDir: any }) => void;
}) {
  const host = document.createElement('div');
  host.style.position = 'fixed';
  host.style.left = '14px';
  host.style.bottom = '14px';
  host.style.zIndex = '35';
  host.style.width = '96px';
  host.style.height = '96px';
  host.style.display = 'grid';
  host.style.gridTemplateColumns = 'repeat(3, 1fr)';
  host.style.gridTemplateRows = 'repeat(3, 1fr)';
  host.style.gap = '4px';
  host.style.padding = '6px';
  host.style.background = 'rgba(0,0,0,0.45)';
  host.style.border = '1px solid rgba(255,255,255,0.2)';
  host.style.borderRadius = '10px';
  host.style.backdropFilter = 'blur(2px)';

  const cells: Array<{ label: string; color: string; axis: any; pos: [number, number] }> = [
    { label: '+Y', color: '#4dd0e1', axis: new THREE.Vector3(0, 1, 0), pos: [1, 0] },
    { label: '+Z', color: '#1dd1a1', axis: new THREE.Vector3(0, 0, 1), pos: [1, 1] },
    { label: '+X', color: '#ff6b6b', axis: new THREE.Vector3(1, 0, 0), pos: [2, 1] }
  ];

  const listeners: Array<{ el: HTMLButtonElement; fn: (ev: MouseEvent) => void }> = [];
  for (const cell of cells) {
    const btn = document.createElement('button');
    btn.textContent = cell.label;
    btn.style.gridColumn = String(cell.pos[0] + 1);
    btn.style.gridRow = String(cell.pos[1] + 1);
    btn.style.border = '1px solid rgba(255,255,255,0.25)';
    btn.style.borderRadius = '6px';
    btn.style.background = cell.color;
    btn.style.color = '#111';
    btn.style.font = '700 12px/1 "Roboto Condensed", "Roboto", sans-serif';
    btn.style.cursor = 'pointer';
    btn.style.padding = '0';
    const onClick = (ev: MouseEvent) => {
      ev.stopPropagation();
      opts.onFocusAxis(cell.axis);
    };
    btn.addEventListener('click', onClick);
    listeners.push({ el: btn, fn: onClick });
    host.appendChild(btn);
  }
  opts.root.appendChild(host);
  return () => {
    listeners.forEach(({ el, fn }) => el.removeEventListener('click', fn));
    host.remove();
  };
}

function facesMaterials(options = DEFAULT_OPTIONS) {
  const facesCanvas = drawFaces(options);
  return options.text.map((_) => {
    const map = new THREE.CanvasTexture(facesCanvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.wrapS = THREE.RepeatWrapping;
    map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(0.5, 1 / 6);
    map.center.set(0, 0);
    map.anisotropy = 8;
    return new THREE.MeshBasicMaterial({ map });
  }).map((mat, i) => {
    (mat.map as any).offset.set(0, 1 - (i + 1) / 6);
    return mat;
  });
}

function drawFaces({
  text,
  resolution = 128,
  faceBackground = '#ffffff',
  textColor = '#222222',
  hoverBg = '#93D3EB',
  hoverText = '#222222'
} = DEFAULT_OPTIONS) {
  const canvas = document.createElement('canvas');
  canvas.width = resolution * 2;
  canvas.height = resolution * 6;
  const ctx = canvas.getContext('2d')!;

  function drawState(x: number, y: number, bg: string, fg: string, label: string) {
    ctx.fillStyle = bg;
    ctx.fillRect(x, y, resolution, resolution);
    ctx.fillStyle = fg;
    ctx.font = `bold ${resolution * 0.28}px "Roboto Condensed", "Roboto", Arial, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x + resolution / 2, y + resolution / 2);
  }

  text.forEach((face, index) => {
    const y = index * resolution;
    drawState(0, y, faceBackground, textColor, face);
    drawState(resolution, y, hoverBg, hoverText, face);
  });
  return canvas;
}

function roundedRectangle(w: number, h: number, r: number, s: number) {
  const wi = w / 2 - r;
  const hi = h / 2 - r;
  const ul = r / w;
  const ur = (w - r) / w;
  const vl = r / h;
  const vh = (h - r) / h;

  const positions = [wi, hi, 0, -wi, hi, 0, -wi, -hi, 0, wi, -hi, 0];
  const uvs = [ur, vh, ul, vh, ul, vl, ur, vl];
  const n = [
    3 * (s + 1) + 3,
    3 * (s + 1) + 4,
    s + 4,
    s + 5,
    2 * (s + 1) + 4,
    2,
    1,
    2 * (s + 1) + 3,
    3,
    4 * (s + 1) + 3,
    4,
    0
  ];
  const indices = [0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7, 8, 9, 10, 8, 10, 11].map((i) => n[i]);

  for (let i = 0; i < 4; i++) {
    const xc = i < 1 || i > 2 ? wi : -wi;
    const yc = i < 2 ? hi : -hi;
    const uc = i < 1 || i > 2 ? ur : ul;
    const vc = i < 2 ? vh : vl;

    for (let j = 0; j <= s; j++) {
      const phi = (Math.PI / 2) * (i + j / s);
      const cos = Math.cos(phi);
      const sin = Math.sin(phi);
      positions.push(xc + r * cos, yc + r * sin, 0);
      uvs.push(uc + ul * cos, vc + vl * sin);
      if (j < s) {
        const idx = (s + 1) * i + j + 4;
        indices.push(i, idx, idx + 1);
      }
    }
  }

  return new THREE.BufferGeometry()
    .setIndex(new THREE.BufferAttribute(new Uint32Array(indices), 1))
    .setAttribute('position', new THREE.BufferAttribute(new Float32Array(positions), 3))
    .setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uvs), 2));
}
