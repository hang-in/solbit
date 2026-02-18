export type PlanetElements = {
  a: number;
  e: number;
  i: number;
  L: number;
  w: number;
  period: number; // seconds
  rotationPeriod: number; // hours (can be negative for retrograde)
  axialTilt: number; // degrees
};

export const AU = 149597870700;
const DEG2RAD = Math.PI / 180;
const TWO_PI = Math.PI * 2;

export type Vec3 = { x: number; y: number; z: number };
// 근사치: 은하 중심 공전 속도 ~220 km/s 를 +X 축으로 가정 (단위: m/s)
export const GALACTIC_VELOCITY: Vec3 = { x: 2.2e5, y: 0, z: 0 };

export const EPOCH_MS = Date.UTC(2025, 0, 1);

// NASA/JPL J2000 평균 궤도요소(시네마틱 시각화용 근사)
export const ORBITAL_DATA: Record<string, PlanetElements> = {
  Sun:     { a: 0, e: 0, i: 0, L: 0, w: 0, period: 1, rotationPeriod: 609.12, axialTilt: 7.25 },
  Mercury: { a: 0.38709893, e: 0.20563069, i: 7.00487 * DEG2RAD, L: 252.25084 * DEG2RAD, w: 77.45645 * DEG2RAD, period: 87.969 * 86400, rotationPeriod: 1407.5, axialTilt: 0.034 },
  Venus:   { a: 0.72333199, e: 0.00677323, i: 3.39471 * DEG2RAD, L: 181.97973 * DEG2RAD, w: 131.53298 * DEG2RAD, period: 224.701 * 86400, rotationPeriod: -5832.5, axialTilt: 177.36 },
  Earth:   { a: 1.00000011, e: 0.01671022, i: 0.00005 * DEG2RAD, L: 100.46435 * DEG2RAD, w: 102.94719 * DEG2RAD, period: 365.256 * 86400, rotationPeriod: 23.934, axialTilt: 23.44 },
  Mars:    { a: 1.52366231, e: 0.09341233, i: 1.85061 * DEG2RAD, L: 355.45332 * DEG2RAD, w: 336.04084 * DEG2RAD, period: 686.980 * 86400, rotationPeriod: 24.623, axialTilt: 25.19 },
  Jupiter: { a: 5.20336301, e: 0.04839266, i: 1.30530 * DEG2RAD, L: 34.40438  * DEG2RAD, w: 14.75385  * DEG2RAD, period: 4332.589 * 86400, rotationPeriod: 9.925, axialTilt: 3.13 },
  Saturn:  { a: 9.53707032, e: 0.05415060, i: 2.48446 * DEG2RAD, L: 49.94432  * DEG2RAD, w: 92.43194  * DEG2RAD, period: 10759.22 * 86400, rotationPeriod: 10.656, axialTilt: 26.73 },
  Uranus:  { a: 19.19126393,e: 0.04716771, i: 0.76986 * DEG2RAD, L: 313.23218 * DEG2RAD, w: 170.96424 * DEG2RAD, period: 30685.4 * 86400, rotationPeriod: 17.24, axialTilt: 97.77 },
  Neptune: { a: 30.06896348,e: 0.00858587, i: 1.76917 * DEG2RAD, L: 304.88003 * DEG2RAD, w: 44.97135  * DEG2RAD, period: 60190 * 86400, rotationPeriod: 16.11, axialTilt: 28.32 },
  Pluto:   { a: 39.48211675,e: 0.24882730, i: 17.14001206 * DEG2RAD, L: 238.92903833 * DEG2RAD, w: 224.06891629 * DEG2RAD, period: 90560 * 86400, rotationPeriod: -153.293, axialTilt: 122.53 }
};

export function getOrbitPosition(elements: PlanetElements, epochMs: number) {
  const dt = (epochMs - EPOCH_MS) / 1000;
  const n = TWO_PI / elements.period;
  let M = (elements.L - elements.w) + n * dt;
  M = ((M % TWO_PI) + TWO_PI) % TWO_PI;

  let E = elements.e < 0.8 ? M : Math.PI;
  for (let k = 0; k < 10; k++) {
    const f = E - elements.e * Math.sin(E) - M;
    const fp = 1 - elements.e * Math.cos(E);
    E -= f / fp;
  }
  const xOrb = elements.a * (Math.cos(E) - elements.e);
  const yOrb = elements.a * Math.sqrt(1 - elements.e * elements.e) * Math.sin(E);

  const cosi = Math.cos(elements.i);
  const sini = Math.sin(elements.i);
  const cosw = Math.cos(elements.w);
  const sinw = Math.sin(elements.w);
  const x = cosw * xOrb - sinw * yOrb;
  const y = sinw * xOrb + cosw * yOrb;
  const z = y * sini;
  const y2 = y * cosi;
  // Keep world as Y-up by mapping orbit base plane to XZ.
  // Old frame: base orbit normal +Z, coordinates (x, y2, z)
  // New frame: rotate by -90deg around X => (x, z, -y2), base orbit normal +Y
  return { x: x * AU, y: z * AU, z: -y2 * AU };
}
