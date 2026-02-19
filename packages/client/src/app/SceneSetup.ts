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
  plutoCharonDistanceScale?: number;
  plutoCharonLockMode?: 'charonOnly' | 'mutual';
  enableBinaryDebugHelper?: boolean;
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
  const PHOBOS_ELEMENTS: PlanetElements = {
    a: 9_376_000 / AU,
    e: 0.0151,
    i: 1.093 * DEG2RAD,
    L: 45 * DEG2RAD,
    w: 150 * DEG2RAD,
    period: 0.31891 * 86400,
    rotationPeriod: 7.65,
    axialTilt: 0
  };
  const DEIMOS_ELEMENTS: PlanetElements = {
    a: 23_463_000 / AU,
    e: 0.0002,
    i: 0.93 * DEG2RAD,
    L: 120 * DEG2RAD,
    w: 260 * DEG2RAD,
    period: 1.26244 * 86400,
    rotationPeriod: 30.3,
    axialTilt: 0
  };
  const IO_ELEMENTS: PlanetElements = {
    a: 421_700_000 / AU,
    e: 0.0041,
    i: 0.05 * DEG2RAD,
    L: 30 * DEG2RAD,
    w: 60 * DEG2RAD,
    period: 1.769 * 86400,
    rotationPeriod: 42.46,
    axialTilt: 0
  };
  const EUROPA_ELEMENTS: PlanetElements = {
    a: 671_034_000 / AU,
    e: 0.009,
    i: 0.47 * DEG2RAD,
    L: 120 * DEG2RAD,
    w: 200 * DEG2RAD,
    period: 3.551 * 86400,
    rotationPeriod: 85.22,
    axialTilt: 0
  };
  const GANYMEDE_ELEMENTS: PlanetElements = {
    a: 1_070_412_000 / AU,
    e: 0.0013,
    i: 0.21 * DEG2RAD,
    L: 210 * DEG2RAD,
    w: 15 * DEG2RAD,
    period: 7.155 * 86400,
    rotationPeriod: 171.72,
    axialTilt: 0
  };
  const CALLISTO_ELEMENTS: PlanetElements = {
    a: 1_882_709_000 / AU,
    e: 0.0074,
    i: 0.28 * DEG2RAD,
    L: 300 * DEG2RAD,
    w: 310 * DEG2RAD,
    period: 16.689 * 86400,
    rotationPeriod: 400.54,
    axialTilt: 0
  };
  const MIMAS_ELEMENTS: PlanetElements = {
    a: 185_539_000 / AU,
    e: 0.0196,
    i: 1.57 * DEG2RAD,
    L: 40 * DEG2RAD,
    w: 0,
    period: 0.942 * 86400,
    rotationPeriod: 22.61,
    axialTilt: 0
  };
  const ENCELADUS_ELEMENTS: PlanetElements = {
    a: 238_037_000 / AU,
    e: 0.0047,
    i: 0.02 * DEG2RAD,
    L: 90 * DEG2RAD,
    w: 0,
    period: 1.370 * 86400,
    rotationPeriod: 32.88,
    axialTilt: 0
  };
  const TETHYS_ELEMENTS: PlanetElements = {
    a: 294_672_000 / AU,
    e: 0.0001,
    i: 1.12 * DEG2RAD,
    L: 140 * DEG2RAD,
    w: 0,
    period: 1.888 * 86400,
    rotationPeriod: 45.31,
    axialTilt: 0
  };
  const DIONE_ELEMENTS: PlanetElements = {
    a: 377_415_000 / AU,
    e: 0.0022,
    i: 0.02 * DEG2RAD,
    L: 190 * DEG2RAD,
    w: 0,
    period: 2.737 * 86400,
    rotationPeriod: 65.69,
    axialTilt: 0
  };
  const RHEA_ELEMENTS: PlanetElements = {
    a: 527_108_000 / AU,
    e: 0.001,
    i: 0.35 * DEG2RAD,
    L: 235 * DEG2RAD,
    w: 0,
    period: 4.518 * 86400,
    rotationPeriod: 108.43,
    axialTilt: 0
  };
  const TITAN_ELEMENTS: PlanetElements = {
    a: 1_221_870_000 / AU,
    e: 0.0288,
    i: 0.33 * DEG2RAD,
    L: 280 * DEG2RAD,
    w: 0,
    period: 15.945 * 86400,
    rotationPeriod: 382.68,
    axialTilt: 0
  };
  const HYPERION_ELEMENTS: PlanetElements = {
    a: 1_481_100_000 / AU,
    e: 0.123,
    i: 0.43 * DEG2RAD,
    L: 320 * DEG2RAD,
    w: 0,
    period: 21.277 * 86400,
    rotationPeriod: 510.65,
    axialTilt: 0
  };
  const IAPETUS_ELEMENTS: PlanetElements = {
    a: 3_560_820_000 / AU,
    e: 0.0286,
    i: 8.3 * DEG2RAD,
    L: 355 * DEG2RAD,
    w: 0,
    period: 79.3215 * 86400,
    rotationPeriod: 1903.72,
    axialTilt: 0
  };
  const PHOEBE_ELEMENTS: PlanetElements = {
    a: 12_952_000_000 / AU,
    e: 0.163,
    i: 175.2 * DEG2RAD,
    L: 35 * DEG2RAD,
    w: 0,
    period: 550.48 * 86400,
    rotationPeriod: 9.273,
    axialTilt: 0
  };
  const CHARON_ELEMENTS: PlanetElements = {
    a: 19_596_000 / AU,
    e: 0.00005,
    i: 0.0 * DEG2RAD,
    L: 0,
    w: 0,
    period: 6.38723 * 86400,
    rotationPeriod: 153.293,
    axialTilt: 0
  };
  const plutoCharonDistanceScale = Math.max(0.1, Number(opts.plutoCharonDistanceScale ?? 1.25));
  const plutoCharonLockMode =
    opts.plutoCharonLockMode === 'charonOnly' ? 'charonOnly' : 'mutual';
  const planets = new Map<string, Planet>();
  const planetMeta = new Map<string, { colorHex: string; radiusKm: number }>();
  const base = (import.meta as any).env?.VITE_SOLAR_SERVER || ((import.meta as any).env.PROD ? '' : 'http://localhost:3001');
  const tryUrls = ['/api/planets', `${base}/api/planets`];
  const physicalRadiiMeters: Record<string, number> = {
    Io: 1.8216e6,
    Europa: 1.5608e6,
    Ganymede: 2.6341e6,
    Callisto: 2.4103e6,
    Mimas: 198_200,
    Enceladus: 252_100,
    Tethys: 531_100,
    Dione: 561_400,
    Rhea: 763_800,
    Titan: 2.5747e6,
    Hyperion: 135_000,
    Iapetus: 734_500,
    Phoebe: 106_500,
    Phobos: 11_267,
    Deimos: 6_200,
    Moon: 1.7374e6,
    Charon: 606_000,
    Pluto: 1.1883e6,
    Mercury: 2.439e6, Venus: 6.052e6, Earth: 6.371e6, Mars: 3.390e6,
    Jupiter: 6.9911e7, Saturn: 5.8232e7, Uranus: 2.5362e7, Neptune: 2.4622e7
  };
  const planetVisualRatio: Record<string, number> = {
    Io: 0.286,
    Europa: 0.245,
    Ganymede: 0.413,
    Callisto: 0.378,
    Mimas: 0.031,
    Enceladus: 0.04,
    Tethys: 0.083,
    Dione: 0.088,
    Rhea: 0.12,
    Titan: 0.403,
    Hyperion: 0.021,
    Iapetus: 0.115,
    Phoebe: 0.017,
    Phobos: 0.158,
    Deimos: 0.145,
    Moon: 0.22,
    Charon: 0.17,
    Pluto: 0.4,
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
      const mergedData = { ...(ORBITAL_DATA as any), ...(data as any) } as Record<string, PlanetElements>;
      if (!('Pluto' in (data as any)) && ('Pluto' in (ORBITAL_DATA as any))) {
        console.debug('[SceneSetup] Pluto missing from /api/planets; using shared fallback data.');
      }
      const colors: Record<string, number> = {
        Io: 0xe0c77b,
        Europa: 0xcfc8b6,
        Ganymede: 0x8f8576,
        Callisto: 0x6f6a62,
        Mimas: 0xbeb7ab,
        Enceladus: 0xe8e5df,
        Tethys: 0xcfc8bf,
        Dione: 0xb9b1a8,
        Rhea: 0xb7b2ac,
        Titan: 0xc99055,
        Hyperion: 0xa98f6e,
        Iapetus: 0xd4c5a1,
        Phoebe: 0x6c6860,
        Phobos: 0x7a7368,
        Deimos: 0x8e877b,
        Moon: 0xb6b6b6,
        Charon: 0x9a9188,
        Pluto: 0xc9b49a,
        Mercury: 0xaaaaaa, Venus: 0xccaa66, Earth: 0x3366ff, Mars: 0xff5533,
        Jupiter: 0xd2b48c, Saturn: 0xf5deb3, Uranus: 0x66ccff, Neptune: 0x3333ff
      };
      Object.keys(mergedData).forEach((name) => {
        if (name === 'Sun') return;
        const el = mergedData[name];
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

        const phobosRadius = Math.max(1, moonRadius / 3);
        const phobos = new Planet('Phobos', PHOBOS_ELEMENTS, phobosRadius, colors.Phobos, opts.sceneScale);
        phobos.setBloomIsolation(Boolean(opts.bloomIsolation));
        planets.set('Phobos', phobos);
        planetMeta.set('Phobos', { colorHex: '#7a7368', radiusKm: Math.max(1, Math.round(phobosRadius / 1000)) });
        opts.addToScene(phobos.root);

        const deimosRadius = Math.max(1, moonRadius / 4);
        const deimos = new Planet('Deimos', DEIMOS_ELEMENTS, deimosRadius, colors.Deimos, opts.sceneScale);
        deimos.setBloomIsolation(Boolean(opts.bloomIsolation));
        planets.set('Deimos', deimos);
        planetMeta.set('Deimos', { colorHex: '#8e877b', radiusKm: Math.max(1, Math.round(deimosRadius / 1000)) });
        opts.addToScene(deimos.root);

        const ioRadius = getSyntheticRadiusMeters('Io', physicalRadiiMeters.Earth, opts.sizeCompressionPower);
        const io = new Planet('Io', IO_ELEMENTS, ioRadius, colors.Io, opts.sceneScale);
        io.setBloomIsolation(Boolean(opts.bloomIsolation));
        planets.set('Io', io);
        planetMeta.set('Io', { colorHex: '#e0c77b', radiusKm: Math.max(1, Math.round(ioRadius / 1000)) });
        opts.addToScene(io.root);

        const europaRadius = getSyntheticRadiusMeters('Europa', physicalRadiiMeters.Earth, opts.sizeCompressionPower);
        const europa = new Planet('Europa', EUROPA_ELEMENTS, europaRadius, colors.Europa, opts.sceneScale);
        europa.setBloomIsolation(Boolean(opts.bloomIsolation));
        planets.set('Europa', europa);
        planetMeta.set('Europa', { colorHex: '#cfc8b6', radiusKm: Math.max(1, Math.round(europaRadius / 1000)) });
        opts.addToScene(europa.root);

        const ganymedeRadius = getSyntheticRadiusMeters('Ganymede', physicalRadiiMeters.Earth, opts.sizeCompressionPower);
        const ganymede = new Planet('Ganymede', GANYMEDE_ELEMENTS, ganymedeRadius, colors.Ganymede, opts.sceneScale);
        ganymede.setBloomIsolation(Boolean(opts.bloomIsolation));
        planets.set('Ganymede', ganymede);
        planetMeta.set('Ganymede', { colorHex: '#8f8576', radiusKm: Math.max(1, Math.round(ganymedeRadius / 1000)) });
        opts.addToScene(ganymede.root);

        const callistoRadius = getSyntheticRadiusMeters('Callisto', physicalRadiiMeters.Earth, opts.sizeCompressionPower);
        const callisto = new Planet('Callisto', CALLISTO_ELEMENTS, callistoRadius, colors.Callisto, opts.sceneScale);
        callisto.setBloomIsolation(Boolean(opts.bloomIsolation));
        planets.set('Callisto', callisto);
        planetMeta.set('Callisto', { colorHex: '#6f6a62', radiusKm: Math.max(1, Math.round(callistoRadius / 1000)) });
        opts.addToScene(callisto.root);

        const mimasRadius = getSyntheticRadiusMeters('Mimas', physicalRadiiMeters.Earth, opts.sizeCompressionPower);
        const mimas = new Planet('Mimas', MIMAS_ELEMENTS, mimasRadius, colors.Mimas, opts.sceneScale);
        mimas.setBloomIsolation(Boolean(opts.bloomIsolation));
        planets.set('Mimas', mimas);
        planetMeta.set('Mimas', { colorHex: '#beb7ab', radiusKm: Math.max(1, Math.round(mimasRadius / 1000)) });
        opts.addToScene(mimas.root);

        const enceladusRadius = getSyntheticRadiusMeters('Enceladus', physicalRadiiMeters.Earth, opts.sizeCompressionPower);
        const enceladus = new Planet('Enceladus', ENCELADUS_ELEMENTS, enceladusRadius, colors.Enceladus, opts.sceneScale);
        enceladus.setBloomIsolation(Boolean(opts.bloomIsolation));
        planets.set('Enceladus', enceladus);
        planetMeta.set('Enceladus', { colorHex: '#e8e5df', radiusKm: Math.max(1, Math.round(enceladusRadius / 1000)) });
        opts.addToScene(enceladus.root);

        const tethysRadius = getSyntheticRadiusMeters('Tethys', physicalRadiiMeters.Earth, opts.sizeCompressionPower);
        const tethys = new Planet('Tethys', TETHYS_ELEMENTS, tethysRadius, colors.Tethys, opts.sceneScale);
        tethys.setBloomIsolation(Boolean(opts.bloomIsolation));
        planets.set('Tethys', tethys);
        planetMeta.set('Tethys', { colorHex: '#cfc8bf', radiusKm: Math.max(1, Math.round(tethysRadius / 1000)) });
        opts.addToScene(tethys.root);

        const dioneRadius = getSyntheticRadiusMeters('Dione', physicalRadiiMeters.Earth, opts.sizeCompressionPower);
        const dione = new Planet('Dione', DIONE_ELEMENTS, dioneRadius, colors.Dione, opts.sceneScale);
        dione.setBloomIsolation(Boolean(opts.bloomIsolation));
        planets.set('Dione', dione);
        planetMeta.set('Dione', { colorHex: '#b9b1a8', radiusKm: Math.max(1, Math.round(dioneRadius / 1000)) });
        opts.addToScene(dione.root);

        const rheaRadius = getSyntheticRadiusMeters('Rhea', physicalRadiiMeters.Earth, opts.sizeCompressionPower);
        const rhea = new Planet('Rhea', RHEA_ELEMENTS, rheaRadius, colors.Rhea, opts.sceneScale);
        rhea.setBloomIsolation(Boolean(opts.bloomIsolation));
        planets.set('Rhea', rhea);
        planetMeta.set('Rhea', { colorHex: '#b7b2ac', radiusKm: Math.max(1, Math.round(rheaRadius / 1000)) });
        opts.addToScene(rhea.root);

        const titanRadius = getSyntheticRadiusMeters('Titan', physicalRadiiMeters.Earth, opts.sizeCompressionPower);
        const titan = new Planet('Titan', TITAN_ELEMENTS, titanRadius, colors.Titan, opts.sceneScale);
        titan.setBloomIsolation(Boolean(opts.bloomIsolation));
        planets.set('Titan', titan);
        planetMeta.set('Titan', { colorHex: '#c99055', radiusKm: Math.max(1, Math.round(titanRadius / 1000)) });
        opts.addToScene(titan.root);

        const hyperionRadius = getSyntheticRadiusMeters('Hyperion', physicalRadiiMeters.Earth, opts.sizeCompressionPower);
        const hyperion = new Planet('Hyperion', HYPERION_ELEMENTS, hyperionRadius, colors.Hyperion, opts.sceneScale);
        hyperion.setBloomIsolation(Boolean(opts.bloomIsolation));
        planets.set('Hyperion', hyperion);
        planetMeta.set('Hyperion', { colorHex: '#a98f6e', radiusKm: Math.max(1, Math.round(hyperionRadius / 1000)) });
        opts.addToScene(hyperion.root);

        const iapetusRadius = getSyntheticRadiusMeters('Iapetus', physicalRadiiMeters.Earth, opts.sizeCompressionPower);
        const iapetus = new Planet('Iapetus', IAPETUS_ELEMENTS, iapetusRadius, colors.Iapetus, opts.sceneScale);
        iapetus.setBloomIsolation(Boolean(opts.bloomIsolation));
        planets.set('Iapetus', iapetus);
        planetMeta.set('Iapetus', { colorHex: '#d4c5a1', radiusKm: Math.max(1, Math.round(iapetusRadius / 1000)) });
        opts.addToScene(iapetus.root);

        const phoebeRadius = getSyntheticRadiusMeters('Phoebe', physicalRadiiMeters.Earth, opts.sizeCompressionPower);
        const phoebe = new Planet('Phoebe', PHOEBE_ELEMENTS, phoebeRadius, colors.Phoebe, opts.sceneScale);
        phoebe.setBloomIsolation(Boolean(opts.bloomIsolation));
        planets.set('Phoebe', phoebe);
        planetMeta.set('Phoebe', { colorHex: '#6c6860', radiusKm: Math.max(1, Math.round(phoebeRadius / 1000)) });
        opts.addToScene(phoebe.root);
      }

      const pluto = planets.get('Pluto');
      if (pluto) {
        const charonRadius = getSyntheticRadiusMeters('Charon', physicalRadiiMeters.Earth, opts.sizeCompressionPower);
        const charon = new Planet('Charon', CHARON_ELEMENTS, charonRadius, colors.Charon, opts.sceneScale);
        charon.setBloomIsolation(Boolean(opts.bloomIsolation));
        planets.set('Charon', charon);
        planetMeta.set('Charon', { colorHex: '#9a9188', radiusKm: Math.max(1, Math.round(charonRadius / 1000)) });
        opts.addToScene(charon.root);
        if (opts.enableTrail) charon.enableTrail(opts.scene, opts.getAdaptiveTrailLength('Charon'));

        let barycenterHelper: any = null;
        if (Boolean(opts.enableBinaryDebugHelper)) {
          const helperSize = Math.max(0.5, pluto.getRenderRadius() * 0.8);
          const helperGeo = new THREE.BufferGeometry();
          const helperPositions = new Float32Array([
            -helperSize, 0, 0,  helperSize, 0, 0,
            0, -helperSize, 0,  0, helperSize, 0,
            0, 0, -helperSize,  0, 0, helperSize
          ]);
          helperGeo.setAttribute('position', new THREE.BufferAttribute(helperPositions, 3));
          const helperMat = new THREE.LineBasicMaterial({
            color: 0xff4d7a,
            transparent: true,
            opacity: 0.9,
            depthWrite: false
          });
          barycenterHelper = new THREE.LineSegments(helperGeo, helperMat);
          barycenterHelper.name = 'PlutoBarycenterHelper';
          barycenterHelper.frustumCulled = false;
          opts.addToScene(barycenterHelper);
        }

        // Binary system metadata (consumed by simulation tick):
        // secondaryMassRatio = m_charon / m_pluto.
        const binaryMeta = {
          enabled: true,
          systemName: 'Pluto-Charon',
          role: 'primary' as const,
          companionName: 'Charon',
          semimajorMeters: 19_596_000,
          orbitalPeriodSec: CHARON_ELEMENTS.period,
          secondaryMassRatio: 0.1217,
          distanceScale: plutoCharonDistanceScale,
          lockMode: plutoCharonLockMode,
          planeTiltRad: Number((pluto as any).elements?.i ?? 0),
          phaseOffsetRad: 0,
          barycenterHelper
        };
        (pluto as any).binaryMeta = binaryMeta;
        (charon as any).binaryMeta = {
          ...binaryMeta,
          role: 'secondary' as const
        };
      }

      console.log(
        `[SceneSetup] Successfully loaded ${Object.keys(mergedData).length} planets ` +
        `(${Object.keys(data).length} from API) from ${url}`
      );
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
