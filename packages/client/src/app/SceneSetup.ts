import * as THREE from 'three';
import { AU, ORBITAL_DATA, type PlanetElements } from '@solbit/shared';
import { Planet } from '../entities/Planet.js';
import { Sun } from '../entities/Sun.js';
import { galacticRadiusScaleToRadius, galacticSpeedScaleToBoost } from '../config/cinematic.js';
import { scaleOrbitRadiusPower } from '../entities/scale.js';

export function createSun(unitsPerMeter: number, defaults: any) {
  const sun = new Sun(unitsPerMeter);
  sun.setGalacticParams({
    enabled: defaults.galacticEnabled,
    speedBoost: galacticSpeedScaleToBoost(defaults.galacticSpeedScale),
    radiusScale: galacticRadiusScaleToRadius(defaults.galacticRadiusScale),
    tiltDeg: defaults.galacticTiltDeg
  });
  return sun;
}

export async function loadPlanets(opts: {
  sceneScale: number;
  sizeCompressionPower: number;
  bloomIsolation: boolean;
  addToScene: (obj: any) => void;
  getAdaptiveTrailLength: (name: string) => number;
  enableTrail: boolean;
  scene: any;
}) {
  const DEG2RAD = Math.PI / 180;
  const MOON_ELEMENTS: PlanetElements = {
    a: 384_400_000 / AU,
    e: 0.0549,
    i: 5.145 * DEG2RAD,
    L: 218.316 * DEG2RAD,
    w: 318.15 * DEG2RAD,
    period: 27.321661 * 86400,
    rotationPeriod: 655.728,
    axialTilt: 6.68
  };
  const planets = new Map<string, Planet>();
  const planetMeta = new Map<string, { colorHex: string; radiusKm: number }>();
  const base = (import.meta as any).env?.VITE_SOLAR_SERVER || ((import.meta as any).env.PROD ? '' : 'http://localhost:3001');
  const tryUrls = ['/api/planets', `${base}/api/planets`];
  const physicalRadiiMeters: Record<string, number> = {
    Moon: 1.7374e6,
    Mercury: 2.439e6, Venus: 6.052e6, Earth: 6.371e6, Mars: 3.390e6,
    Jupiter: 6.9911e7, Saturn: 5.8232e7, Uranus: 2.5362e7, Neptune: 2.4622e7
  };
  const planetVisualRatio: Record<string, number> = {
    Moon: 0.22,
    Mercury: 0.75, Venus: 0.98, Earth: 1.0, Mars: 0.83, Jupiter: 2.06, Saturn: 1.96, Uranus: 1.52, Neptune: 1.5
  };
  const getSyntheticRadiusMeters = (name: string, earthRadiusMeters: number, sizePower: number) => {
    const ratio = planetVisualRatio[name] ?? 1;
    const p = Math.max(0.2, sizePower);
    return earthRadiusMeters * Math.pow(ratio, 1 / p);
  };

  for (const url of tryUrls) {
    try {
      const res = await fetch(url);
      if (!res.ok) {
        console.error(`[SceneSetup] Failed to fetch ${url}: ${res.status} ${res.statusText}`);
        throw new Error(`HTTP ${res.status}`);
      }
      const data = await res.json();
      const colors: Record<string, number> = {
        Moon: 0xb6b6b6,
        Mercury: 0xaaaaaa, Venus: 0xccaa66, Earth: 0x3366ff, Mars: 0xff5533,
        Jupiter: 0xd2b48c, Saturn: 0xf5deb3, Uranus: 0x66ccff, Neptune: 0x3333ff
      };
      Object.keys(data).forEach((name) => {
        if (name === 'Sun') return;
        const el = data[name];
        const r = getSyntheticRadiusMeters(name, physicalRadiiMeters.Earth, opts.sizeCompressionPower);
        const c = colors[name] ?? 0xffffff;
        const p = new Planet(name, el, r, c, opts.sceneScale);
        p.setBloomIsolation(Boolean(opts.bloomIsolation));
        planets.set(name, p);
        planetMeta.set(name, { colorHex: `#${c.toString(16).padStart(6, '0')}`, radiusKm: Math.round(r / 1000) });
        opts.addToScene(p.root);
        if (opts.enableTrail) p.enableTrail(opts.scene, opts.getAdaptiveTrailLength(name));
      });
      const earth = planets.get('Earth');
      if (earth) {
        const moonRadius = getSyntheticRadiusMeters('Moon', physicalRadiiMeters.Earth, opts.sizeCompressionPower);
        const moon = new Planet('Moon', MOON_ELEMENTS, moonRadius, colors.Moon, opts.sceneScale);
        moon.setBloomIsolation(Boolean(opts.bloomIsolation));
        planets.set('Moon', moon);
        planetMeta.set('Moon', { colorHex: '#b6b6b6', radiusKm: Math.round(moonRadius / 1000) });
        opts.addToScene(moon.root);
      }

      console.log(`[SceneSetup] Successfully loaded ${Object.keys(data).length} planets from ${url}`);
      return { planets, planetMeta };
    } catch (err) {
      console.error(`[SceneSetup] Error loading planets from ${url}:`, err);
      // try next endpoint
    }
  }
  console.error('[SceneSetup] All planet load attempts failed.');
  return { planets, planetMeta };
}

export function getNeptuneOrbit(distanceScaleFactor: number) {
  return scaleOrbitRadiusPower(ORBITAL_DATA.Neptune.a * AU, distanceScaleFactor);
}
