import * as THREE from 'three';
import { isMobileViewport } from './runtimeView.js';

const BACKGROUND_LAYER = 29;

export type SpaceBackgroundParams = {
  starsEnabled: boolean;
  starsBackEnabled: boolean;
  starsFrontEnabled: boolean;
  starsBackCount: number;
  starsFrontCount: number;
  starsIntensity: number;
  starsThreshold: number;
  starSizeMin: number;
  starSizeMax: number;
  starTwinkleSpeed: number;
  starColorCool: number | string | any;
  starColorMid: number | string | any;
  starColorWarm: number | string | any;
  milkyWayIntensity: number;
  nebulaIntensity: number;
  milkyWayPurple: number | string | any;
  milkyWayBlue: number | string | any;
  milkyWayOrange: number | string | any;
  nebulaColor: number | string | any;
  baseTopColor: number | string | any;
  baseMidColor: number | string | any;
  baseBottomColor: number | string | any;
};

const DEFAULT_SPACE_BACKGROUND_PARAMS: SpaceBackgroundParams = {
  starsEnabled: true,
  starsBackEnabled: true,
  starsFrontEnabled: true,
  starsBackCount: 5000,
  starsFrontCount: 2000,
  starsIntensity: 2.45,
  starsThreshold: 0.85,
  starSizeMin: 1.4,
  starSizeMax: 1.42,
  starTwinkleSpeed: 1.9,
  starColorCool: 0xc7e0ff,
  starColorMid: 0x989fc2,
  starColorWarm: 0xffc175,
  milkyWayIntensity: 1.25,
  nebulaIntensity: 0.9,
  milkyWayPurple: 0x6e59f4,
  milkyWayBlue: 0x3d7cff,
  milkyWayOrange: 0xf2a15e,
  nebulaColor: 0x102d80,
  baseTopColor: 0x0b1022,
  baseMidColor: 0x111938,
  baseBottomColor: 0x1a2148,
};

type SpaceRenderMode = 'fallback' | 'backgroundNode' | 'dome';
type SpaceLayerView = 'final' | 'stars' | 'milkyWay' | 'nebula' | 'base';

export type SpaceBackgroundController = {
  mesh: any;
  setParams: (patch: Partial<SpaceBackgroundParams>) => void;
  getParams: () => SpaceBackgroundParams;
  setRenderMode: (mode: SpaceRenderMode) => void;
  setLayerView: (layer: SpaceLayerView) => void;
  setFrameMode: (mode: 'cinematic' | 'galactic') => void;
  setTravelDirection: (dir: { x: number; y: number; strength?: number }) => void;
  setWarpBoost: (value: number) => void;
  getFrameMode: () => 'cinematic' | 'galactic';
  getRenderMode: () => SpaceRenderMode;
  getLayerView: () => SpaceLayerView;
};

function seededRandom(seed: number): () => number {
  let x = seed >>> 0;
  return () => {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    return ((x >>> 0) % 1000000) / 1000000;
  };
}

