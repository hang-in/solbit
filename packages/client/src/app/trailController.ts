import { getGalacticTrailLengthFactor } from "./visualMath.js";
import {
  getPlanetTrailLengthByMode,
  getSunTrailLengthByMode,
  type TrailMode,
} from "./trailLengthPolicy.js";

export function createTrailController(params: {
  engine: any;
  sun: any;
  state: any;
  getPlanets: () => Map<string, any>;
  cineParams: { trail: boolean; trailLength: number };
  frameParams: { mode: TrailMode };
  timeParams: { orbitSpeedBoost: number };
}) {
  const {
    engine,
    sun,
    state,
    getPlanets,
    cineParams,
    frameParams,
    timeParams,
  } = params;

  function resetAllTrails(): void {
    sun.resetTrail();
    getPlanets().forEach((p) => p.resetTrail());
  }

  function reseedAllTrailsFromCurrentPose(): void {
    sun.pushTrailPoint(sun.mesh.position);
    getPlanets().forEach((p, name) => {
      if (
        name === "Moon" ||
        name === "Phobos" ||
        name === "Deimos" ||
        name === "Io" ||
        name === "Europa" ||
        name === "Ganymede" ||
        name === "Callisto" ||
        name === "Mimas" ||
        name === "Enceladus" ||
        name === "Tethys" ||
        name === "Dione" ||
        name === "Rhea" ||
        name === "Titan" ||
        name === "Hyperion" ||
        name === "Iapetus" ||
        name === "Phoebe"
      ) return;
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
    sun.enableTrail?.(
      scene,
      getSunTrailLengthByMode({
        mode: frameParams.mode,
        trailLength: cineParams.trailLength,
        orbitSpeedBoost: timeParams.orbitSpeedBoost,
        getGalacticTrailLengthFactor,
      }),
    );

    getPlanets().forEach((planet, name) => {
      if (
        name === "Moon" ||
        name === "Phobos" ||
        name === "Deimos" ||
        name === "Io" ||
        name === "Europa" ||
        name === "Ganymede" ||
        name === "Callisto" ||
        name === "Mimas" ||
        name === "Enceladus" ||
        name === "Tethys" ||
        name === "Dione" ||
        name === "Rhea" ||
        name === "Titan" ||
        name === "Hyperion" ||
        name === "Iapetus" ||
        name === "Phoebe"
      ) return;
      const len = getPlanetTrailLengthByMode({
        mode: frameParams.mode,
        name,
        trailLength: cineParams.trailLength,
        orbitSpeedBoost: timeParams.orbitSpeedBoost,
        getGalacticTrailLengthFactor,
      });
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
