import * as THREE from 'three';
import { scaleOrbitRadiusPower } from '../entities/scale.js';
import {
  GALACTIC_FRAME_DEFAULTS,
  computeHelixOffset,
  getGalacticFrameTransforms,
  getOrbitRadiusForPlanet
} from './galacticFrame.js';
import { getTrailSamplingProfile } from './visualMath.js';

function v3(v: any) {
  return { x: Number(v?.x ?? 0), y: Number(v?.y ?? 0), z: Number(v?.z ?? 0) };
}

function isDebugFocusEnabled() {
  const gv: any = globalThis as any;
  return gv.__DEBUG_FOCUS__ !== undefined ? Boolean(gv.__DEBUG_FOCUS__) : false;
}

function debugFocusLog(payload: Record<string, any>) {
  if (!isDebugFocusEnabled()) return;
  console.log('[FOCUS DEBUG]', JSON.stringify(payload));
}

function computeUmbraAttenuation(params: {
  sunPos: any;
  occluderPos: any;
  targetPos: any;
  occluderRadius: number;
}) {
  const { sunPos, occluderPos, targetPos, occluderRadius } = params;
  const ray = targetPos.clone().sub(sunPos);
  const rayLenSq = ray.lengthSq();
  if (rayLenSq < 1e-8) return 1.0;
  const toOcc = occluderPos.clone().sub(sunPos);
  const t = toOcc.dot(ray) / rayLenSq;
  // Occluder must lie between sun and target to cast shadow on target.
  if (t <= 0 || t >= 1) return 1.0;
  const closest = sunPos.clone().add(ray.clone().multiplyScalar(t));
  const d = occluderPos.distanceTo(closest);
  // Soft penumbra-like falloff around Earth radius.
  const hard = occluderRadius * 0.95;
  const soft = occluderRadius * 1.35;
  if (d <= hard) return 0.18;
  if (d >= soft) return 1.0;
  const k = (d - hard) / Math.max(1e-6, soft - hard);
  return THREE.MathUtils.lerp(0.18, 1.0, k);
}

const THETA_MAX_FROM_BACK_DEG = 45;
const THETA_MAX_FROM_BACK_RAD = THREE.MathUtils.degToRad(THETA_MAX_FROM_BACK_DEG);
const DOT_MAX_FROM_BACK = -Math.cos(THETA_MAX_FROM_BACK_RAD);
// Planet spin shown at ~1/10 of physical "spins per orbit" ratio.
// Earth target ~= 36.5 spins per orbit (instead of ~365).
const PLANET_ROTATION_SCALE = 0.03;
const MOON_SEMIMAJOR_METERS = 384_400_000;
const MOON_TO_VENUS_EARTH_DISTANCE_RATIO = 108;
const PHOBOS_TO_EARTH_MOON_RATIO = 0.72;
const DEIMOS_TO_EARTH_MOON_RATIO = 0.88;
const IO_TO_EARTH_MOON_RATIO = 0.95;
const EUROPA_TO_EARTH_MOON_RATIO = 1.2;
const GANYMEDE_TO_EARTH_MOON_RATIO = 1.6;
const CALLISTO_TO_EARTH_MOON_RATIO = 2.15;
const MIMAS_TO_EARTH_MOON_RATIO = 0.48;
const ENCELADUS_TO_EARTH_MOON_RATIO = 0.62;
const TETHYS_TO_EARTH_MOON_RATIO = 0.77;
const DIONE_TO_EARTH_MOON_RATIO = 0.98;
const RHEA_TO_EARTH_MOON_RATIO = 1.37;
const TITAN_TO_EARTH_MOON_RATIO = 3.18;
const HYPERION_TO_EARTH_MOON_RATIO = 3.85;
const IAPETUS_TO_EARTH_MOON_RATIO = 9.26;
const PHOEBE_TO_EARTH_MOON_RATIO = 33.7;
const MOON_VISUAL_ORBIT_SCALE = 0.224;
const MARS_SATELLITE_VISUAL_ORBIT_SCALE = 0.02;
const JUPITER_SATELLITE_VISUAL_ORBIT_SCALE = 0.028;
const SATURN_SATELLITE_VISUAL_ORBIT_SCALE = 0.022;
const BINARY_HIGH_SPEED_RATIO_BOOST = 2.5;
const M_SPEED_ORBIT_BOOST_REFERENCE = 0.5;
const H_SPEED_THRESHOLD = 2.0;
const UH_SPEED_THRESHOLD = 4.0;
const MOBILE_LOW_FPS_THRESHOLD = 55;
const OUTER_PLANET_NAMES = new Set(['Jupiter', 'Saturn', 'Uranus', 'Neptune', 'Pluto']);
const GALACTIC_OUTER_COMPRESS_FROM_JUPITER = new Set(['Saturn', 'Uranus', 'Neptune']);
const GALACTIC_OUTER_SPACING_FROM_JUPITER_SCALE = 0.5;
const GALACTIC_JUPITER_INWARD_SHIFT = 60;
const INNER_PLANET_NAMES = new Set(['Mercury', 'Venus', 'Earth', 'Mars']);
const BINARY_PLUTO_SYSTEM = new Set(['Pluto', 'Charon']);
const GALACTIC_H_OUTER_SUBSTEP_HOLD_FRAMES = 10;
const SATELLITE_BODY_NAMES = new Set([
  'Moon',
  'Phobos',
  'Deimos',
  'Io',
  'Europa',
  'Ganymede',
  'Callisto',
  'Mimas',
  'Enceladus',
  'Tethys',
  'Dione',
  'Rhea',
  'Titan',
  'Hyperion',
  'Iapetus',
  'Phoebe',
]);