function createCanvasBackground(isMobile = false) {
  const canvas = document.createElement('canvas');
  canvas.width = 2048;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d', { alpha: false })!;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;

  const rnd = seededRandom(123456789);
  const MAX_FRONT_STARS = 2000;
  const MAX_BACK_STARS = 6000;

  const stars = Array.from({ length: MAX_FRONT_STARS }, () => {
    const u = rnd();
    const v = rnd();
    const theta = Math.acos(1 - 2 * u);
    const phi = v * Math.PI * 2;
    const sinT = Math.sin(theta);
    const dir = new THREE.Vector3(
      sinT * Math.cos(phi),
      Math.cos(theta),
      sinT * Math.sin(phi),
    ).normalize();
    const lon = Math.atan2(dir.z, dir.x);
    const lat = Math.asin(THREE.MathUtils.clamp(dir.y, -1, 1));
    return {
      u0: ((0.5 + lon / (Math.PI * 2)) % 1 + 1) % 1,
      v0: 0.5 - lat / Math.PI,
      cosLat: Math.max(0.22, Math.cos(lat)),
      sizeNorm: rnd(),
      phase: rnd() * Math.PI * 2,
      strength: 0.25 + rnd() * 0.75,
    };
  });

  const starsWhiteFar = Array.from({ length: MAX_BACK_STARS }, () => {
    const u = rnd();
    const v = rnd();
    const theta = Math.acos(1 - 2 * u);
    const phi = v * Math.PI * 2;
    const sinT = Math.sin(theta);
    const dir = new THREE.Vector3(
      sinT * Math.cos(phi),
      Math.cos(theta),
      sinT * Math.sin(phi),
    ).normalize();
    const lon = Math.atan2(dir.z, dir.x);
    const lat = Math.asin(THREE.MathUtils.clamp(dir.y, -1, 1));
    return {
      u0: ((0.5 + lon / (Math.PI * 2)) % 1 + 1) % 1,
      v0: 0.5 - lat / Math.PI,
      cosLat: Math.max(0.22, Math.cos(lat)),
      sizeNorm: rnd(),
      phase: rnd() * Math.PI * 2,
      strength: 0.15 + rnd() * 0.6,
    };
  });

  const nebulaBlobs = Array.from({ length: 32 }, () => ({
    x: rnd(),
    y: 0.15 + rnd() * 0.7,
    r: 50 + rnd() * 180,
    alpha: 0.06 + rnd() * 0.18,
  }));

  const draw = (
    params: SpaceBackgroundParams,
    layer: SpaceLayerView,
    timeSec: number,
    flow: {
      starsU: number;
      starsV: number;
      nebulaU: number;
      nebulaV: number;
      dirX: number;
      dirY: number;
      warp: number;
    },
  ) => {
    const w = canvas.width;
    const h = canvas.height;
    const drawBase = layer === 'base' || layer === 'final';
    const drawNebula = layer === 'nebula' || layer === 'final';
    const drawMilky = false;
    const drawStars =
      params.starsEnabled &&
      params.starsFrontEnabled &&
      (layer === 'stars' || layer === 'final');
    const drawWhiteBackStars =
      params.starsEnabled &&
      params.starsBackEnabled &&
      layer !== 'base';

    ctx.clearRect(0, 0, w, h);

    if (drawBase) {
      const top = new THREE.Color(params.baseTopColor as any);
      const mid = new THREE.Color(params.baseMidColor as any);
      const bottom = new THREE.Color(params.baseBottomColor as any);
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, `rgb(${Math.round(top.r * 255)}, ${Math.round(top.g * 255)}, ${Math.round(top.b * 255)})`);
      g.addColorStop(0.5, `rgb(${Math.round(mid.r * 255)}, ${Math.round(mid.g * 255)}, ${Math.round(mid.b * 255)})`);
      g.addColorStop(1, `rgb(${Math.round(bottom.r * 255)}, ${Math.round(bottom.g * 255)}, ${Math.round(bottom.b * 255)})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    } else {
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, w, h);
    }

    if (drawNebula) {
      const nebColor = new THREE.Color(params.nebulaColor as any);
      const nebRgb = `rgb(${Math.round(nebColor.r * 255)}, ${Math.round(nebColor.g * 255)}, ${Math.round(nebColor.b * 255)})`;
      const nebStrength = THREE.MathUtils.clamp(params.nebulaIntensity, 0, 5);
      for (const b of nebulaBlobs) {
        const x = ((((b.x + flow.nebulaU) % 1) + 1) % 1) * w;
        const y = THREE.MathUtils.clamp((b.y + flow.nebulaV), 0.0, 1.0) * h;
        const r = b.r * (0.8 + nebStrength * 0.22);
        const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
        grad.addColorStop(0, nebRgb.replace('rgb(', 'rgba(').replace(')', `, ${b.alpha * nebStrength})`));
        grad.addColorStop(1, nebRgb.replace('rgb(', 'rgba(').replace(')', ', 0)'));
        ctx.fillStyle = grad;
        ctx.fillRect(x - r, y - r, r * 2, r * 2);
      }
    }

    if (drawMilky) {
      // Milky Way layer intentionally disabled.
    }

    if (drawWhiteBackStars) {
      const starThresholdFactor = THREE.MathUtils.clamp((1.0 - params.starsThreshold) / 0.2, 0.05, 1.0);
      const starStrength = THREE.MathUtils.clamp(params.starsIntensity, 0, 5);
      const twinkleSpeed = THREE.MathUtils.clamp(params.starTwinkleSpeed, 0.0, 6.0);
      const twinkleBase = isMobile ? 0.82 : 0.55;
      const twinkleAmp = isMobile ? 0.18 : 0.45;
      const twinkleAlphaScale = isMobile ? 0.52 : 1.0;
      const backCount = THREE.MathUtils.clamp(Math.floor(params.starsBackCount), 0, starsWhiteFar.length);
      for (let i = 0; i < backCount; i += 1) {
        const s = starsWhiteFar[i]!;
        const twinkle = twinkleBase + twinkleAmp * Math.sin(timeSec * (twinkleSpeed * 0.65) + s.phase);
        const alpha = (0.04 + s.strength * 0.22) * twinkle * starStrength * starThresholdFactor * twinkleAlphaScale;
        if (alpha < 0.01) continue;
        const u = (((s.u0 + flow.starsU * 0.92) % 1) + 1) % 1;
        const v = THREE.MathUtils.clamp(s.v0 + flow.starsV * 0.9, 0, 1);
        const px = u * w;
        const py = v * h;
        const r = (0.08 + s.sizeNorm * 0.22) * (0.5 + starStrength * 0.14);
        const rx = Math.max(0.06, r * s.cosLat);
        const ry = Math.max(0.06, r);
        ctx.fillStyle = `rgba(255,255,255,${Math.min(alpha, 0.55)})`;
        if (rx <= 0.2 && ry <= 0.2) {
          ctx.fillRect(px, py, 1, 1);
        } else {
          ctx.beginPath();
          ctx.ellipse(px, py, rx, ry, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    if (drawStars) {
      const starThresholdFactor = THREE.MathUtils.clamp((1.0 - params.starsThreshold) / 0.2, 0.05, 1.0);
      const starStrength = THREE.MathUtils.clamp(params.starsIntensity, 0, 5);
      const twinkleSpeed = THREE.MathUtils.clamp(params.starTwinkleSpeed, 0.0, 6.0);
      const twinkleBase = isMobile ? 0.8 : 0.45;
      const twinkleAmp = isMobile ? 0.2 : 0.55;
      const twinkleAlphaScale = isMobile ? 0.5 : 1.0;
      const starSizeMin = THREE.MathUtils.clamp(Math.min(params.starSizeMin, params.starSizeMax), 0.02, 2.0);
      const starSizeMax = THREE.MathUtils.clamp(Math.max(params.starSizeMin, params.starSizeMax), 0.02, 2.5);
      const cool = new THREE.Color(params.starColorCool as any);
      const mid = new THREE.Color(params.starColorMid as any);
      const warm = new THREE.Color(params.starColorWarm as any);

      const frontCount = THREE.MathUtils.clamp(Math.floor(params.starsFrontCount), 0, stars.length);
      for (let i = 0; i < frontCount; i += 1) {
        const s = stars[i]!;
        const twinkle = twinkleBase + twinkleAmp * Math.sin(timeSec * twinkleSpeed + s.phase);
        const alpha = (0.08 + s.strength * 0.42) * twinkle * starStrength * starThresholdFactor * twinkleAlphaScale;
        if (alpha < 0.02) continue;
        const t = s.sizeNorm;
        const c = t < 0.5
          ? cool.clone().lerp(mid, t / 0.5)
          : mid.clone().lerp(warm, (t - 0.5) / 0.5);
        ctx.fillStyle = `rgba(${Math.round(c.r * 255)},${Math.round(c.g * 255)},${Math.round(c.b * 255)},${Math.min(alpha, 1)})`;
        const u = (((s.u0 + flow.starsU) % 1) + 1) % 1;
        const v = THREE.MathUtils.clamp(s.v0 + flow.starsV, 0, 1);
        const px = u * w;
        const py = v * h;
        const starBaseSize = THREE.MathUtils.lerp(starSizeMin, starSizeMax, s.sizeNorm);
        const r = starBaseSize * (0.25 + starStrength * 0.16);
        const rx = Math.max(0.08, r * s.cosLat);
        const ry = Math.max(0.08, r);
        if (rx <= 0.25 && ry <= 0.25) {
          ctx.fillRect(px, py, 1, 1);
        } else {
          ctx.beginPath();
          ctx.ellipse(px, py, rx, ry, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        if (flow.warp > 0.001) {
          const streakLen = (0.6 + s.sizeNorm * 1.8) * flow.warp;
          const sx = px - flow.dirX * streakLen;
          const sy = py - flow.dirY * streakLen;
          ctx.strokeStyle = `rgba(${Math.round(c.r * 255)},${Math.round(c.g * 255)},${Math.round(c.b * 255)},${Math.min(alpha * 0.5, 0.45)})`;
          ctx.lineWidth = Math.max(0.5, r * 0.45);
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(px, py);
          ctx.stroke();
        }
      }
    }

    texture.needsUpdate = true;
  };

  return { canvas, texture, draw };
}

export function installSpaceBackground(engine: any): SpaceBackgroundController {
  const scene = engine.getScene();
  const camera = engine.getCamera?.();

  const state: SpaceBackgroundParams = { ...DEFAULT_SPACE_BACKGROUND_PARAMS };
  const mobileViewport = isMobileViewport();
  const enforceMobileVisibilityProfile = () => {
    if (!mobileViewport) return;
    // Keep mobile GPU load low but guarantee visible background layers.
    state.starsEnabled = true;
    state.starsFrontEnabled = true;
    state.starsBackEnabled = false;
    state.starsFrontCount = Math.max(800, Math.min(1500, state.starsFrontCount));
    state.starsIntensity = Math.min(1.6, state.starsIntensity);
    state.starsThreshold = Math.max(0.9, state.starsThreshold);
    state.starTwinkleSpeed = Math.min(0.6, state.starTwinkleSpeed);
    state.nebulaIntensity = Math.min(0.7, state.nebulaIntensity);
  };
  enforceMobileVisibilityProfile();
  const canvasBg = createCanvasBackground(mobileViewport);
  scene.background = canvasBg.texture;
  const bgGeo = new THREE.SphereGeometry(1, 36, 24);
  const bgMat = new THREE.MeshBasicMaterial({
    map: canvasBg.texture,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: true,
    fog: false,
    toneMapped: false,
    transparent: false,
    color: 0xffffff,
  });
  const bgMesh = new THREE.Mesh(bgGeo, bgMat);
  bgMesh.frustumCulled = false;
  bgMesh.renderOrder = -10000;
  bgMesh.layers.set(BACKGROUND_LAYER);
  bgMesh.visible = false;
  scene.add(bgMesh);
  engine.setBackgroundLayer?.(null);

  // Legacy-compatible state fields kept for existing GUI bindings.
  let renderMode: SpaceRenderMode = 'dome';
  let layerView: SpaceLayerView = 'final';
  let frameMode: 'cinematic' | 'galactic' = 'cinematic';
  let savedCinematicStarsBackEnabled = state.starsBackEnabled;
  let savedCinematicStarsFrontCount = state.starsFrontCount;
  let elapsedSec = 0;
  let prevElapsedSec = 0;
  let lastCanvasDrawAt = -999;
  let canvasDirty = true;
  let starsFlowU = 0;
  let starsFlowV = 0;
  let nebulaFlowU = 0;
  let nebulaFlowV = 0;
  let travelDirX = -1;
  let travelDirY = 0;
  let travelStrength = 1;
  let targetTravelStrength = 1;
  let warpBoost = 0;
  let targetWarpBoost = 0;

  const snapshot = () => ({
    renderMode,
    layerView,
    frameMode,
    meshMaterial: bgMat.type,
    meshVisible: bgMesh.visible,
    canvasDirty,
    canvasSize: { w: canvasBg.canvas.width, h: canvasBg.canvas.height },
  });

  const setParams = (patch: Partial<SpaceBackgroundParams>) => {
    Object.assign(state, patch);
    enforceMobileVisibilityProfile();
    canvasDirty = true;
  };

  engine.onTick((_dt: number, elapsed: number) => {
    if (camera) {
      bgMesh.position.copy(camera.position);
      const r = Math.max(1000, (camera.far ?? 100000) * 0.85);
      bgMesh.scale.setScalar(r);
    }
    elapsedSec = elapsed * 0.001;
    const dt = Math.max(0, elapsedSec - prevElapsedSec);
    prevElapsedSec = elapsedSec;

    const strengthLerp = 1 - Math.exp(-dt / 0.25);
    travelStrength = THREE.MathUtils.lerp(travelStrength, targetTravelStrength, strengthLerp);
    warpBoost = THREE.MathUtils.lerp(warpBoost, targetWarpBoost, strengthLerp);
    const speedScale = frameMode === 'galactic'
      ? THREE.MathUtils.clamp(0.8 + travelStrength * 1.6, 0.4, 3.8)
      : THREE.MathUtils.clamp(0.55 + travelStrength * 0.8, 0.35, 2.4);

    const starsFlowSpeed = (frameMode === 'galactic' ? 0.0048 : 0.0016) * speedScale;
    const nebulaFlowSpeed = (frameMode === 'galactic' ? 0.0016 : 0.0006) * speedScale;
    starsFlowU = (starsFlowU + dt * starsFlowSpeed * travelDirX) % 1;
    nebulaFlowU = (nebulaFlowU + dt * nebulaFlowSpeed * travelDirX) % 1;
    starsFlowV = dt * starsFlowSpeed * 0.28 * travelDirY + Math.sin(elapsedSec * 0.11) * 0.0005;
    nebulaFlowV = dt * nebulaFlowSpeed * 0.18 * travelDirY + Math.sin(elapsedSec * 0.05) * 0.0002;

    const drawInterval = frameMode === 'galactic' ? 0.05 : 0.12;
    if (canvasDirty || elapsedSec - lastCanvasDrawAt > drawInterval) {
      canvasBg.draw(state, layerView, elapsedSec, {
        starsU: starsFlowU,
        starsV: starsFlowV,
        nebulaU: nebulaFlowU,
        nebulaV: nebulaFlowV,
        dirX: travelDirX,
        dirY: travelDirY,
        warp: frameMode === 'galactic' ? THREE.MathUtils.clamp(warpBoost, 0, 1) * 2.2 : 0,
      });
      canvasDirty = false;
      lastCanvasDrawAt = elapsedSec;
    }

    const gv: any = globalThis as any;
    if (gv.__DEBUG_SPACE_BG__ === true) {
      const now = performance.now();
      if (!gv.__DEBUG_SPACE_BG_LAST__ || now - gv.__DEBUG_SPACE_BG_LAST__ > 1000) {
        gv.__DEBUG_SPACE_BG_LAST__ = now;
        console.log('[SPACE BG DEBUG]', snapshot());
      }
    }
  });

  if (typeof window !== 'undefined') {
    const gv: any = globalThis as any;
    gv.__SOLBIT_SPACE_BG__ = {
      get params() {
        return { ...state };
      },
      set: (patch: Partial<SpaceBackgroundParams>) => setParams(patch),
      setRenderMode: (mode: SpaceRenderMode) => {
        // Dome/backgroundNode/fallback are deprecated; keep this for GUI compatibility.
        renderMode = mode;
        scene.background = canvasBg.texture;
        canvasDirty = true;
        console.log('[SPACE BG DEBUG] setRenderMode', mode, snapshot());
      },
      setLayerView: (layer: SpaceLayerView) => {
        layerView = layer;
        canvasDirty = true;
        console.log('[SPACE BG DEBUG] setLayerView', layer, snapshot());
      },
      setFrameMode: (mode: 'cinematic' | 'galactic') => {
        if (mode === 'galactic' && frameMode !== 'galactic') {
          savedCinematicStarsBackEnabled = state.starsBackEnabled;
          savedCinematicStarsFrontCount = state.starsFrontCount;
          state.starsBackEnabled = false;
          state.starsFrontCount = 500;
        } else if (mode === 'cinematic' && frameMode !== 'cinematic') {
          state.starsBackEnabled = mobileViewport ? false : savedCinematicStarsBackEnabled;
          state.starsFrontCount = savedCinematicStarsFrontCount;
        }
        enforceMobileVisibilityProfile();
        frameMode = mode;
        canvasDirty = true;
        console.log('[SPACE BG DEBUG] setFrameMode', mode, snapshot());
      },
      setTravelDirection: (dir: { x: number; y: number; strength?: number }) => {
        const x = Number.isFinite(dir?.x) ? dir.x : 0;
        const y = Number.isFinite(dir?.y) ? dir.y : 0;
        const s = Number.isFinite(dir?.strength as number) ? Number(dir?.strength) : 1;
        const m = Math.hypot(x, y);
        if (m > 1e-6) {
          travelDirX = x / m;
          travelDirY = y / m;
        }
        targetTravelStrength = THREE.MathUtils.clamp(s, 0.25, 4.0);
      },
      setWarpBoost: (value: number) => {
        targetWarpBoost = THREE.MathUtils.clamp(value, 0, 1);
      },
      getFrameMode: () => frameMode,
      getRenderMode: () => renderMode,
      getLayerView: () => layerView,
      snapshot: () => snapshot(),
      forceVisible: () => {
        setParams({ starsIntensity: 4.0, milkyWayIntensity: 3.0, nebulaIntensity: 2.0, starsThreshold: 0.88 });
        console.log('[SPACE BG DEBUG] forceVisible', snapshot());
      },
      forceSolid: () => {
        scene.background = new THREE.Color('#3b2a6d');
        console.log('[SPACE BG DEBUG] forceSolid', snapshot());
      },
      resetProcedural: () => {
        renderMode = 'dome';
        layerView = 'final';
        scene.background = canvasBg.texture;
        setParams({});
        canvasDirty = true;
        console.log('[SPACE BG DEBUG] resetProcedural', snapshot());
      },
      flatBlue: () => {
        scene.background = new THREE.Color('#264499');
        console.log('[SPACE BG DEBUG] flatBlue', snapshot());
      },
    };
  }

  return {
    mesh: bgMesh,
    setParams,
    getParams: () => ({ ...state }),
    setRenderMode: (mode) => {
      renderMode = mode;
      scene.background = canvasBg.texture;
      canvasDirty = true;
    },
    setLayerView: (layer) => {
      layerView = layer;
      canvasDirty = true;
    },
    setFrameMode: (mode) => {
      if (mode === 'galactic' && frameMode !== 'galactic') {
        savedCinematicStarsBackEnabled = state.starsBackEnabled;
        savedCinematicStarsFrontCount = state.starsFrontCount;
        state.starsBackEnabled = false;
        state.starsFrontCount = 500;
      } else if (mode === 'cinematic' && frameMode !== 'cinematic') {
        state.starsBackEnabled = mobileViewport ? false : savedCinematicStarsBackEnabled;
        state.starsFrontCount = savedCinematicStarsFrontCount;
      }
      enforceMobileVisibilityProfile();
      frameMode = mode;
      canvasDirty = true;
    },
    setTravelDirection: (dir) => {
      const x = Number.isFinite(dir?.x) ? dir.x : 0;
      const y = Number.isFinite(dir?.y) ? dir.y : 0;
      const s = Number.isFinite(dir?.strength as number) ? Number(dir?.strength) : 1;
      const m = Math.hypot(x, y);
      if (m > 1e-6) {
        travelDirX = x / m;
        travelDirY = y / m;
      }
      targetTravelStrength = THREE.MathUtils.clamp(s, 0.25, 4.0);
    },
    setWarpBoost: (value) => {
      targetWarpBoost = THREE.MathUtils.clamp(value, 0, 1);
    },
    getFrameMode: () => frameMode,
    getRenderMode: () => renderMode,
    getLayerView: () => layerView,
  };
}
