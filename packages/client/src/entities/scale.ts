export type Vec3Like = { x: number; y: number; z: number };

const DISTANCE_NORMALIZER = 1e11;
// 0.5 -> 0.42:
// keeps inner planets readable while compressing far outer orbits more aggressively.
const DISTANCE_POWER = 0.42;

export function scaleOrbitRadiusPower(realDistance: number, scaleFactor: number) {
  const normalized = Math.max(0, realDistance) / DISTANCE_NORMALIZER;
  return scaleFactor * Math.pow(normalized, DISTANCE_POWER);
}

export function scaleOrbitPositionLog(position: Vec3Like, logScaleFactor: number): Vec3Like {
  const { x, y, z } = position;
  const radius = Math.sqrt(x * x + y * y + z * z);
  if (radius <= 0) {
    return { x: 0, y: 0, z: 0 };
  }
  const scaledRadius = scaleOrbitRadiusPower(radius, logScaleFactor);
  const invRadius = 1 / radius;
  return {
    x: x * invRadius * scaledRadius,
    y: y * invRadius * scaledRadius,
    z: z * invRadius * scaledRadius
  };
}
