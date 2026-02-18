import { SolarSync } from "../hooks/useSolarSync.js";
import { loadPlanets } from "./SceneSetup.js";
import { registerSimulationTick } from "./registerSimulationTick.js";

export async function loadPlanetsAndInitScene(params: {
  engine: any;
  sun: any;
  cineParams: any;
  frameParams: any;
  timeParams: any;
  bloomIsolation: boolean;
  galacticTrailScaleOverride: Record<string, number>;
  getAdaptiveTrailLength: (
    name: string,
    baseLength: number,
    speedBoost: number,
    options?: { trailScaleOverride?: Record<string, number> },
  ) => number;
  getGalacticTrailLengthFactor: (orbitSpeedBoost: number) => number;
}) {
  const getGalacticPlanetTrailModeMult = (orbitSpeedBoost: number) =>
    orbitSpeedBoost < 0.35 ? 10 : 1; // L only
  const getGalacticSunTrailModeMult = (orbitSpeedBoost: number) =>
    orbitSpeedBoost >= 0.35 && orbitSpeedBoost < 1 ? 5 : 1; // M only
  const {
    engine,
    sun,
    cineParams,
    frameParams,
    timeParams,
    bloomIsolation,
    galacticTrailScaleOverride,
    getAdaptiveTrailLength,
    getGalacticTrailLengthFactor,
  } = params;
  const galacticTrailScaleOverrideForSpeed =
    timeParams.orbitSpeedBoost >= 0.35 && timeParams.orbitSpeedBoost < 1
      ? {
          ...galacticTrailScaleOverride,
          Mercury: 4,
          Venus: 4,
          Earth: 4,
          Mars: 4,
        }
      : galacticTrailScaleOverride;

  const planetsResult = await loadPlanets({
    sceneScale: engine.getSceneScale(),
    sizeCompressionPower: cineParams.sizeCompressionPower,
    bloomIsolation: Boolean(bloomIsolation),
    addToScene: (obj: any) => engine.add(obj),
    getAdaptiveTrailLength: (name: string) =>
      getAdaptiveTrailLength(
        name,
        frameParams.mode === "galactic"
          ? cineParams.trailLength *
              getGalacticTrailLengthFactor(timeParams.orbitSpeedBoost) *
              getGalacticPlanetTrailModeMult(timeParams.orbitSpeedBoost)
          : cineParams.trailLength,
        timeParams.orbitSpeedBoost,
        {
          trailScaleOverride:
            frameParams.mode === "galactic"
              ? galacticTrailScaleOverrideForSpeed
              : undefined,
        },
      ),
    enableTrail: Boolean(cineParams.trail),
    scene: engine.getScene(),
  });

  const planets = planetsResult.planets;
  const planetMeta = planetsResult.planetMeta;

  planets.forEach((planet: any) => {
    planet.root.visible = true;
  });

  if (cineParams.trail) {
    const initialTrailLength =
      frameParams.mode === "galactic"
        ? cineParams.trailLength *
          getGalacticTrailLengthFactor(timeParams.orbitSpeedBoost) *
          getGalacticSunTrailModeMult(timeParams.orbitSpeedBoost)
        : cineParams.trailLength;
    sun.enableTrail(
      engine.getScene(),
      Math.max(64, Math.floor(initialTrailLength)),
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