export function registerSimulationTick(opts: {
  engine: any;
  sync: any;
  sun: any;
  planets: Map<string, any>;
  state: any;
  timeParams: any;
  cineParams: any;
  getTrailParams: () => any;
  cameraParams: any;
  frameParams: any;
  getOrbitRatioNormalized: (name: string) => number;
  getPlanetOrbitBoost: (name: string, orbitSpeedBoost: number) => number;
  getOrbitDistanceMultiplier: (name: string, distanceScaleFactor: number) => number;
  baseVisualRotation: number;
  cameraController: any;
  getFocusBodyRenderRadius: (bodyName: string) => number;
  onUnfocus: () => void;
  isMotionFreezeActive?: () => boolean;
  onFollowTargetUpdate?: () => void;
  onRenderShaderPanel?: () => void;
}) {
  const isMobileViewport = (() => {
    if (typeof window === 'undefined') return false;
    const coarse = window.matchMedia?.('(pointer: coarse)')?.matches ?? false;
    const narrow = window.innerWidth <= 900;
    const touch = (navigator as any)?.maxTouchPoints > 0;
    const uaMobile = /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '');
    return coarse || narrow || touch || uaMobile;
  })();
  let visualEpochMs = opts.state.syncedTime;
  let frames = 0;
  let acc = 0;
  let last = performance.now();
  let renderFrameBlend = opts.frameParams.mode === 'galactic' ? 1 : 0;
  let lastFrameMode = opts.frameParams.mode;
  let modeSwitchTrailHoldFrames = 0;
  let modeSwitchTrailHoldUntilSettled = false;
  let seedTrailsAfterRelease = false;
  let trailSubstepStabilizeUntilMs = 0;
  let trailModeWarmupUntilMs = 0;
  let galacticTrailDelayUntilMs = 0;
  let wasInGalacticTrailDelay = false;
  let focusDebugFramesRemaining = 0;
  let focusDebugBody = '';
  let lastFocusSampleLogMs = -1e9;
  const focusCameraEnabled = false;
  let lastPlanetLightLogMs = -1e9;
  let prevPlutoBarycenterRaw: any = null;

  const planetRawPositions = new Map<string, any>();
  const prevPlanetTrailRawPositions = new Map<string, any>();
  const trailSubstepLatch = new Map<string, boolean>();
  const trailSubstepHoldFrames = new Map<string, number>();

  opts.engine.onTick((dt: number) => {
    const rawDtMs = Math.max(0, Number(dt || 0));
    const clampedDtMs = Math.min(rawDtMs, 120);
    const largeFrameGap = rawDtMs > 160;
    const motionFreeze = Boolean(opts.isMotionFreezeActive?.());
    const effectiveOrbitSpeedBoost = motionFreeze ? 0 : opts.timeParams.orbitSpeedBoost;
    const effectiveRotationSpeedBoost = motionFreeze ? 0 : Math.max(0, opts.timeParams.rotationSpeedBoost ?? 1);
    const effectiveOrbitVisibilityBoost = motionFreeze ? 0 : opts.timeParams.orbitVisibilityBoost;
    const isHighSpeedPreset = effectiveOrbitSpeedBoost >= 1;
    const galacticSpinDamping =
      opts.frameParams.mode === 'galactic'
        ? (effectiveOrbitSpeedBoost >= UH_SPEED_THRESHOLD ? 0.62 : effectiveOrbitSpeedBoost >= H_SPEED_THRESHOLD ? 0.78 : 1)
        : 1;
    const getOuterPlanetSpinOrbitBoost = (planetName: string, orbitProfileBoost: number) => {
      if (!isHighSpeedPreset || !OUTER_PLANET_NAMES.has(planetName)) return orbitProfileBoost;
      // High-speed compression: keep outer-planet spin slower than M for readability.
      const mBaseBoost = Math.max(
        0.001,
        opts.getPlanetOrbitBoost(planetName, M_SPEED_ORBIT_BOOST_REFERENCE),
      );
      const compressed = Math.max(0.001, Math.min(mBaseBoost * 0.78, orbitProfileBoost * 0.14));
      if (opts.frameParams.mode === 'galactic' && effectiveOrbitSpeedBoost >= UH_SPEED_THRESHOLD) {
        return compressed * 0.72;
      }
      return compressed;
    };
    const getSatelliteOrbitProfileBoost = (parentName: string) => {
      if (motionFreeze) return 0;
      let parentBaseBoost = Math.max(
        0.001,
        opts.getPlanetOrbitBoost(parentName, effectiveOrbitSpeedBoost)
      );
      if (isHighSpeedPreset && (parentName === 'Mars' || parentName === 'Jupiter' || parentName === 'Saturn')) {
        // Keep Mars/Jupiter/Saturn satellites from over-spinning at H by capping under M baseline.
        const mBaseBoost = Math.max(
          0.001,
          opts.getPlanetOrbitBoost(parentName, M_SPEED_ORBIT_BOOST_REFERENCE),
        );
        parentBaseBoost = Math.max(
          0.001,
          Math.min(mBaseBoost * (parentName === 'Saturn' ? 0.78 : 0.85), parentBaseBoost * 0.2),
        );
      }
      if (parentName === 'Earth') {
        // Target Moon ~= 3 orbits per Earth orbit.
        return Math.max(0.001, parentBaseBoost * MOON_VISUAL_ORBIT_SCALE);
      }
      if (parentName === 'Mars') {
        // Half of previous Mars-moon visual speed.
        return Math.max(0.001, parentBaseBoost * MARS_SATELLITE_VISUAL_ORBIT_SCALE);
      }
      if (parentName === 'Jupiter') {
        // 30% slower than previous Jupiter-moon visual speed.
        const base = Math.max(0.001, parentBaseBoost * JUPITER_SATELLITE_VISUAL_ORBIT_SCALE);
        if (opts.frameParams.mode === 'galactic' && effectiveOrbitSpeedBoost >= UH_SPEED_THRESHOLD) {
          return base * 0.72;
        }
        return base;
      }
      if (parentName === 'Saturn') {
        const base = Math.max(0.001, parentBaseBoost * SATURN_SATELLITE_VISUAL_ORBIT_SCALE);
        if (opts.frameParams.mode === 'galactic' && effectiveOrbitSpeedBoost >= UH_SPEED_THRESHOLD) {
          return base * 0.68;
        }
        return base;
      }
      if (opts.frameParams.mode === 'galactic' && effectiveOrbitSpeedBoost >= UH_SPEED_THRESHOLD) {
        return parentBaseBoost * 0.78;
      }
      return parentBaseBoost;
    };

    const trailParams = opts.getTrailParams();
    const galacticDriftTimeScale = opts.frameParams.mode === 'galactic' ? 0.1 : 1.0;
    const galacticCurveTimeScale = opts.frameParams.mode === 'galactic' ? 0.55 : 1.0;
    if (opts.frameParams.mode !== lastFrameMode) {
      lastFrameMode = opts.frameParams.mode;
      modeSwitchTrailHoldFrames = 8;
      modeSwitchTrailHoldUntilSettled = true;
      seedTrailsAfterRelease = false;
      trailSubstepStabilizeUntilMs = performance.now() + 1100;
      trailModeWarmupUntilMs = 0;
      galacticTrailDelayUntilMs =
        opts.frameParams.mode === 'galactic' ? performance.now() + 2000 : 0;
      wasInGalacticTrailDelay = false;
      // Hard clear immediately when mode value changes, independent of UI path.
      opts.sun.resetTrail?.();
      opts.planets.forEach((planet) => planet.resetTrail?.());
      prevPlutoBarycenterRaw = null;
    }
    if (focusCameraEnabled) opts.cameraController.tickFocusGrace(clampedDtMs);
    const targetSyncedTime = opts.sync.getSyncedTime();
    const deltaSimSeconds = Math.max(0, clampedDtMs / 1000) * opts.engine.getTimeScale();
    const nowPerf = performance.now();
    const syncHoldUntilMs = Math.max(0, Number(opts.state.syncCatchupHoldUntilMs ?? 0));
    const syncMaxStepMs = Math.max(1, Number(opts.state.syncCatchupMaxStepMs ?? 22));
    const syncDeltaMs = targetSyncedTime - visualEpochMs;
    const syncPullMs =
      nowPerf < syncHoldUntilMs
        ? 0
        : THREE.MathUtils.clamp(syncDeltaMs * 0.02, -syncMaxStepMs, syncMaxStepMs);
    visualEpochMs += deltaSimSeconds * 1000;
    visualEpochMs += syncPullMs;
    const galacticEpochMs = visualEpochMs * galacticCurveTimeScale;

    opts.state.syncedTime = visualEpochMs;
    opts.state.syncedTimeStr = new Date(visualEpochMs).toISOString().replace('T', ' ').replace('Z', ' UTC');
    opts.sun.setSyncedTime(visualEpochMs);
    const pendingTrailResetFrames = Math.max(0, Number(opts.state.pendingTrailFullResetFrames ?? 0));
    const trailsPaused =
      performance.now() < Math.max(0, Number(opts.state.trailsPausedUntilMs ?? 0));

    opts.sun.update(
      deltaSimSeconds,
      opts.getOrbitRatioNormalized('Sun') * opts.timeParams.orbitSpeedBoost * galacticDriftTimeScale,
      {
      perspectiveBaseScale: trailParams.perspectiveBaseScale,
      perspectiveContrast: trailParams.perspectiveContrast
      }
    );

    const sunWorldPos = opts.sun.mesh.position.clone();
    const blendK = 1 - Math.exp(-clampedDtMs / 320);
    const targetBlend = opts.frameParams.mode === 'galactic' ? 1 : 0;
    renderFrameBlend = THREE.MathUtils.lerp(renderFrameBlend, targetBlend, blendK);
    if (modeSwitchTrailHoldUntilSettled && Math.abs(renderFrameBlend - targetBlend) <= 0.015) {
      modeSwitchTrailHoldUntilSettled = false;
      // Classic mode can seed immediately after blend settles.
      // Galactic mode waits for explicit delay gate below.
      if (opts.frameParams.mode !== 'galactic') {
        seedTrailsAfterRelease = true;
        // After releasing hold, keep a short warmup where trail points are pushed without bend.
        trailModeWarmupUntilMs = performance.now() + 1400;
      }
    }
    const inGalacticTrailDelay =
      opts.frameParams.mode === 'galactic' && performance.now() < galacticTrailDelayUntilMs;
    if (wasInGalacticTrailDelay && !inGalacticTrailDelay && opts.frameParams.mode === 'galactic') {
      // Start trail after delay from current pose to avoid transition straight-segment artifacts.
      seedTrailsAfterRelease = true;
      trailModeWarmupUntilMs = performance.now() + 1400;
    }
    const holdTrails =
      trailsPaused ||
      inGalacticTrailDelay ||
      pendingTrailResetFrames > 0 ||
      modeSwitchTrailHoldFrames > 0 ||
      modeSwitchTrailHoldUntilSettled;
    const sunRenderRaw = sunWorldPos.clone().multiplyScalar(renderFrameBlend);
    opts.sun.mesh.position.copy(sunRenderRaw);
    if (!holdTrails) {
      opts.sun.pushTrailPoint(sunRenderRaw);
    }

    const now = nowPerf;
    frames += 1;
    acc += clampedDtMs;
    if (now - last > 500) {
      opts.state.fps = Math.round((frames / acc) * 1000);
      frames = 0;
      acc = 0;
      last = now;
    }

    const isClassicHighSpeed = opts.frameParams.mode === 'cinematic' && effectiveOrbitSpeedBoost >= H_SPEED_THRESHOLD;
    const sampledFps = Math.max(0, Number(opts.state.fps ?? 0));
    const lowFpsMobileTrailStabilize =
      isMobileViewport &&
      sampledFps > 0 &&
      sampledFps < MOBILE_LOW_FPS_THRESHOLD;
    const highSpeedCurvatureBoost =
      effectiveOrbitSpeedBoost >= UH_SPEED_THRESHOLD
        ? (opts.frameParams.mode === 'cinematic' ? 0.58 : 0.62)
        : effectiveOrbitSpeedBoost >= H_SPEED_THRESHOLD
          ? (opts.frameParams.mode === 'cinematic' ? 0.68 : 0.82)
          : trailParams.trailCurvature;
    const highSpeedSunWeightBoost =
      effectiveOrbitSpeedBoost >= UH_SPEED_THRESHOLD
        ? (opts.frameParams.mode === 'cinematic' ? 0.1 : 0.12)
        : effectiveOrbitSpeedBoost >= H_SPEED_THRESHOLD
          ? (opts.frameParams.mode === 'cinematic' ? 0.12 : 0.18)
          : trailParams.trailSunWeight;
    const planetParams = {
      logScale: opts.cineParams.distanceScaleFactor,
      sizeMult: opts.cineParams.baseSizeMultiplier,
      sizePower: opts.cineParams.sizeCompressionPower,
      orbitSpeedX: 1,
      // rotationMult is per-body and tied to the same orbit boost chain below.
      rotationMult: 1,
      orbitVisibilityBoost: effectiveOrbitVisibilityBoost,
      trailCurvature: highSpeedCurvatureBoost,
      trailSunWeight: highSpeedSunWeightBoost,
      trailOrbitBoost: trailParams.trailOrbitBoost,
      // No extra damping in high-speed presets; keep full curvature response.
      trailDamping: 1,
      perspectiveContrast: trailParams.perspectiveContrast,
      perspectiveBaseScale: trailParams.perspectiveBaseScale
    };
    const galacticMStreakEnabled =
      opts.frameParams.mode === 'galactic' &&
      effectiveOrbitSpeedBoost >= 0.5 &&
      effectiveOrbitSpeedBoost < H_SPEED_THRESHOLD;

    // Pass 1: all primary planets around Sun (exclude Moon; Moon is Earth-relative).
    opts.planets.forEach((planet, name) => {
      if (SATELLITE_BODY_NAMES.has(name) || name === 'Pluto' || name === 'Charon') return;
      const orbitProfileBoost = motionFreeze ? 0 : opts.getPlanetOrbitBoost(name, effectiveOrbitSpeedBoost);
      const spinOrbitBoost = getOuterPlanetSpinOrbitBoost(name, orbitProfileBoost);
      const isClassicHighSpeedInner =
        isClassicHighSpeed && INNER_PLANET_NAMES.has(name);
      const isMercuryMSpeed =
        name === 'Mercury' &&
        opts.frameParams.mode === 'cinematic' &&
        Math.abs(effectiveOrbitSpeedBoost - 0.5) <= 0.14;
      planet.updateAtTime(visualEpochMs, sunRenderRaw, {
        ...planetParams,
        deferTrailUpdate: true,
        orbitProfileBoost,
        orbitDistanceMultiplier: opts.getOrbitDistanceMultiplier(name, opts.cineParams.distanceScaleFactor),
        // Classic H inner planets: prioritize circular stability over stylized bend.
        // Mercury M: disable bend for stable circular trail appearance.
        trailCurvature: (isClassicHighSpeedInner || isMercuryMSpeed) ? 0 : planetParams.trailCurvature,
        trailSunWeight: (isClassicHighSpeedInner || isMercuryMSpeed) ? 0 : planetParams.trailSunWeight,
        trailDamping: isClassicHighSpeedInner ? 1 : planetParams.trailDamping,
        // Keep spin/orbit relation stable for each body:
        // spinsPerOrbit ~= (orbitalPeriod / rotationPeriod) * PLANET_ROTATION_SCALE
        rotationMult:
          effectiveOrbitVisibilityBoost *
          spinOrbitBoost *
          PLANET_ROTATION_SCALE *
          effectiveRotationSpeedBoost *
          galacticSpinDamping
      });
      let rawPos = planet.root.position.clone();
      if (opts.frameParams.mode === 'galactic' && name === 'Jupiter') {
        const local = rawPos.clone().sub(sunRenderRaw);
        const localLen = local.length();
        if (localLen > 1e-6) {
          const targetLen = Math.max(1e-3, localLen - GALACTIC_JUPITER_INWARD_SHIFT);
          rawPos = sunRenderRaw
            .clone()
            .add(local.normalize().multiplyScalar(targetLen));
          planet.root.position.copy(rawPos);
        }
      }
      if (
        opts.frameParams.mode === 'galactic' &&
        GALACTIC_OUTER_COMPRESS_FROM_JUPITER.has(name)
      ) {
        const jupiterRaw = planetRawPositions.get('Jupiter');
        if (jupiterRaw) {
          const jLocal = jupiterRaw.clone().sub(sunRenderRaw);
          const local = rawPos.clone().sub(sunRenderRaw);
          const jLen = jLocal.length();
          const localLen = local.length();
          if (jLen > 1e-6 && localLen > jLen + 1e-6) {
            const targetLen =
              jLen + (localLen - jLen) * GALACTIC_OUTER_SPACING_FROM_JUPITER_SCALE;
            rawPos = sunRenderRaw
              .clone()
              .add(local.normalize().multiplyScalar(targetLen));
            planet.root.position.copy(rawPos);
          }
        }
      }
      if (renderFrameBlend > 1e-4) {
        const localOrbit = rawPos.clone().sub(sunRenderRaw);
        const { frameRotation, galacticForward } = getGalacticFrameTransforms(
          galacticEpochMs,
          GALACTIC_FRAME_DEFAULTS
        );
        const rotatedLocal = localOrbit.clone().applyQuaternion(frameRotation);
        const orbitRadius = getOrbitRadiusForPlanet(name, opts.cineParams.distanceScaleFactor);
        const helixOffset = computeHelixOffset({
          localOrbit: rotatedLocal,
          orbitRadius,
          epochMs: galacticEpochMs,
          config: GALACTIC_FRAME_DEFAULTS,
          forward: galacticForward
        });
        const galacticLocal = rotatedLocal.add(helixOffset);
        // Blend keeps classic<->galactic transitions smooth.
        const blendedLocal = localOrbit.clone().lerp(galacticLocal, renderFrameBlend);
        rawPos = sunRenderRaw.clone().add(blendedLocal);
        planet.root.position.copy(rawPos);
      }
      planetRawPositions.set(name, rawPos);
      planet.updateGalacticMotionStreak?.({
        enabled: galacticMStreakEnabled,
        worldPos: rawPos,
        intensity: 0.14
      });
    });

    // Pass 2: Moon around Earth anchor.
    const earthBody = opts.planets.get('Earth');
    const moonBody = opts.planets.get('Moon');
    const earthRaw = planetRawPositions.get('Earth');
    if (earthBody && moonBody && earthRaw) {
      const earthRenderRadius =
        earthBody.getRenderRadius() * Math.max(0.1, earthBody.mesh?.scale?.x ?? 1);
      const venusRaw = planetRawPositions.get('Venus');
      const venusEarthDistance = venusRaw ? earthRaw.distanceTo(venusRaw) : 120;
      const ratioDrivenRadius = venusEarthDistance / MOON_TO_VENUS_EARTH_DISTANCE_RATIO;
      // Respect requested ratio, but keep Moon clearly separated at this cinematic scale.
      const desiredMoonOrbitRadius = Math.max(ratioDrivenRadius, earthRenderRadius * 1.8);
      const moonBaseRenderA = scaleOrbitRadiusPower(MOON_SEMIMAJOR_METERS, opts.cineParams.distanceScaleFactor);
      const moonOrbitDistanceMultiplier = desiredMoonOrbitRadius / Math.max(moonBaseRenderA, 1e-6);
      moonBody.updateAtTime(visualEpochMs, earthRaw, {
        ...planetParams,
        deferTrailUpdate: true,
        // Moon rotation is tidal-lock driven (setTidalLockTarget), not period-driven spin.
        rotationMult: 0,
        orbitProfileBoost: getSatelliteOrbitProfileBoost('Earth'),
        orbitDistanceMultiplier: moonOrbitDistanceMultiplier
      });
      // Tidal lock: keep the same lunar hemisphere facing Earth.
      moonBody.setTidalLockTarget?.(earthRaw);
      planetRawPositions.set('Moon', moonBody.root.position.clone());
    }

    // Pass 3: Phobos/Deimos around Mars anchor.
    const marsBody = opts.planets.get('Mars');
    const phobosBody = opts.planets.get('Phobos');
    const deimosBody = opts.planets.get('Deimos');
    const marsRaw = planetRawPositions.get('Mars');
    if (marsBody && marsRaw) {
      const earthBodyForRef = opts.planets.get('Earth');
      const venusRaw = planetRawPositions.get('Venus');
      const earthRawForRef = planetRawPositions.get('Earth');
      const earthRenderRadius = earthBodyForRef
        ? earthBodyForRef.getRenderRadius() * Math.max(0.1, earthBodyForRef.mesh?.scale?.x ?? 1)
        : 1;
      const venusEarthDistance = venusRaw && earthRawForRef ? earthRawForRef.distanceTo(venusRaw) : 120;
      const ratioDrivenEarthMoonRender = venusEarthDistance / MOON_TO_VENUS_EARTH_DISTANCE_RATIO;
      const earthMoonRenderDistance = Math.max(ratioDrivenEarthMoonRender, earthRenderRadius * 1.8);

      const marsRenderRadius =
        marsBody.getRenderRadius() * Math.max(0.1, marsBody.mesh?.scale?.x ?? 1);

      if (phobosBody) {
        const phobosOrbitBoost = getSatelliteOrbitProfileBoost('Mars');
        const phobosDesiredRadius = Math.max(marsRenderRadius * 1.45, earthMoonRenderDistance * PHOBOS_TO_EARTH_MOON_RATIO);
        const phobosBaseRenderA = scaleOrbitRadiusPower(9_376_000, opts.cineParams.distanceScaleFactor);
        const phobosOrbitDistanceMultiplier = phobosDesiredRadius / Math.max(phobosBaseRenderA, 1e-6);
        phobosBody.updateAtTime(visualEpochMs, marsRaw, {
          ...planetParams,
          deferTrailUpdate: true,
          rotationMult: 0,
          // Mars satellites use separate low-speed chains to avoid over-fast short periods.
          orbitProfileBoost: phobosOrbitBoost,
          orbitDistanceMultiplier: phobosOrbitDistanceMultiplier
        });
        phobosBody.setTidalLockTarget?.(marsRaw);
        planetRawPositions.set('Phobos', phobosBody.root.position.clone());
      }

      if (deimosBody) {
        const deimosOrbitBoost = getSatelliteOrbitProfileBoost('Mars');
        const deimosDesiredRadius = Math.max(marsRenderRadius * 1.75, earthMoonRenderDistance * DEIMOS_TO_EARTH_MOON_RATIO);
        const deimosBaseRenderA = scaleOrbitRadiusPower(23_463_000, opts.cineParams.distanceScaleFactor);
        const deimosOrbitDistanceMultiplier = deimosDesiredRadius / Math.max(deimosBaseRenderA, 1e-6);
        deimosBody.updateAtTime(visualEpochMs, marsRaw, {
          ...planetParams,
          deferTrailUpdate: true,
          rotationMult: 0,
          orbitProfileBoost: deimosOrbitBoost,
          orbitDistanceMultiplier: deimosOrbitDistanceMultiplier
        });
        deimosBody.setTidalLockTarget?.(marsRaw);
        planetRawPositions.set('Deimos', deimosBody.root.position.clone());
      }
    }

    // Pass 4: Galilean moons around Jupiter anchor.
    const jupiterBody = opts.planets.get('Jupiter');
    const ioBody = opts.planets.get('Io');
    const europaBody = opts.planets.get('Europa');
    const ganymedeBody = opts.planets.get('Ganymede');
    const callistoBody = opts.planets.get('Callisto');
    const jupiterRaw = planetRawPositions.get('Jupiter');
    if (jupiterBody && jupiterRaw) {
      const earthBodyForRef = opts.planets.get('Earth');
      const venusRaw = planetRawPositions.get('Venus');
      const earthRawForRef = planetRawPositions.get('Earth');
      const earthRenderRadius = earthBodyForRef
        ? earthBodyForRef.getRenderRadius() * Math.max(0.1, earthBodyForRef.mesh?.scale?.x ?? 1)
        : 1;
      const venusEarthDistance = venusRaw && earthRawForRef ? earthRawForRef.distanceTo(venusRaw) : 120;
      const ratioDrivenEarthMoonRender = venusEarthDistance / MOON_TO_VENUS_EARTH_DISTANCE_RATIO;
      const earthMoonRenderDistance = Math.max(ratioDrivenEarthMoonRender, earthRenderRadius * 1.8);

      const jupiterRenderRadius =
        jupiterBody.getRenderRadius() * Math.max(0.1, jupiterBody.mesh?.scale?.x ?? 1);

      if (ioBody) {
        const ioOrbitBoost = getSatelliteOrbitProfileBoost('Jupiter');
        const ioDesiredRadius = Math.max(jupiterRenderRadius * 1.55, earthMoonRenderDistance * IO_TO_EARTH_MOON_RATIO);
        const ioBaseRenderA = scaleOrbitRadiusPower(421_700_000, opts.cineParams.distanceScaleFactor);
        const ioOrbitDistanceMultiplier = ioDesiredRadius / Math.max(ioBaseRenderA, 1e-6);
        ioBody.updateAtTime(visualEpochMs, jupiterRaw, {
          ...planetParams,
          deferTrailUpdate: true,
          rotationMult: 0,
          orbitProfileBoost: ioOrbitBoost,
          orbitDistanceMultiplier: ioOrbitDistanceMultiplier
        });
        ioBody.setTidalLockTarget?.(jupiterRaw);
        planetRawPositions.set('Io', ioBody.root.position.clone());
      }

      if (europaBody) {
        const europaOrbitBoost = getSatelliteOrbitProfileBoost('Jupiter');
        const europaDesiredRadius = Math.max(jupiterRenderRadius * 1.9, earthMoonRenderDistance * EUROPA_TO_EARTH_MOON_RATIO);
        const europaBaseRenderA = scaleOrbitRadiusPower(671_034_000, opts.cineParams.distanceScaleFactor);
        const europaOrbitDistanceMultiplier = europaDesiredRadius / Math.max(europaBaseRenderA, 1e-6);
        europaBody.updateAtTime(visualEpochMs, jupiterRaw, {
          ...planetParams,
          deferTrailUpdate: true,
          rotationMult: 0,
          orbitProfileBoost: europaOrbitBoost,
          orbitDistanceMultiplier: europaOrbitDistanceMultiplier
        });
        europaBody.setTidalLockTarget?.(jupiterRaw);
        planetRawPositions.set('Europa', europaBody.root.position.clone());
      }

      if (ganymedeBody) {
        const ganymedeOrbitBoost = getSatelliteOrbitProfileBoost('Jupiter');
        const ganymedeDesiredRadius = Math.max(jupiterRenderRadius * 2.35, earthMoonRenderDistance * GANYMEDE_TO_EARTH_MOON_RATIO);
        const ganymedeBaseRenderA = scaleOrbitRadiusPower(1_070_412_000, opts.cineParams.distanceScaleFactor);
        const ganymedeOrbitDistanceMultiplier = ganymedeDesiredRadius / Math.max(ganymedeBaseRenderA, 1e-6);
        ganymedeBody.updateAtTime(visualEpochMs, jupiterRaw, {
          ...planetParams,
          deferTrailUpdate: true,
          rotationMult: 0,
          orbitProfileBoost: ganymedeOrbitBoost,
          orbitDistanceMultiplier: ganymedeOrbitDistanceMultiplier
        });
        ganymedeBody.setTidalLockTarget?.(jupiterRaw);
        planetRawPositions.set('Ganymede', ganymedeBody.root.position.clone());
      }

      if (callistoBody) {
        const callistoOrbitBoost = getSatelliteOrbitProfileBoost('Jupiter');
        const callistoDesiredRadius = Math.max(jupiterRenderRadius * 2.9, earthMoonRenderDistance * CALLISTO_TO_EARTH_MOON_RATIO);
        const callistoBaseRenderA = scaleOrbitRadiusPower(1_882_709_000, opts.cineParams.distanceScaleFactor);
        const callistoOrbitDistanceMultiplier = callistoDesiredRadius / Math.max(callistoBaseRenderA, 1e-6);
        callistoBody.updateAtTime(visualEpochMs, jupiterRaw, {
          ...planetParams,
          deferTrailUpdate: true,
          rotationMult: 0,
          orbitProfileBoost: callistoOrbitBoost,
          orbitDistanceMultiplier: callistoOrbitDistanceMultiplier
        });
        callistoBody.setTidalLockTarget?.(jupiterRaw);
        planetRawPositions.set('Callisto', callistoBody.root.position.clone());
      }
    }

    // Pass 5: Representative Saturn moons around Saturn anchor.
    const saturnBody = opts.planets.get('Saturn');
    const saturnRaw = planetRawPositions.get('Saturn');
    if (saturnBody && saturnRaw) {
      const earthBodyForRef = opts.planets.get('Earth');
      const venusRaw = planetRawPositions.get('Venus');
      const earthRawForRef = planetRawPositions.get('Earth');
      const earthRenderRadius = earthBodyForRef
        ? earthBodyForRef.getRenderRadius() * Math.max(0.1, earthBodyForRef.mesh?.scale?.x ?? 1)
        : 1;
      const venusEarthDistance = venusRaw && earthRawForRef ? earthRawForRef.distanceTo(venusRaw) : 120;
      const ratioDrivenEarthMoonRender = venusEarthDistance / MOON_TO_VENUS_EARTH_DISTANCE_RATIO;
      const earthMoonRenderDistance = Math.max(ratioDrivenEarthMoonRender, earthRenderRadius * 1.8);
      const saturnRenderRadius =
        saturnBody.getRenderRadius() * Math.max(0.1, saturnBody.mesh?.scale?.x ?? 1);
      const saturnOrbitBoost = getSatelliteOrbitProfileBoost('Saturn');
      const saturnMoonSpecs: Array<{
        name: string;
        semimajorMeters: number;
        radiusFromSaturn: number;
        earthMoonRatio: number;
        ratioCompression?: number;
        tidalLock?: boolean;
      }> = [
        { name: 'Mimas', semimajorMeters: 185_539_000, radiusFromSaturn: 1.45, earthMoonRatio: MIMAS_TO_EARTH_MOON_RATIO, tidalLock: true },
        { name: 'Enceladus', semimajorMeters: 238_037_000, radiusFromSaturn: 1.62, earthMoonRatio: ENCELADUS_TO_EARTH_MOON_RATIO, tidalLock: true },
        { name: 'Tethys', semimajorMeters: 294_672_000, radiusFromSaturn: 1.82, earthMoonRatio: TETHYS_TO_EARTH_MOON_RATIO, tidalLock: true },
        { name: 'Dione', semimajorMeters: 377_415_000, radiusFromSaturn: 2.06, earthMoonRatio: DIONE_TO_EARTH_MOON_RATIO, tidalLock: true },
        { name: 'Rhea', semimajorMeters: 527_108_000, radiusFromSaturn: 2.34, earthMoonRatio: RHEA_TO_EARTH_MOON_RATIO, tidalLock: true },
        { name: 'Titan', semimajorMeters: 1_221_870_000, radiusFromSaturn: 3.10, earthMoonRatio: TITAN_TO_EARTH_MOON_RATIO, tidalLock: true },
        { name: 'Hyperion', semimajorMeters: 1_481_100_000, radiusFromSaturn: 3.58, earthMoonRatio: HYPERION_TO_EARTH_MOON_RATIO, ratioCompression: 0.7, tidalLock: false },
        { name: 'Iapetus', semimajorMeters: 3_560_820_000, radiusFromSaturn: 4.65, earthMoonRatio: IAPETUS_TO_EARTH_MOON_RATIO, ratioCompression: 0.42, tidalLock: true },
        { name: 'Phoebe', semimajorMeters: 12_952_000_000, radiusFromSaturn: 5.85, earthMoonRatio: PHOEBE_TO_EARTH_MOON_RATIO, ratioCompression: 0.14, tidalLock: false },
      ];
      saturnMoonSpecs.forEach((spec) => {
        const body = opts.planets.get(spec.name);
        if (!body) return;
        const desiredByRatio =
          earthMoonRenderDistance *
          spec.earthMoonRatio *
          Math.max(0.05, Number(spec.ratioCompression ?? 1));
        const desiredRadius = Math.max(saturnRenderRadius * spec.radiusFromSaturn, desiredByRatio);
        const baseRenderA = scaleOrbitRadiusPower(spec.semimajorMeters, opts.cineParams.distanceScaleFactor);
        const orbitDistanceMultiplier = desiredRadius / Math.max(baseRenderA, 1e-6);
        const freeSpinMult =
          effectiveOrbitVisibilityBoost *
          saturnOrbitBoost *
          PLANET_ROTATION_SCALE *
          effectiveRotationSpeedBoost *
          galacticSpinDamping;
        body.updateAtTime(visualEpochMs, saturnRaw, {
          ...planetParams,
          deferTrailUpdate: true,
          rotationMult: spec.tidalLock ? 0 : freeSpinMult,
          orbitProfileBoost: saturnOrbitBoost,
          orbitDistanceMultiplier,
        });
        if (spec.tidalLock) body.setTidalLockTarget?.(saturnRaw);
        planetRawPositions.set(spec.name, body.root.position.clone());
      });
    }

    // Pass 6: Pluto-Charon binary system around a solar-orbit barycenter.
    const plutoBody = opts.planets.get('Pluto');
    const charonBody = opts.planets.get('Charon');
    if (plutoBody && charonBody) {
      const binaryMeta = (plutoBody as any).binaryMeta as any;
      const lockMode = binaryMeta?.lockMode === 'charonOnly' ? 'charonOnly' : 'mutual';
      const orbitProfileBoost = motionFreeze ? 0 : opts.getPlanetOrbitBoost('Pluto', effectiveOrbitSpeedBoost);
      const spinOrbitBoost = getOuterPlanetSpinOrbitBoost('Pluto', orbitProfileBoost);
      const plutoOrbitMult = effectiveOrbitVisibilityBoost * orbitProfileBoost;
      const jupiterSatelliteRatio = (() => {
        if (effectiveOrbitSpeedBoost <= 1e-6) return 0;
        if (!isHighSpeedPreset) return JUPITER_SATELLITE_VISUAL_ORBIT_SCALE;
        const capped =
          Math.min(M_SPEED_ORBIT_BOOST_REFERENCE * 0.85, effectiveOrbitSpeedBoost * 0.2);
        return (
          (capped / effectiveOrbitSpeedBoost) *
          JUPITER_SATELLITE_VISUAL_ORBIT_SCALE *
          BINARY_HIGH_SPEED_RATIO_BOOST
        );
      })();
      // 1) Place barycenter on Pluto's heliocentric orbit.
      plutoBody.updateAtTime(visualEpochMs, sunRenderRaw, {
        ...planetParams,
        deferTrailUpdate: true,
        orbitProfileBoost,
        orbitDistanceMultiplier: opts.getOrbitDistanceMultiplier('Pluto', opts.cineParams.distanceScaleFactor),
        rotationMult:
          lockMode === 'mutual'
            ? 0
            : (
              effectiveOrbitVisibilityBoost *
              spinOrbitBoost *
              PLANET_ROTATION_SCALE *
              effectiveRotationSpeedBoost *
              galacticSpinDamping
            )
      });
      charonBody.updateAtTime(visualEpochMs, sunRenderRaw, {
        ...planetParams,
        deferTrailUpdate: true,
        orbitProfileBoost: 0,
        orbitDistanceMultiplier: 1,
        rotationMult: 0
      });
      const barycenterRaw = plutoBody.root.position.clone();

      // 2) Distribute Pluto/Charon around barycenter using mass ratio.
      const secondaryMassRatio = Math.max(1e-6, Number(binaryMeta?.secondaryMassRatio ?? 0.1217));
      const binaryDistanceMeters = Math.max(1, Number(binaryMeta?.semimajorMeters ?? 19_596_000));
      const binaryDistanceScale = Math.max(0.1, Number(binaryMeta?.distanceScale ?? 1));
      const binaryPeriodSec = Math.max(1, Number(binaryMeta?.orbitalPeriodSec ?? (6.38723 * 86400)));
      const phaseOffset = Number(binaryMeta?.phaseOffsetRad ?? 0);
      const binaryRenderDistance =
        scaleOrbitRadiusPower(binaryDistanceMeters, opts.cineParams.distanceScaleFactor) *
        binaryDistanceScale;
      const primaryRadius = binaryRenderDistance * (secondaryMassRatio / (1 + secondaryMassRatio));
      const secondaryRadius = binaryRenderDistance - primaryRadius;
      // Match Pluto-Charon cycles-per-Pluto-solar-orbit to the same cinematic ratio
      // used by Jupiter satellites (actual:current mapping).
      const phaseRate =
        (Math.PI * 2 / binaryPeriodSec) *
        plutoOrbitMult *
        jupiterSatelliteRatio;
      const phase = (visualEpochMs * 0.001) * phaseRate + phaseOffset;
      const tiltRad = Number(binaryMeta?.planeTiltRad ?? 0);
      // Build binary axis in Pluto's local heliocentric orbital frame.
      // Use radial-normal basis so companion motion shows clear up/down helix
      // while Pluto advances along its heliocentric orbit.
      const radialDir = barycenterRaw.clone().sub(sunRenderRaw);
      if (radialDir.lengthSq() < 1e-10) radialDir.set(1, 0, 0);
      else radialDir.normalize();

      const tangentDir = (() => {
        if (prevPlutoBarycenterRaw) {
          const d = barycenterRaw.clone().sub(prevPlutoBarycenterRaw);
          if (d.lengthSq() > 1e-10) return d.normalize();
        }
        const fallback = new THREE.Vector3(0, 1, 0).cross(radialDir);
        if (fallback.lengthSq() > 1e-10) return fallback.normalize();
        return new THREE.Vector3(0, 0, 1);
      })();
      // Keep tangent orthogonal to radial (numerical drift guard).
      tangentDir.addScaledVector(radialDir, -tangentDir.dot(radialDir));
      if (tangentDir.lengthSq() < 1e-10) tangentDir.set(0, 0, 1);
      else tangentDir.normalize();

      const orbitNormal = tangentDir.clone().cross(radialDir).normalize();
      const binaryAxis = radialDir
        .clone()
        .multiplyScalar(Math.cos(phase))
        .add(orbitNormal.multiplyScalar(Math.sin(phase)));
      if (Math.abs(tiltRad) > 1e-6) {
        binaryAxis.applyAxisAngle(radialDir, tiltRad);
      }
      if (binaryAxis.lengthSq() < 1e-10) binaryAxis.set(1, 0, 0);
      else binaryAxis.normalize();

      const plutoRaw = barycenterRaw.clone().add(binaryAxis.clone().multiplyScalar(-primaryRadius));
      const charonRaw = barycenterRaw.clone().add(binaryAxis.clone().multiplyScalar(secondaryRadius));
      plutoBody.root.position.copy(plutoRaw);
      charonBody.root.position.copy(charonRaw);
      planetRawPositions.set('Pluto', plutoRaw);
      planetRawPositions.set('Charon', charonRaw);

      // Binary lock behavior:
      // - mutual: both bodies keep facing each other
      // - charonOnly: only Charon is locked to Pluto
      charonBody.setTidalLockTarget?.(plutoRaw);
      if (lockMode === 'mutual') {
        plutoBody.setTidalLockTarget?.(charonRaw);
      }

      // Optional debug helper (non-physical rendered marker).
      const barycenterHelper = binaryMeta?.barycenterHelper;
      if (barycenterHelper?.position?.copy) {
        barycenterHelper.position.copy(barycenterRaw);
      }
      prevPlutoBarycenterRaw = barycenterRaw.clone();
    } else {
      prevPlutoBarycenterRaw = null;
    }

    const focusBodyName = 'Sun';
    const focusRawPos = sunRenderRaw;
    const originOffset = focusRawPos.clone().multiplyScalar(-1);

    opts.sun.mesh.position.copy(sunRenderRaw.clone().sub(focusRawPos));
    opts.sun.setTrailRenderOffset(originOffset);
    opts.planets.forEach((planet, name) => {
      const rawPos = planetRawPositions.get(name);
      if (rawPos) planet.root.position.copy(rawPos.clone().sub(focusRawPos));
      planet.setTrailRenderOffset(originOffset);
      if (
        !SATELLITE_BODY_NAMES.has(name) &&
        !holdTrails &&
        !motionFreeze &&
        rawPos
      ) {
        const prevRaw = prevPlanetTrailRawPositions.get(name);
        const renderRadius = Math.max(
          1e-6,
          planet.getRenderRadius() * Math.max(0.1, planet.mesh?.scale?.x ?? 1),
        );
        const trailProfile = getTrailSamplingProfile(name);
        const threshold = Math.max(
          renderRadius * trailProfile.substepThresholdRadiusFactor,
          trailProfile.minSubstepDistance,
        );
        const inSubstepStabilizeWindow = performance.now() < trailSubstepStabilizeUntilMs;
        let maxSubSteps = trailProfile.maxSubSteps;
        let thresholdScale = 1;
        const isGalacticHOuterPlanet =
          opts.frameParams.mode === 'galactic' &&
          effectiveOrbitSpeedBoost >= H_SPEED_THRESHOLD &&
          effectiveOrbitSpeedBoost < UH_SPEED_THRESHOLD &&
          GALACTIC_OUTER_COMPRESS_FROM_JUPITER.has(name);
        if (opts.frameParams.mode === 'galactic') {
          if (effectiveOrbitSpeedBoost >= UH_SPEED_THRESHOLD) {
            maxSubSteps = Math.min(maxSubSteps, 8);
            thresholdScale = 1.3;
          } else if (effectiveOrbitSpeedBoost >= H_SPEED_THRESHOLD) {
            maxSubSteps = Math.min(maxSubSteps, 6);
            thresholdScale = 1.6;
          }
        }
        if (BINARY_PLUTO_SYSTEM.has(name)) {
          // Binary pair: allocate denser sub-steps so helix/wobble trail stays continuous.
          maxSubSteps = Math.max(maxSubSteps, 24);
          thresholdScale = Math.min(thresholdScale, 0.4);
        }
        if (isGalacticHOuterPlanet) {
          // Galactic H outer planets: keep fixed dense sub-steps to prevent cadence toggle noise.
          maxSubSteps = Math.max(maxSubSteps, 8);
        }
        if (largeFrameGap) {
          // Browser tab restore / frame hitch: oversample and lower threshold to avoid polygon spikes.
          maxSubSteps = Math.max(maxSubSteps, 24);
          thresholdScale = Math.min(thresholdScale, 0.42);
        }
        if (lowFpsMobileTrailStabilize) {
          // Mobile low-FPS: oversample to avoid frame-time dependent zig-zag artifacts.
          maxSubSteps = Math.max(maxSubSteps, 36);
          thresholdScale = Math.min(thresholdScale, 0.28);
        }
        const effectiveThreshold = threshold * thresholdScale;
        const inModeWarmupWindow = performance.now() < trailModeWarmupUntilMs;
        const isBinaryBody = BINARY_PLUTO_SYSTEM.has(name);
        const isMercuryMSpeed =
          name === 'Mercury' &&
          opts.frameParams.mode === 'cinematic' &&
          Math.abs(effectiveOrbitSpeedBoost - 0.5) <= 0.14;
        if (prevRaw) {
          const travelDist = rawPos.distanceTo(prevRaw);
          const wasSubstepLatched = Boolean(trailSubstepLatch.get(name));
          const holdFrames = Math.max(0, Number(trailSubstepHoldFrames.get(name) ?? 0));
          const holdActive = isGalacticHOuterPlanet && holdFrames > 0;
          const enterThreshold = effectiveThreshold;
          const isMSpeedLike =
            opts.frameParams.mode === 'cinematic' &&
            Math.abs(effectiveOrbitSpeedBoost - 0.5) <= 0.14;
          const exitThreshold =
            name === 'Mercury' && isMSpeedLike
              ? effectiveThreshold * 0.75
              : effectiveThreshold * 0.82;
          const wantsSubstep =
            !inSubstepStabilizeWindow &&
            !inModeWarmupWindow &&
            (
              holdActive ||
              isMercuryMSpeed ||
              (wasSubstepLatched
                ? travelDist > exitThreshold
                : travelDist > enterThreshold)
            );
          if (isGalacticHOuterPlanet) {
            if (wantsSubstep) {
              const nextHold = holdActive
                ? holdFrames - 1
                : GALACTIC_H_OUTER_SUBSTEP_HOLD_FRAMES;
              trailSubstepHoldFrames.set(name, Math.max(0, nextHold));
            } else {
              trailSubstepHoldFrames.set(name, 0);
            }
          }
          trailSubstepLatch.set(name, wantsSubstep);
          if (wantsSubstep) {
            const segments = THREE.MathUtils.clamp(
              Math.ceil(travelDist / effectiveThreshold),
              1,
              maxSubSteps,
            );
            const mercuryMinSegments = name === 'Mercury' && isMSpeedLike ? 5 : 1;
            const stableSegments = Math.max(mercuryMinSegments, segments);
            const useRenderedPathSubstep =
              isBinaryBody ||
              lowFpsMobileTrailStabilize ||
              opts.frameParams.mode === 'galactic' ||
              (isClassicHighSpeed && INNER_PLANET_NAMES.has(name));
            if (useRenderedPathSubstep) {
              planet.addIntermediateTrailPointsFromRenderedPath?.({
                prevRaw,
                currentRaw: rawPos,
                sunPoint: sunRenderRaw,
                orbitSpeedBoost: effectiveOrbitSpeedBoost,
                segments: stableSegments,
                maxSubSteps,
              });
            } else {
              planet.addIntermediateTrailPoints?.({
                sunPoint: sunRenderRaw,
                orbitSpeedBoost: effectiveOrbitSpeedBoost,
                segments: stableSegments,
                maxSubSteps,
              });
            }
          }
        }
        const isClassicHighSpeedInner =
          isClassicHighSpeed && INNER_PLANET_NAMES.has(name);
        const forceImmediateForGalacticH =
          opts.frameParams.mode === 'galactic' &&
          effectiveOrbitSpeedBoost >= H_SPEED_THRESHOLD &&
          effectiveOrbitSpeedBoost < UH_SPEED_THRESHOLD;
        const forceImmediateForUltra =
          opts.frameParams.mode === 'galactic' && effectiveOrbitSpeedBoost >= UH_SPEED_THRESHOLD;
        const forceImmediateForBinary = isBinaryBody && effectiveOrbitSpeedBoost >= 1;
        const forceImmediateForLowFpsMobile =
          lowFpsMobileTrailStabilize && effectiveOrbitSpeedBoost >= 0.5;
        planet.pushTrailPoint(
          rawPos,
          sunRenderRaw,
          effectiveOrbitSpeedBoost,
          isClassicHighSpeedInner ||
          inModeWarmupWindow ||
          forceImmediateForGalacticH ||
          forceImmediateForBinary ||
          forceImmediateForUltra ||
          forceImmediateForLowFpsMobile,
        );
        prevPlanetTrailRawPositions.set(name, rawPos.clone());
      }
    });
    if (holdTrails) {
      opts.sun.resetTrail?.();
      opts.planets.forEach((planet) => planet.resetTrail?.());
      prevPlanetTrailRawPositions.clear();
      trailSubstepHoldFrames.clear();
      opts.state.pendingTrailFullResetFrames = pendingTrailResetFrames - 1;
      modeSwitchTrailHoldFrames = Math.max(0, modeSwitchTrailHoldFrames - 1);
    }
    if (!holdTrails && !motionFreeze && seedTrailsAfterRelease) {
      opts.sun.pushTrailPoint(sunRenderRaw);
      opts.planets.forEach((planet, name) => {
        if (SATELLITE_BODY_NAMES.has(name)) return;
        const rawPos = planetRawPositions.get(name);
        if (rawPos) {
          const inModeWarmupWindow = performance.now() < trailModeWarmupUntilMs;
          planet.pushTrailPoint(
            rawPos,
            sunRenderRaw,
            effectiveOrbitSpeedBoost,
            inModeWarmupWindow,
          );
          prevPlanetTrailRawPositions.set(name, rawPos.clone());
        }
      });
      seedTrailsAfterRelease = false;
    }
    wasInGalacticTrailDelay = inGalacticTrailDelay;
    const sunSceneWorldPos = opts.sun.mesh.getWorldPosition(new THREE.Vector3());
    // Default: no eclipse shadow attenuation.
    opts.planets.forEach((planet) => {
      planet.setShadowAttenuation?.(1.0);
    });
    // Moon eclipse from Earth shadow (cheap geometric approximation).
    const earthForShadow = opts.planets.get('Earth');
    const moonForShadow = opts.planets.get('Moon');
    if (earthForShadow && moonForShadow) {
      const earthPos = earthForShadow.root.getWorldPosition(new THREE.Vector3());
      const moonPos = moonForShadow.root.getWorldPosition(new THREE.Vector3());
      const earthRenderRadius = earthForShadow.getRenderRadius() * Math.max(0.1, earthForShadow.mesh?.scale?.x ?? 1);
      const atten = computeUmbraAttenuation({
        sunPos: sunSceneWorldPos,
        occluderPos: earthPos,
        targetPos: moonPos,
        occluderRadius: earthRenderRadius
      });
      moonForShadow.setShadowAttenuation?.(atten);
    }
    opts.planets.forEach((planet) => {
      planet.setSunWorldPosition?.(sunSceneWorldPos);
    });
    const cameraWorldPos = opts.engine.getCamera()?.getWorldPosition?.(new THREE.Vector3()) ?? opts.engine.getCamera()?.position;
    if (cameraWorldPos) {
      opts.planets.forEach((planet) => {
        planet.setCameraWorldPosition?.(cameraWorldPos);
      });
    }
    const gv: any = globalThis as any;
    if (gv.__DEBUG_PLANET_LIGHT__ && performance.now() - lastPlanetLightLogMs >= 1000) {
      const earth = opts.planets.get('Earth') as any;
      const earthUniforms = earth?.mesh?.material?.userData?.uniforms;
      const earthSunUniform = earthUniforms?.uSunWorldPos?.value;
      const earthDebugNdotl = earthUniforms?.uDebugNdotl?.value;
      const shaderHookAttached = Boolean(earthUniforms?.uSunWorldPos);
      console.log(
        '[PLANET LIGHT]',
        JSON.stringify({
          tag: 'sunWorldUniformSample',
          sunWorldPos: v3(sunSceneWorldPos),
          isZero: sunSceneWorldPos.lengthSq() < 1e-12,
          planetsUpdated: opts.planets.size,
          shaderHookAttached,
          note: shaderHookAttached
            ? 'planet shader uniforms active'
            : 'planet shader uniforms missing',
          earthUniforms: earthUniforms
            ? {
                uSunWorldPos: v3(earthSunUniform),
                uDebugNdotl: Number(earthDebugNdotl ?? 0)
              }
            : null
        })
      );
      lastPlanetLightLogMs = performance.now();
    }

    if (focusCameraEnabled && opts.cameraController.getPendingFocus()) {
      const focusRadius = Math.max(1, opts.getFocusBodyRenderRadius(focusBodyName));
      const controls: any = (opts.engine as any).getControls?.();
      const dNowBefore =
        opts.engine.getCamera()?.position?.distanceTo?.(controls?.target ?? new THREE.Vector3(0, 0, 0)) ?? null;
      debugFocusLog({
        tag: 'focusCapturePreApply',
        bodyName: focusBodyName,
        P: v3(new THREE.Vector3(0, 0, 0)),
        S: v3(opts.sun.mesh.position),
        coords: 'focus-relative render',
        focusRadius,
        dNow: dNowBefore,
        controls: controls ? {
          target: v3(controls.target),
          minDistance: controls.minDistance,
          maxDistance: controls.maxDistance,
          minAzimuth: controls.minAzimuthAngle,
          maxAzimuth: controls.maxAzimuthAngle,
          minPolar: controls.minPolarAngle,
          maxPolar: controls.maxPolarAngle
        } : null
      });
      opts.cameraController.applyPendingFocus({
        camera: opts.engine.getCamera(),
        controls,
        sunPos: opts.sun.mesh.position.clone(),
        focusRadius,
        animateTo: (pos: any, target: any, durationMs: number) => (opts.engine as any).animateCameraTo(pos, target, durationMs)
      });

      const cameraObj = opts.engine.getCamera();
      const target = controls?.target ?? new THREE.Vector3(0, 0, 0);
      const dNow = cameraObj.position.distanceTo(target);
      const P_focusRelative = new THREE.Vector3(0, 0, 0);
      const S_focusRelative = opts.sun.mesh.position.clone();
      const planetToSun = S_focusRelative.clone().sub(P_focusRelative).normalize();
      const camPosWanted = P_focusRelative.clone().sub(planetToSun.clone().multiplyScalar(dNow));
      const dotWanted = THREE.MathUtils.clamp(
        camPosWanted.clone().sub(P_focusRelative).normalize().dot(planetToSun),
        -1,
        1
      );
      const focusedPlanet = focusBodyName === 'Sun' ? null : opts.planets.get(focusBodyName);
      const P_world =
        focusBodyName === 'Sun'
          ? sunWorldPos.clone()
          : (focusedPlanet?.root?.position?.clone?.() ?? focusRawPos.clone());
      const S_world = sunWorldPos.clone();
      const P_render = focusRawPos.clone();
      const S_render = sunRenderRaw.clone();

      debugFocusLog({
        tag: 'focusEntryCoords',
        focusBodyName,
        P_world: v3(P_world),
        P_render: v3(P_render),
        P_focusRelative: v3(P_focusRelative),
        S_world: v3(S_world),
        S_render: v3(S_render),
        S_focusRelative: v3(S_focusRelative),
        camera_position_world: v3(cameraObj.position),
        camera_position_render: v3(cameraObj.position),
        controls_target: controls?.target ? v3(controls.target) : null,
        mathCheck: {
          planetToSun: v3(planetToSun),
          camPosWanted: v3(camPosWanted),
          dotWanted
        }
      });
      focusDebugFramesRemaining = 3;
      focusDebugBody = focusBodyName;
    }

    if (focusCameraEnabled && opts.cameraController.mode === 'focus') {
      const controls: any = (opts.engine as any).getControls?.();
      const target = controls?.target ?? new THREE.Vector3(0, 0, 0);
      const cameraObj = opts.engine.getCamera();
      const focusGraceMs = opts.cameraController.getFocusGraceMs?.() ?? 0;
      const isAnimating = Boolean((opts.engine as any).isCameraAnimating?.());
      const P = target.clone();
      const S = opts.sun.mesh.position.clone();
      opts.cameraController.captureFocusInputState?.(controls);
      let cameraPos = cameraObj.position.clone();

      const planetToSunDir = S.clone().sub(P).normalize();
      const up = new THREE.Vector3(0, 1, 0);
      const backDir = planetToSunDir.clone().multiplyScalar(-1);
      let right = new THREE.Vector3().crossVectors(up, backDir);
      if (right.lengthSq() < 1e-8) right = new THREE.Vector3(1, 0, 0);
      else right.normalize();

      const orbit = opts.cameraController.getFocusOrbitState?.() ?? {
        phi: 0,
        d: cameraPos.distanceTo(P),
        phiMax: THETA_MAX_FROM_BACK_RAD,
        dMin: Number.isFinite(controls?.minDistance) ? controls.minDistance : 0,
        dMax: Number.isFinite(controls?.maxDistance) ? controls.maxDistance : Number.POSITIVE_INFINITY
      };
      const phi = THREE.MathUtils.clamp(orbit.phi, -orbit.phiMax, orbit.phiMax);
      const d = THREE.MathUtils.clamp(orbit.d, orbit.dMin, orbit.dMax);
      const viewDirWanted = backDir
        .clone()
        .multiplyScalar(Math.cos(phi))
        .add(right.clone().multiplyScalar(Math.sin(phi)))
        .normalize();
      cameraPos = P.clone().add(viewDirWanted.multiplyScalar(d));
      cameraObj.position.copy(cameraPos);
      if (cameraObj?.up?.set) cameraObj.up.set(0, 1, 0);
      if (controls) {
        controls.target.copy(P);
        controls.update();
      }

      const planetToCameraDir = cameraPos.clone().sub(P).normalize();
      const dot = THREE.MathUtils.clamp(planetToCameraDir.dot(planetToSunDir), -1, 1);
      const angleDeg = Math.acos(dot) * (180 / Math.PI);
      if (isDebugFocusEnabled() && performance.now() - lastFocusSampleLogMs >= 1000) {
        debugFocusLog({
          tag: 'focusLiveSample',
          focusBodyName: opts.cameraController.focusBodyName,
          coords: 'focus-relative render',
          dot,
          angleDeg,
          phi,
          d,
          dotMax: DOT_MAX_FROM_BACK,
          planetToSun: v3(planetToSunDir),
          cameraPos: v3(cameraPos)
        });
        lastFocusSampleLogMs = performance.now();
      }

      const dNow = cameraObj.position.distanceTo(target);

      // Runtime per-frame focus logs intentionally removed to avoid console noise.
      if (focusGraceMs <= 0 && !isAnimating && opts.cameraController.shouldUnfocus(opts.engine.getCamera().position, target)) {
        debugFocusLog({
          tag: 'zoomOutToUnfocus',
          bodyName: opts.cameraController.focusBodyName,
          dNow,
          reason: 'dNow > dUnfocus'
        });
        opts.onUnfocus();
      }

      if (focusDebugFramesRemaining > 0 && focusDebugBody === opts.cameraController.focusBodyName) {
        const scene = opts.engine.getScene();
        const sunParentWorldQ = new THREE.Quaternion();
        opts.sun.mesh.parent?.getWorldQuaternion?.(sunParentWorldQ);
        debugFocusLog({
          tag: 'focusCoordsFrame',
          focusBodyName: opts.cameraController.focusBodyName,
          sampleIndex: 4 - focusDebugFramesRemaining,
          S_focusRelative: v3(opts.sun.mesh.position),
          rootSceneRotation: v3(scene?.rotation),
          solarSystemRootRotation: v3(scene?.rotation),
          sunParentWorldQuaternion: {
            x: Number(sunParentWorldQ.x),
            y: Number(sunParentWorldQ.y),
            z: Number(sunParentWorldQ.z),
            w: Number(sunParentWorldQ.w)
          }
        });
        focusDebugFramesRemaining -= 1;
      }
    }

    const followHoldUntilMs = Number(opts.state.followHoldUntilMs ?? 0);
    const allowFollowReattach = now >= followHoldUntilMs;
    if (
      opts.cameraController.mode === 'global' &&
      (opts.frameParams.mode === 'galactic' || opts.cameraParams.lockSunCenter) &&
      allowFollowReattach &&
      !(opts.engine as any).isCameraAnimating?.()
    ) {
      if ((opts.engine as any).getFollowTarget?.() !== opts.sun.mesh) opts.engine.setFollowTarget(opts.sun.mesh);
    } else if ((opts.engine as any).getFollowTarget?.()) {
      opts.engine.setFollowTarget(null);
    }

    if (opts.onFollowTargetUpdate) opts.onFollowTargetUpdate();
    if (opts.onRenderShaderPanel) opts.onRenderShaderPanel();
  });
}
