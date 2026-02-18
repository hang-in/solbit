import { SolarSync } from "../hooks/useSolarSync.js";
import { loadPlanets } from "./SceneSetup.js";
import { registerSimulationTick } from "./registerSimulationTick.js";
import {
  getPlanetTrailLengthByMode,
  getSunTrailLengthByMode,
} from "./trailLengthPolicy.js";

export async function loadPlanetsAndInitScene(params: {
  engine: any;
  sun: any;
  cineParams: any;
  frameParams: any;
  timeParams: any;
  bloomIsolation: boolean;
  getGalacticTrailLengthFactor: (orbitSpeedBoost: number) => number;
}) {
  const PLUTO_CHARON_DISTANCE_SCALE = 2.5;
  const PLUTO_CHARON_LOCK_MODE: 'charonOnly' | 'mutual' = 'charonOnly';
  const {
    engine,
    sun,
    cineParams,
    frameParams,
    timeParams,
    bloomIsolation,
    getGalacticTrailLengthFactor,
  } = params;
  const planetsResult = await loadPlanets({
    sceneScale: engine.getSceneScale(),
    sizeCompressionPower: cineParams.sizeCompressionPower,
    bloomIsolation: Boolean(bloomIsolation),
    addToScene: (obj: any) => engine.add(obj),
    getAdaptiveTrailLength: (name: string) =>
      getPlanetTrailLengthByMode({
        mode: frameParams.mode,
        name,
        trailLength: cineParams.trailLength,
        orbitSpeedBoost: timeParams.orbitSpeedBoost,
        getGalacticTrailLengthFactor,
      }),
    enableTrail: Boolean(cineParams.trail),
    scene: engine.getScene(),
    plutoCharonDistanceScale: PLUTO_CHARON_DISTANCE_SCALE,
    plutoCharonLockMode: PLUTO_CHARON_LOCK_MODE,
    enableBinaryDebugHelper: Boolean((globalThis as any).__DEBUG_BINARY_BARYCENTER__),
  });

  const planets = planetsResult.planets;
  const planetMeta = planetsResult.planetMeta;

  planets.forEach((planet: any) => {
    planet.root.visible = true;
  });

  if (cineParams.trail) {
    sun.enableTrail(
      engine.getScene(),
      getSunTrailLengthByMode({
        mode: frameParams.mode,
        trailLength: cineParams.trailLength,
        orbitSpeedBoost: timeParams.orbitSpeedBoost,
        getGalacticTrailLengthFactor,
      }),
    );
  }

  return {
    planets,
    planetMeta,
  };
}

export function startSyncAndSimulation(params: {
  engine: any;
  sun: any;
  planets: Map<string, any>;
  state: any;
  timeParams: any;
  cineParams: any;
  getTrailParams: () => any;
  cameraParams: any;
  frameParams: any;
  getOrbitRatioNormalized: (name: string) => number;
  getPlanetOrbitBoost: (name: string, boost: number) => number;
  getOrbitDistanceMultiplier: (name: string, baseScale: number) => number;
  baseVisualRotation: number;
  cameraController: any;
  getFocusBodyRenderRadius: (bodyName: string) => number;
  onUnfocus: () => void;
  isMotionFreezeActive?: () => boolean;
}) {
  const {
    engine,
    sun,
    planets,
    state,
    timeParams,
    cineParams,
    getTrailParams,
    cameraParams,
    frameParams,
    getOrbitRatioNormalized,
    getPlanetOrbitBoost,
    getOrbitDistanceMultiplier,
    baseVisualRotation,
    cameraController,
    getFocusBodyRenderRadius,
    onUnfocus,
    isMotionFreezeActive,
  } = params;

  const sync = new SolarSync(
    (import.meta as any).env?.VITE_SOLAR_SERVER ||
      ((import.meta as any).env.PROD ? "/" : "http://localhost:3001"),
    (t: number, l: number) => {
      state.syncedTime = t;
      state.latencyMs = l;
    },
  );
  sync.start();

  registerSimulationTick({
    engine,
    sync,
    sun,
    planets,
    state,
    timeParams,
    cineParams,
    getTrailParams,
    cameraParams,
    frameParams,
    getOrbitRatioNormalized,
    getPlanetOrbitBoost,
    getOrbitDistanceMultiplier,
    baseVisualRotation,
    cameraController,
    getFocusBodyRenderRadius,
    onUnfocus,
    isMotionFreezeActive,
  });

  return { sync };
}
