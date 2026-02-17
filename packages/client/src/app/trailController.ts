import {
  getAdaptiveTrailLength,
  getGalacticTrailLengthFactor,
} from "./visualMath.js";

export type TrailMode = "cinematic" | "galactic";

export function createTrailController(params: {
  engine: any;
  sun: any;
  state: any;
  getPlanets: () => Map<string, any>;
  cineParams: { trail: boolean; trailLength: number };
  frameParams: { mode: TrailMode };
  timeParams: { orbitSpeedBoost: number };
  galacticTrailScaleOverride: Record<string, number>;
}) {
  const getGalacticPlanetTrailModeMult = (orbitSpeedBoost: number) =>
    orbitSpeedBoost < 0.35 ? 10 : 1; // L only
  const getGalacticSunTrailModeMult = (orbitSpeedBoost: number) =>
    orbitSpeedBoost >= 0.35 && orbitSpeedBoost < 1 ? 5 : 1; // M only
  const getGalacticTrailScaleOverrideForSpeed = (orbitSpeedBoost: number) =>
    orbitSpeedBoost >= 0.35 && orbitSpeedBoost < 1
      ? {
          ...galacticTrailScaleOverride,
          Mercury: 4,
          Venus: 4,
          Earth: 4,
          Mars: 4,
        }
      : galacticTrailScaleOverride;

  const {
    engine,
    sun,
    state,
    getPlanets,
    cineParams,
    frameParams,
    timeParams,
    galacticTrailScaleOverride,
  } = params;

  function resetAllTrails(): void {
    sun.resetTrail();
    getPlanets().forEach((p) => p.resetTrail());
  }

  function reseedAllTrailsFromCurrentPose(): void {
    sun.pushTrailPoint(sun.mesh.position);
    getPlanets().forEach((p, name) => {
      if (name === "Moon" || name === "Phobos" || name === "Deimos" || name === "Io" || name === "Europa" || name === "Ganymede" || name === "Callisto") return;
      p.pushTrailPoint(p.root.position);
    });
  }

  function hardResetTrails(frames = 2): void {
    const step = (n: number) => {
      resetAllTrails();
      if (n > 1) requestAnimationFrame(() => step(n - 1));
    };
    step(Math.max(1, Math.floor(frames)));
  }

  function triggerTrailReset(frames = 4): void {
    state.pendingTrailFullResetFrames = Math.max(1, Math.floor(frames));
    hardResetTrails(Math.max(3, frames));
  }

  function rebuildAllTrails(): void {
    if (!cineParams.trail) return;
    const scene = engine.getScene();
    sun.disableTrail?.(scene);
    getPlanets().forEach((p) => p.disableTrail?.(scene));
    const galacticTrailFactor = getGalacticTrailLengthFactor(timeParams.orbitSpeedBoost);
    const galacticPlanetTrailLength =
      cineParams.trailLength *
      galacticTrailFactor *
      getGalacticPlanetTrailModeMult(timeParams.orbitSpeedBoost);
    const galacticSunTrailLength =
      cineParams.trailLength *
      galacticTrailFactor *
      getGalacticSunTrailModeMult(timeParams.orbitSpeedBoost);

    const sunTrailLength =
      frameParams.mode === "galactic"
        ? Math.max(64, Math.floor(galacticSunTrailLength))
        : Math.max(64, Math.floor(cineParams.trailLength));
    sun.enableTrail?.(scene, sunTrailLength);

    getPlanets().forEach((planet, name) => {
      if (name === "Moon" || name === "Phobos" || name === "Deimos" || name === "Io" || name === "Europa" || name === "Ganymede" || name === "Callisto") return;
      const len = getAdaptiveTrailLength(
        name,
        frameParams.mode === "galactic"
          ? galacticPlanetTrailLength
          : cineParams.trailLength,
        timeParams.orbitSpeedBoost,
        {
          trailScaleOverride:
            frameParams.mode === "galactic"
              ? getGalacticTrailScaleOverrideForSpeed(timeParams.orbitSpeedBoost)
              : undefined,
        },
      );
      planet.enableTrail?.(scene, Math.max(40, Math.floor(len)));
    });
  }

  return {
    resetAllTrails,
    reseedAllTrailsFromCurrentPose,
    hardResetTrails,
    triggerTrailReset,
    rebuildAllTrails,
  };
}
