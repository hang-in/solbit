import * as THREE from 'three';
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';
import { WebGLRenderer } from 'three/src/renderers/WebGLRenderer.js';

const DEFAULT_OPTIONS = {
  text: ['-X', '+Y', '+Z', '+X', '-Y', '-Z'],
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

export function installCornerGizmoOverlay(opts: {
  root: HTMLElement;
  onFocusAxis: (axis: any) => void;
  getCamera?: () => any;
  getControls?: () => any;
}) {
  const coarse = window.matchMedia?.('(pointer: coarse)')?.matches ?? false;
  const narrow = window.matchMedia?.('(max-width: 1024px)')?.matches ?? false;
  const touch = (navigator as any)?.maxTouchPoints > 0;
  const uaMobile =
    /Android|iPhone|iPad|iPod|Mobile|webOS|BlackBerry|IEMobile|Opera Mini/i.test(
      navigator.userAgent ?? ''
    );
  if (coarse || narrow || touch || uaMobile) return;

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
    installDomFallback(opts);
    return;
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

  // Edge cage to keep cube silhouette readable even when face plates are inset.
  const edgeGeom = new THREE.EdgesGeometry(new THREE.BoxGeometry(2.02, 2.02, 2.02));
  const edgeMat = new THREE.LineBasicMaterial({
    color: 0x9fb4c9,
    transparent: true,
    opacity: 0.95
  });
  const edgeLines = new THREE.LineSegments(edgeGeom, edgeMat);
  gizmoRoot.add(edgeLines);

  const planeGeometry = roundedRectangle(2, 2, DEFAULT_OPTIONS.radius, DEFAULT_OPTIONS.smoothness);
  const planeMaterials = facesMaterials(DEFAULT_OPTIONS);
  const planes: any[] = [];
  const circles: any[] = [];
  let bgPlanesGeometry: any = null;

  for (let i = 0; i < 6; i++) {
    const i4 = i * 4;
    const posComponent = FACE_TRANSFORMS[i4] as 0 | 1 | 2;
    const posValue = FACE_TRANSFORMS[i4 + 1];
    const rotComponent = FACE_TRANSFORMS[i4 + 2] as 0 | 1 | 2;
    const rotValue = FACE_TRANSFORMS[i4 + 3];

    const plane = new THREE.Mesh(planeGeometry, planeMaterials[i]);
    plane.position[AXIS[posComponent]] = posValue;
    plane.rotation[AXIS[rotComponent]] = rotValue;
    plane.scale.setScalar(0.9);
    plane.userData = {
      type: 'plane',
      axis: FACE_AXES[i].clone()
    };
    gizmoRoot.add(plane);
    planes.push(plane);

    const bgGeom = planeGeometry.clone();
    plane.updateMatrix();
    bgGeom.applyMatrix4(plane.matrix);
    bgPlanesGeometry = bgPlanesGeometry ? (BufferGeometryUtils as any).mergeGeometries([bgPlanesGeometry, bgGeom]) : bgGeom;
  }

  const bgPlanesMaterial = new THREE.MeshBasicMaterial({
    color: DEFAULT_OPTIONS.cubeBackground,
    side: THREE.BackSide
  });
  if (bgPlanesGeometry) gizmoRoot.add(new THREE.Mesh(bgPlanesGeometry, bgPlanesMaterial));

  const circleGeometry = new THREE.CircleGeometry(0.2, 28);
  for (let i = 0, l = CORNER_POSITIONS.length / 3; i < l; i++) {
    const i3 = i * 3;
    const x = CORNER_POSITIONS[i3];
    const y = CORNER_POSITIONS[i3 + 1];
    const z = CORNER_POSITIONS[i3 + 2];

    const circle = new THREE.Mesh(
      circleGeometry,
      new THREE.MeshBasicMaterial({ color: DEFAULT_OPTIONS.circleColor })
    );
    circle.position.set(x, y, z);
    const axis = new THREE.Vector3(x, y, z).normalize();
    circle.lookAt(circle.position.clone().add(axis));
    circle.userData = { type: 'corner', axis };
    gizmoRoot.add(circle);
    circles.push(circle);
  }

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2(2, 2);
  let hovered: any = null;
  let dragging = false;
  let dragMoved = false;
  let dragStartX = 0;
  let dragStartY = 0;
  let dragStartTheta = 0;
  let dragStartPhi = 0;
  let dragTarget = new THREE.Vector3();
  let dragRadius = 0;
  let disposed = false;

  function resetHoverVisual(target: any) {
    if (!target) return;
    const t: any = target;
    if (t.userData?.type === 'plane') t.material.map.offset.x = 0;
    if (t.userData?.type === 'corner') t.material.color.set(DEFAULT_OPTIONS.circleColor);
  }

  function applyHoverVisual(target: any) {
    if (!target) return;
    const t: any = target;
    if (t.userData?.type === 'plane') t.material.map.offset.x = 0.5;
    if (t.userData?.type === 'corner') t.material.color.set(DEFAULT_OPTIONS.circleHoverColor);
  }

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
    resetHoverVisual(hovered);
    hovered = null;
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
    if (!hovered) return;
    ev.stopPropagation();
    const axis = hovered.userData?.axis?.clone?.();
    if (!axis) return;
    opts.onFocusAxis(axis);
  }

  renderer.domElement.addEventListener('pointermove', onPointerMove);
  renderer.domElement.addEventListener('pointerdown', onPointerDown);
  renderer.domElement.addEventListener('pointerup', onPointerUp);
  renderer.domElement.addEventListener('pointerleave', onPointerLeave);
  renderer.domElement.addEventListener('click', onClick);

  function animate() {
    if (disposed) return;
    requestAnimationFrame(animate);

    const mainCam = opts.getCamera?.();
    if (mainCam?.quaternion) gizmoRoot.quaternion.copy(mainCam.quaternion).invert();

    raycaster.setFromCamera(pointer, camera);
    const intersects = raycaster.intersectObjects([...planes, ...circles], false);
    const nextHovered = intersects[0]?.object ?? null;
    if (nextHovered !== hovered) {
      resetHoverVisual(hovered);
      hovered = nextHovered;
      applyHoverVisual(hovered);
      host.style.cursor = hovered ? 'pointer' : 'auto';
    }

    renderer.render(scene, camera);
  }
  animate();

  window.addEventListener('resize', () => {
    if (disposed) return;
    renderer.setSize(104, 104, false);
    camera.aspect = 1;
    camera.updateProjectionMatrix();
  });
}

