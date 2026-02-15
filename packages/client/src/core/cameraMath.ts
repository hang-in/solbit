export type Vec3Like = { x: number; y: number; z: number };

const MIN_DISTANCE_EPSILON = 1e-6;
const MIN_DIRECTION_LENGTH_SQ = 1e-12;

export function computeFocusDistance(fovDeg: number, radius: number, fillFraction = 0.6, aspect = 1) {
  const thetaV = ((fovDeg || 60) * Math.PI) / 180 / 2;
  const safeAspect = Math.max(aspect || 1, MIN_DISTANCE_EPSILON);
  const thetaH = Math.atan(Math.tan(thetaV) * safeAspect);
  // Narrow viewports (aspect < 1) are width-limited, so use the tighter half-FOV.
  const limitingTheta = Math.max(MIN_DISTANCE_EPSILON, Math.min(thetaV, thetaH));
  const safeFill = Math.max(fillFraction, MIN_DISTANCE_EPSILON);
  const H = radius / safeFill;
  const geometricDistance = H / Math.tan(limitingTheta);
  const minDistance = Math.max(radius * 2, MIN_DISTANCE_EPSILON);
  return Math.max(geometricDistance, minDistance);
}

export function computeFocusCameraPosition(target: Vec3Like, cameraPos: Vec3Like, distance: number): Vec3Like {
  const dx = cameraPos.x - target.x;
  const dy = cameraPos.y - target.y;
  const dz = cameraPos.z - target.z;
  const lenSq = dx * dx + dy * dy + dz * dz;
  if (lenSq < MIN_DIRECTION_LENGTH_SQ) {
    return { x: target.x, y: target.y, z: target.z + distance };
  }
  const invLen = 1 / Math.sqrt(lenSq);
  return {
    x: target.x + dx * invLen * distance,
    y: target.y + dy * invLen * distance,
    z: target.z + dz * invLen * distance
  };
}