function installDomFallback(opts: {
  root: HTMLElement;
  onFocusAxis: (axis: any) => void;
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
    { label: '-X', color: '#ff9f43', axis: new THREE.Vector3(-1, 0, 0), pos: [0, 1] },
    { label: '+Z', color: '#1dd1a1', axis: new THREE.Vector3(0, 0, 1), pos: [1, 1] },
    { label: '+X', color: '#ff6b6b', axis: new THREE.Vector3(1, 0, 0), pos: [2, 1] },
    { label: '-Y', color: '#54a0ff', axis: new THREE.Vector3(0, -1, 0), pos: [1, 2] },
    { label: '-Z', color: '#feca57', axis: new THREE.Vector3(0, 0, -1), pos: [2, 2] }
  ];

  for (const cell of cells) {
    const btn = document.createElement('button');
    btn.textContent = cell.label;
    btn.style.gridColumn = String(cell.pos[0] + 1);
    btn.style.gridRow = String(cell.pos[1] + 1);
    btn.style.border = '1px solid rgba(255,255,255,0.25)';
    btn.style.borderRadius = '6px';
    btn.style.background = cell.color;
    btn.style.color = '#111';
    btn.style.font = '600 10px/1 sans-serif';
    btn.style.cursor = 'pointer';
    btn.style.padding = '0';
    btn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      opts.onFocusAxis(cell.axis);
    });
    host.appendChild(btn);
  }
  opts.root.appendChild(host);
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
    ctx.font = `bold ${resolution * 0.28}px Arial`;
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
