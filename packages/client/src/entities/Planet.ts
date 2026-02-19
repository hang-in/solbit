import * as THREE from 'three';
import { PlanetElements, getOrbitPosition, EPOCH_MS } from '@solbit/shared';
import { scaleOrbitPositionLog } from './scale.js';
import { shrinkWorldUnits } from '../config/cinematic.js';
import { createPlanetMaterial as createGenericPlanetMaterial } from '../shaders/planets/createPlanetMaterial.js';
import { createEarthMaterial } from '../shaders/planets/earth.shader.js';
import { createMarsMaterial } from '../shaders/planets/mars.shader.js';
import { PlanetTrailController } from './planet/PlanetTrailController.js';
import { EarthLayers } from './planet/EarthLayers.js';
import { SaturnRings } from './planet/SaturnRings.js';
import {
  DEFAULT_PLANET_VISUAL_PRESET,
  PLANET_VISUAL_PRESETS
} from './planet/presets/index.js';

const TRAIL_LENGTH_BOOST_MULTIPLIER = 1;
const MIN_TRAIL_POINTS_HIGH_SPEED_SAFE = 256;
const MIN_TRAIL_DIRECTION_DISTANCE = 0.001;

export class Planet {
  root: any;
  private tiltPivot: any;
  private spinPivot: any;
  mesh: any;
  private material: any;
  private baseColorVec: any;
  elements: PlanetElements;
  sceneScale: number;
  name: string;
  radiusMeters: number;
  radius: number;
  private sizeMultiplier = 1;
  private sizeCompressionPower = 0.5;
  private logScaleFactor = 1;
  private lastSizeMultiplier = -1;
  private lastSizePower = -1;
  private orbitSpeedX = 1;
  private rotationMult = 1;
  private orbitEffMs: number | null = null;
  private orbitRefEpochMs: number | null = null;
  private orbitEffPrevMs: number | null = null;
  private orbitEffCurrMs: number | null = null;
  private lastOrbitDistanceMultiplier = 1;
  private trail = new PlanetTrailController();
  private orbitVisibilityBoost = 8;
  private trailCurvature = 0.45;
  private trailSunWeight = 0.1;
  private trailOrbitBoost = 1.6;
  private trailDamping = 1;
  private perspectiveContrast = 0.25;
  private baseColor = 0xffffff;
  private currentVisualScale = 1;
  private bloomIsolation = false;
  private static textureLoader: any = null;
  private static albedoCache = new Map<string, any>();
  private static linearCache = new Map<string, any>();
  private axisLine: any = null;
  private earthLayers: EarthLayers | null = null;
  private marsAtmosphere: EarthLayers | null = null;
  private extraAtmosphere: EarthLayers | null = null;
  private saturnRings: SaturnRings | null = null;
  private motionStreak: any = null;
  private motionStreakMat: any = null;
  private motionLastPos = new THREE.Vector3();
  private motionHasLastPos = false;
  private motionDirection = new THREE.Vector3(0, 0, -1);
  private lastTrailRaw: any = null;
  private lastTrailOut: any = null;
  private lastValidDirection: any = null;
  private landingDetailEnabled = false;
  private landingRotationScale = 1;
  private sceneDefocus = 0;
  private sphereSegments = 32;

  private getVisualPreset() {
    return (PLANET_VISUAL_PRESETS as Record<string, any>)[this.name] ?? DEFAULT_PLANET_VISUAL_PRESET;
  }

  constructor(name: string, elements: PlanetElements, radiusMeters: number, color: number, sceneScale = 1) {
    this.name = name;
    this.elements = elements;
    this.sceneScale = sceneScale;
    this.radiusMeters = radiusMeters;
    this.baseColor = color;
    this.baseColorVec = new THREE.Color(color);
    this.radius = Math.sqrt(radiusMeters) * 1;
    const geo = new THREE.SphereGeometry(this.radius, this.sphereSegments, this.sphereSegments);
    this.material = this.createPlanetMaterial(name, color);
    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.name = name;
    this.mesh.userData.planet = this;
    this.tiltPivot = new THREE.Object3D();
    this.spinPivot = new THREE.Object3D();
    this.tiltPivot.add(this.spinPivot);
    this.spinPivot.add(this.mesh);
    this.root = new THREE.Object3D();
    this.root.add(this.tiltPivot);
    this.applyAxialTilt();
    this.createAxisLine();
    const preset = this.getVisualPreset();
    if (this.name === 'Earth') {
      this.earthLayers = new EarthLayers(
        this.radius,
        (path: string) => this.getAlbedoTexture(path),
        {
          atmosphereColor: preset.atmosphere.color,
          enableClouds: false,
          baseAtmosphereStrength: preset.atmosphere.baseStrength,
        }
      );
      this.tiltPivot.add(this.earthLayers.root);
    }
    if (this.name === 'Mars') {
      this.marsAtmosphere = new EarthLayers(
        this.radius,
        (path: string) => this.getAlbedoTexture(path),
        {
          atmosphereColor: preset.atmosphere.color,
          enableClouds: false,
          baseAtmosphereStrength: preset.atmosphere.baseStrength,
        }
      );
      this.tiltPivot.add(this.marsAtmosphere.root);
    }
    if (this.name !== 'Earth' && this.name !== 'Mars' && preset.atmosphere.enabled) {
      this.extraAtmosphere = new EarthLayers(
        this.radius,
        (path: string) => this.getAlbedoTexture(path),
        {
          atmosphereColor: preset.atmosphere.color,
          enableClouds: false,
          baseAtmosphereStrength: preset.atmosphere.baseStrength,
        }
      );
      this.tiltPivot.add(this.extraAtmosphere.root);
    }
    if (this.name === 'Saturn') {
      this.saturnRings = new SaturnRings(this.radius);
      this.tiltPivot.add(this.saturnRings.root);
    }
  }

  private applyAxialTilt() {
    const localUp = new THREE.Vector3(0, 1, 0);
    const i = this.elements.i ?? 0;
    const w = this.elements.w ?? 0;
    const tiltRad = THREE.MathUtils.degToRad(this.elements.axialTilt ?? 0);

    // Orbit frame used by getOrbitPosition():
    // old frame Rx(i)*Rz(w)*orbital rotated by -90deg around X (Y-up world).
    // Build a per-planet spin axis by tilting the orbital normal toward periapsis direction.
    const orbitNormal = new THREE.Vector3(0, Math.cos(i), Math.sin(i)).normalize();
    const periDir = new THREE.Vector3(
      Math.cos(w),
      Math.sin(w) * Math.sin(i),
      -Math.sin(w) * Math.cos(i)
    ).normalize();

    const axisWorld = orbitNormal
      .clone()
      .multiplyScalar(Math.cos(tiltRad))
      .add(periDir.clone().multiplyScalar(Math.sin(tiltRad)));

    if (axisWorld.lengthSq() < 1e-12) {
      this.tiltPivot.quaternion.identity();
      return;
    }
    axisWorld.normalize();
    this.tiltPivot.quaternion.setFromUnitVectors(localUp, axisWorld);
  }

  private createAxisLine() {
    const positions = new Float32Array([
      0, 1.0, 0,   0, 1.225, 0,
      0, -1.0, 0,  0, -1.225, 0
    ]);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.LineBasicMaterial({
      color: 0x8fd6ff,
      transparent: true,
      opacity: 0.92,
      depthTest: true
    });
    const line = new THREE.LineSegments(geo, mat);
    line.renderOrder = 7;
    line.visible = false;
    this.axisLine = line;
    this.tiltPivot.add(line);
    this.updateAxisLineScale();
  }

  private updateAxisLineScale() {
    if (!this.axisLine) return;
    const scale = Math.max(0.1, this.mesh?.scale?.x ?? 1);
    const axisScale = Math.max(1e-6, this.radius * scale);
    this.axisLine.scale.setScalar(axisScale);
  }

  private ensureMotionStreak() {
    if (this.motionStreak) return;
    const geo = new THREE.ConeGeometry(
      Math.max(0.02, this.radius * 0.22),
      Math.max(0.08, this.radius * 1.8),
      12
    );
    const mat = new THREE.MeshBasicMaterial({
      color: this.baseColorVec.clone().multiplyScalar(0.9),
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.visible = false;
    mesh.renderOrder = 6;
    mesh.frustumCulled = false;
    this.motionStreak = mesh;
    this.motionStreakMat = mat;
    this.root.add(mesh);
  }

  private rebuildMotionStreakGeometry() {
    if (!this.motionStreak) return;
    this.motionStreak.geometry?.dispose?.();
    this.motionStreak.geometry = new THREE.ConeGeometry(
      Math.max(0.02, this.radius * 0.22),
      Math.max(0.08, this.radius * 1.8),
      12
    );
  }

  private getAlbedoTexture(path: string) {
    const hit = Planet.albedoCache.get(path);
    if (hit) return hit;
    if (!Planet.textureLoader) Planet.textureLoader = new THREE.TextureLoader();
    const tex = Planet.textureLoader.load(path);
    if ((THREE as any).SRGBColorSpace) {
      (tex as any).colorSpace = (THREE as any).SRGBColorSpace;
    }
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    Planet.albedoCache.set(path, tex);
    return tex;
  }

  private getLinearTexture(path: string) {
    const hit = Planet.linearCache.get(path);
    if (hit) return hit;
    if (!Planet.textureLoader) Planet.textureLoader = new THREE.TextureLoader();
    const tex = Planet.textureLoader.load(path);
    if ((THREE as any).NoColorSpace) {
      (tex as any).colorSpace = (THREE as any).NoColorSpace;
    } else if ((THREE as any).LinearSRGBColorSpace) {
      (tex as any).colorSpace = (THREE as any).LinearSRGBColorSpace;
    }
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    Planet.linearCache.set(path, tex);
    return tex;
  }

  private createPlanetMaterial(name: string, color: number) {
    const sunDirection = new THREE.Vector3(0, 0, 1);
    const sunColor = new THREE.Color(0xffffff);
    const gasGiantBodies = new Set(['Jupiter', 'Saturn', 'Uranus', 'Neptune']);
    const satelliteBodies = new Set([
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
      'Charon'
    ]);
    const satelliteReliefByBody: Record<
      string,
      {
        heightStrength: number;
        detailStrength: number;
        detailFreq: number;
        triDetailStrength: number;
        triDetailFreq: number;
        grazingStrength: number;
        grazingPower: number;
      }
    > = {
      Phobos: {
        heightStrength: 1.58,
        detailStrength: 1.36,
        detailFreq: 11.8,
        triDetailStrength: 0.7,
        triDetailFreq: 1.84,
        grazingStrength: 0.058,
        grazingPower: 2.62
      },
      Deimos: {
        heightStrength: 1.18,
        detailStrength: 1.04,
        detailFreq: 10.4,
        triDetailStrength: 0.48,
        triDetailFreq: 1.64,
        grazingStrength: 0.04,
        grazingPower: 2.4
      },
      Io: {
        heightStrength: 0.96,
        detailStrength: 0.82,
        detailFreq: 9.2,
        triDetailStrength: 0.32,
        triDetailFreq: 1.45,
        grazingStrength: 0.028,
        grazingPower: 2.15
      },
      Europa: {
        heightStrength: 0.36,
        detailStrength: 0.3,
        detailFreq: 6.2,
        triDetailStrength: 0.1,
        triDetailFreq: 1.05,
        grazingStrength: 0.01,
        grazingPower: 1.78
      },
      Ganymede: {
        heightStrength: 1.06,
        detailStrength: 0.9,
        detailFreq: 9.8,
        triDetailStrength: 0.38,
        triDetailFreq: 1.5,
        grazingStrength: 0.032,
        grazingPower: 2.2
      },
      Callisto: {
        heightStrength: 1.52,
        detailStrength: 1.34,
        detailFreq: 11.4,
        triDetailStrength: 0.69,
        triDetailFreq: 1.82,
        grazingStrength: 0.056,
        grazingPower: 2.58
      },
      Charon: {
        heightStrength: 1.14,
        detailStrength: 1.0,
        detailFreq: 10.2,
        triDetailStrength: 0.44,
        triDetailFreq: 1.58,
        grazingStrength: 0.038,
        grazingPower: 2.35
      }
    };
    const albedoPathByPlanet: Record<string, string> = {
      Moon: '/textures/planets/moon/albedo.jpg',
      Phobos: '/textures/planets/phobos/albedo.jpg',
      Deimos: '/textures/planets/deimos/albedo.jpg',
      Io: '/textures/planets/io/albedo.jpg',
      Europa: '/textures/planets/europa/albedo.jpg',
      Ganymede: '/textures/planets/ganymede/albedo.jpg',
      Callisto: '/textures/planets/callisto/albedo.jpg',
      Mimas: '/textures/planets/mimas/albedo.jpg',
      Enceladus: '/textures/planets/enceladus/albedo.jpg',
      Tethys: '/textures/planets/tethys/albedo.jpg',
      Dione: '/textures/planets/dione/albedo.jpg',
      Rhea: '/textures/planets/rhea/albedo.jpg',
      Titan: '/textures/planets/titan/albedo.jpg',
      Hyperion: '/textures/planets/callisto/albedo.jpg',
      Iapetus: '/textures/planets/iapetus/albedo.jpg',
      Phoebe: '/textures/planets/deimos/albedo.jpg',
      Charon: '/textures/planets/charon/albedo.jpg',
      Pluto: '/textures/planets/pluto/albedo.jpg',
      Mercury: '/textures/planets/mercury/albedo.jpg',
      Venus: '/textures/planets/venus/albedo.jpg',
      Earth: '/textures/planets/earth/albedo.jpg',
      Mars: '/textures/planets/mars/albedo.jpg',
      Jupiter: '/textures/planets/jupiter/albedo.jpg',
      Saturn: '/textures/planets/saturn/albedo.jpg',
      Uranus: '/textures/planets/uranus/albedo.jpg',
      Neptune: '/textures/planets/neptune/albedo.jpg'
    };
    const landingHighAlbedo = this.getVisualPreset().landingHighAlbedo;
    const albedoPath = (this.landingDetailEnabled ? landingHighAlbedo : undefined) ?? albedoPathByPlanet[name];
    const albedoMap = albedoPath ? this.getAlbedoTexture(albedoPath) : undefined;
    const reliefByBody = gasGiantBodies.has(name)
      ? {
          heightStrength: 0.18,
          detailStrength: 0.16,
          detailFreq: 6.4,
          triDetailStrength: 0.05,
          triDetailFreq: 1.0,
          grazingStrength: 0.01,
          grazingPower: 1.7
        }
      : satelliteBodies.has(name)
        ? satelliteReliefByBody[name] ?? {
            heightStrength: 1.15,
            detailStrength: 1.02,
            detailFreq: 10.6,
            triDetailStrength: 0.44,
            triDetailFreq: 1.55,
            grazingStrength: 0.04,
            grazingPower: 2.35
          }
        : {
            heightStrength: 0.72,
            detailStrength: 0.62,
            detailFreq: 8.6,
            triDetailStrength: 0.22,
            triDetailFreq: 1.3,
            grazingStrength: 0.02,
            grazingPower: 2.0
          };
    if (name === 'Moon') {
      const moonMorphologyMap = this.getLinearTexture(
        '/textures/nasa/raw/usgs_landing/selected/moon_lro_lroc_wac_global_morphology_mosaic_100m__moon_lro_lroc-wac_mosaic_global_1024.jpg',
      );
      return createGenericPlanetMaterial({
        albedoMap,
        heightMap: moonMorphologyMap,
        heightStrength: 1.42,
        sunDirection,
        sunColor,
        roughness: 1.0,
        metalness: 0.0,
        albedoTint: 0xffffff,
        detailStrength: 1.2,
        detailFreq: 10.5,
        triDetailStrength: 0.56,
        triDetailFreq: 1.55,
        grazingStrength: 0.04,
        grazingPower: 2.4
      });
    }
    if (name === 'Earth') {
      const nightMap = this.getAlbedoTexture('/textures/nasa/processed/earth_black_marble_2016_4k.jpg');
      const normalMap = this.getLinearTexture('/textures/planets/earth/normal_2k.jpg');
      const roughnessMap = this.getLinearTexture('/textures/planets/earth/roughness_2k.jpg');
      const specularMap = this.getLinearTexture('/textures/planets/earth/specular_2k.jpg');
      const bathymetryMap = this.getLinearTexture('/textures/planets/earth/bathymetry_2002.png');
      return createEarthMaterial({
        albedoMap,
        nightMap,
        normalMap,
        roughnessMap,
        specularMap,
        bathymetryMap,
        sunDirection,
        sunColor,
        roughness: 0.92,
        metalness: 0.0,
        albedoTint: 0xffffff
      });
    }
    if (name === 'Mars') {
      return createMarsMaterial({
        albedoMap,
        heightMap: albedoMap,
        heightStrength: 0.92,
        sunDirection,
        sunColor,
        roughness: 0.96,
        metalness: 0.0,
        albedoTint: 0xffffff,
        detailStrength: 0.8,
        detailFreq: 9.8,
        triDetailStrength: 0.3,
        triDetailFreq: 1.4,
        grazingStrength: 0.03,
        grazingPower: 2.2
      });
    }
    return createGenericPlanetMaterial({
      albedoMap,
      heightMap: albedoMap,
      heightStrength: reliefByBody.heightStrength,
      sunDirection,
      sunColor,
      roughness: 1.0,
      metalness: 0.0,
      albedoTint: albedoMap ? 0xffffff : color,
      detailStrength: reliefByBody.detailStrength,
      detailFreq: reliefByBody.detailFreq,
      triDetailStrength: reliefByBody.triDetailStrength,
      triDetailFreq: reliefByBody.triDetailFreq,
      grazingStrength: reliefByBody.grazingStrength,
      grazingPower: reliefByBody.grazingPower
    });
  }

  setSunWorldPosition(sunWorldPos: any) {
    const userData = (this.material as any)?.userData;
    userData?.setSunWorldPos?.(sunWorldPos);
    userData?.setDebugNdotl?.(Boolean((globalThis as any).__DEBUG_PLANET_NDOTL__));
    this.earthLayers?.setSunWorldPosition(sunWorldPos);
    this.marsAtmosphere?.setSunWorldPosition(sunWorldPos);
    this.extraAtmosphere?.setSunWorldPosition(sunWorldPos);
    this.saturnRings?.setSunWorldPosition(sunWorldPos);
  }

  setShadowAttenuation(atten: number) {
    const userData = (this.material as any)?.userData;
    userData?.setShadowAttenuation?.(atten);
  }

  setCameraWorldPosition(cameraWorldPos: any) {
    const userData = (this.material as any)?.userData;
    userData?.setCameraWorldPos?.(cameraWorldPos);
    this.earthLayers?.setCameraWorldPosition(cameraWorldPos);
    this.marsAtmosphere?.setCameraWorldPosition(cameraWorldPos);
    this.extraAtmosphere?.setCameraWorldPosition(cameraWorldPos);
    this.saturnRings?.setCameraWorldPosition(cameraWorldPos);
  }

  setEarthShaderParams(patch: {
    oceanBoost?: number;
    oceanTint?: any;
    oceanDeep?: any;
    bumpStrength?: number;
    bumpFreq?: number;
    debugBump?: boolean;
    cloudOpacity?: number;
    cloudCoverage?: number;
    cloudSoftness?: number;
    cloudScale?: number;
    atmosphereStrength?: number;
  }) {
    if (this.name !== 'Earth') return;
    const userData = (this.material as any)?.userData;
    if (patch.oceanBoost !== undefined) {
      userData?.setOceanBoost?.(patch.oceanBoost);
    }
    if (patch.oceanTint !== undefined) {
      userData?.setOceanTint?.(patch.oceanTint);
    }
    if (patch.oceanDeep !== undefined) {
      userData?.setOceanDeep?.(patch.oceanDeep);
    }
    if (patch.bumpStrength !== undefined) {
      userData?.setBumpStrength?.(patch.bumpStrength);
    }
    if (patch.bumpFreq !== undefined) {
      userData?.setBumpFreq?.(patch.bumpFreq);
    }
    if (patch.debugBump !== undefined) {
      userData?.setDebugBump?.(patch.debugBump);
    }
    this.earthLayers?.setCloudParams({
      opacity: patch.cloudOpacity,
      coverage: patch.cloudCoverage,
      softness: patch.cloudSoftness,
      scale: patch.cloudScale
    });
    if (patch.atmosphereStrength !== undefined) {
      this.earthLayers?.setAtmosphereStrength(patch.atmosphereStrength);
    }
  }

  setTidalLockTarget(targetWorldPos: any) {
    if (!targetWorldPos || !this.root || !this.tiltPivot || !this.spinPivot) return;
    const dirWorld = targetWorldPos.clone().sub(this.root.position);
    if (dirWorld.lengthSq() < 1e-12) return;
    const tiltWorldQ = new THREE.Quaternion();
    this.tiltPivot.getWorldQuaternion(tiltWorldQ);
    const dirTiltLocal = dirWorld.clone().applyQuaternion(tiltWorldQ.clone().invert()).normalize();
    // +Z forward convention for sphere UV; if opposite-facing texture is preferred add +Math.PI.
    const yaw = Math.atan2(dirTiltLocal.x, dirTiltLocal.z);
    this.spinPivot.rotation.y = yaw;
  }

  private ensureRadius() {
    const targetRadius = shrinkWorldUnits(Math.pow(this.radiusMeters, this.sizeCompressionPower) * this.sizeMultiplier);
    if (
      this.lastSizeMultiplier !== this.sizeMultiplier ||
      this.lastSizePower !== this.sizeCompressionPower ||
      Math.abs(targetRadius - this.radius) > 1e-9
    ) {
      this.radius = targetRadius;
      this.mesh.geometry.dispose();
      this.mesh.geometry = new THREE.SphereGeometry(
        this.radius,
        this.sphereSegments,
        this.sphereSegments,
      );
      this.earthLayers?.updateRadius(this.radius);
      this.marsAtmosphere?.updateRadius(this.radius);
      this.extraAtmosphere?.updateRadius(this.radius);
      this.saturnRings?.updateRadius(this.radius);
      this.rebuildMotionStreakGeometry();
      this.updateAxisLineScale();
      this.lastSizeMultiplier = this.sizeMultiplier;
      this.lastSizePower = this.sizeCompressionPower;
    }
  }

  setLandingSurfaceDetail(enabled: boolean) {
    const preset = this.getVisualPreset();
    const wantsHigh = Boolean(enabled) && Boolean(preset.landingHighAlbedo);
    if (this.landingDetailEnabled === wantsHigh) return;
    this.landingDetailEnabled = wantsHigh;
    this.sphereSegments = wantsHigh ? 128 : 32;

    this.mesh.geometry.dispose();
    this.mesh.geometry = new THREE.SphereGeometry(
      this.radius,
      this.sphereSegments,
      this.sphereSegments,
    );
    this.earthLayers?.updateRadius(this.radius);
    this.marsAtmosphere?.updateRadius(this.radius);
    this.extraAtmosphere?.updateRadius(this.radius);
    this.saturnRings?.updateRadius(this.radius);
    this.rebuildMotionStreakGeometry();

    const nextMaterial = this.createPlanetMaterial(this.name, this.baseColor);
    const prevMaterial = this.material;
    this.material = nextMaterial;
    this.mesh.material = nextMaterial;
    this.applySceneDefocusToMaterial();
    prevMaterial?.dispose?.();
    this.earthLayers?.setLandingDetail(wantsHigh);
    this.earthLayers?.setLandingAtmosphereDetail(
      wantsHigh
        ? preset.atmosphere.landing
        : preset.atmosphere.space,
    );
    this.marsAtmosphere?.setLandingDetail(wantsHigh);
    this.marsAtmosphere?.setLandingAtmosphereDetail(
      wantsHigh
        ? preset.atmosphere.landing
        : preset.atmosphere.space,
    );
    this.extraAtmosphere?.setLandingDetail(wantsHigh);
    this.extraAtmosphere?.setLandingAtmosphereDetail(
      wantsHigh
        ? preset.atmosphere.landing
        : preset.atmosphere.space,
    );
    this.setLandingShaderDetail(wantsHigh);
  }

  setLandingRotationScale(scale: number) {
    this.landingRotationScale = THREE.MathUtils.clamp(scale, 0, 1);
  }

  private applySceneDefocusToMaterial() {
    const mat: any = this.material as any;
    if (!mat) return;
    const k = THREE.MathUtils.clamp(this.sceneDefocus, 0, 1);
    mat.transparent = k > 1e-4;
    mat.opacity = THREE.MathUtils.lerp(1.0, 0.72, k);
    const userData = mat.userData;
    userData?.setBaseColorScale?.(THREE.MathUtils.lerp(1.0, 0.84, k));
  }

  setSceneDefocus(amount: number) {
    const next = THREE.MathUtils.clamp(amount, 0, 1);
    if (Math.abs(next - this.sceneDefocus) < 1e-4) return;
    this.sceneDefocus = next;
    this.applySceneDefocusToMaterial();
  }

  updateGalacticMotionStreak(opts: {
    enabled: boolean;
    worldPos: any;
    intensity?: number;
  }) {
    this.ensureMotionStreak();
    if (!this.motionStreak || !this.motionStreakMat) return;
    if (!opts.enabled || !opts.worldPos) {
      this.motionStreak.visible = false;
      this.motionStreakMat.opacity = 0;
      this.motionHasLastPos = false;
      return;
    }
    const pos = opts.worldPos.clone
      ? opts.worldPos.clone()
      : new THREE.Vector3(opts.worldPos.x, opts.worldPos.y, opts.worldPos.z);
    if (this.motionHasLastPos) {
      const delta = pos.clone().sub(this.motionLastPos);
      if (delta.lengthSq() > 1e-8) this.motionDirection.copy(delta.normalize());
    }
    this.motionLastPos.copy(pos);
    this.motionHasLastPos = true;

    const trailDirWorld = this.motionDirection.clone().multiplyScalar(-1);
    const rootWorldQ = new THREE.Quaternion();
    this.root.getWorldQuaternion(rootWorldQ);
    const trailDirLocal = trailDirWorld.applyQuaternion(rootWorldQ.invert()).normalize();

    this.motionStreak.visible = true;
    this.motionStreak.position.copy(
      trailDirLocal.clone().multiplyScalar(Math.max(0.03, this.radius * 0.9))
    );
    this.motionStreak.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), trailDirLocal);
    const s = THREE.MathUtils.clamp(opts.intensity ?? 0.1, 0, 1);
    const tailStretch = 0.9 + s * 0.9;
    this.motionStreak.scale.set(0.42, tailStretch, 0.42);
    this.motionStreakMat.opacity = 0.08 + s * 0.12;
  }

  setLandingShaderDetail(enabled: boolean) {
    const userData = (this.material as any)?.userData;
    const active = Boolean(enabled);
    const preset = active
      ? this.getVisualPreset().landingShader
      : DEFAULT_PLANET_VISUAL_PRESET.landingShader;
    if (!userData) return;
    userData?.setDetailStrength?.(preset.detailStrength);
    userData?.setDetailFreq?.(preset.detailFreq);
    userData?.setGrazingStrength?.(preset.grazingStrength);
    userData?.setGrazingPower?.(preset.grazingPower);
    userData?.setTriDetailStrength?.(preset.triDetailStrength);
    userData?.setTriDetailFreq?.(preset.triDetailFreq);
    if (this.name === 'Earth') {
      // Landing view is close to surface; keep city-light bloom subtle to avoid glowing ground.
      userData?.setNightLightIntensity?.(active ? 0.14 : 0.7);
    }
  }

  updateAtTime(
    epochMs: number,
    sunPos: any,
    opts?: {
      logScale?: number;
      sizeMult?: number;
      orbitSpeedX?: number;
      orbitProfileBoost?: number;
      orbitDistanceMultiplier?: number;
      rotationMult?: number;
      sizePower?: number;
      orbitVisibilityBoost?: number;
      trailCurvature?: number;
      trailSunWeight?: number;
      trailOrbitBoost?: number;
      trailDamping?: number;
      perspectiveContrast?: number;
      perspectiveBaseScale?: number;
      deferTrailUpdate?: boolean;
    }
  ) {
    if (opts) {
      if (opts.logScale !== undefined) this.logScaleFactor = opts.logScale;
      if (opts.sizeMult !== undefined) this.sizeMultiplier = opts.sizeMult;
      if (opts.sizePower !== undefined) this.sizeCompressionPower = THREE.MathUtils.clamp(opts.sizePower, 0.2, 0.75);
      if (opts.orbitSpeedX !== undefined) this.orbitSpeedX = opts.orbitSpeedX;
      if (opts.rotationMult !== undefined) this.rotationMult = opts.rotationMult;
      if (opts.orbitVisibilityBoost !== undefined) this.orbitVisibilityBoost = Math.max(0.1, opts.orbitVisibilityBoost);
      if (opts.trailCurvature !== undefined) this.trailCurvature = THREE.MathUtils.clamp(opts.trailCurvature, 0, 1);
      if (opts.trailSunWeight !== undefined) this.trailSunWeight = THREE.MathUtils.clamp(opts.trailSunWeight, 0, 1);
      if (opts.trailOrbitBoost !== undefined) this.trailOrbitBoost = Math.max(0.1, opts.trailOrbitBoost);
      if (opts.trailDamping !== undefined) this.trailDamping = THREE.MathUtils.clamp(opts.trailDamping, 0.2, 1);
      if (opts.perspectiveContrast !== undefined) this.perspectiveContrast = Math.max(0, opts.perspectiveContrast);
    }
    this.ensureRadius();
    const orbitProfileBoost = Math.max(0, opts?.orbitProfileBoost ?? 1);
    const orbitDistanceMultiplier = Math.max(0.1, opts?.orbitDistanceMultiplier ?? 1);
    this.lastOrbitDistanceMultiplier = orbitDistanceMultiplier;
    const orbitMult = this.orbitSpeedX * this.orbitVisibilityBoost * orbitProfileBoost;
    let prevEffMsSnapshot = this.orbitEffMs;
    if (this.orbitEffMs === null || this.orbitRefEpochMs === null) {
      // Initialize from absolute phase once, then integrate continuously to avoid jumps on speed changes.
      this.orbitRefEpochMs = epochMs;
      this.orbitEffMs = EPOCH_MS + (epochMs - EPOCH_MS) * orbitMult;
      prevEffMsSnapshot = this.orbitEffMs;
    } else {
      const dtEpochMs = Math.max(0, epochMs - this.orbitRefEpochMs);
      this.orbitEffMs += dtEpochMs * orbitMult;
      this.orbitRefEpochMs = epochMs;
    }
    const effMs = this.orbitEffMs;
    this.orbitEffPrevMs = prevEffMsSnapshot ?? effMs;
    this.orbitEffCurrMs = effMs;
    const p = getOrbitPosition(this.elements, effMs);
    const scaledPos = scaleOrbitPositionLog(p, this.logScaleFactor);
    const scaled = new THREE.Vector3(scaledPos.x, scaledPos.y, scaledPos.z).multiplyScalar(orbitDistanceMultiplier);
    this.root.position.copy(sunPos).add(scaled);
    this.applyPerspectiveContrast(
      opts?.perspectiveBaseScale,
      opts?.perspectiveContrast
    );

    const periodH = Math.abs(this.elements.rotationPeriod ?? 0);
    if (periodH > 0) {
      const signedAngle =
        (epochMs * 2 * Math.PI) /
        (periodH * 3600 * 1000) *
        this.rotationMult *
        this.landingRotationScale *
        Math.sign(this.elements.rotationPeriod ?? 1);
      const twoPi = Math.PI * 2;
      const wrappedAngle = ((signedAngle % twoPi) + twoPi) % twoPi;
      this.spinPivot.rotation.y = wrappedAngle;
      this.earthLayers?.updateSpin(wrappedAngle);
    }
    this.saturnRings?.setTime(epochMs * 0.001);
    if (!opts?.deferTrailUpdate && this.trail.isEnabled) {
      const trailPoint = this.root.position.clone();
      this.pushTrailPoint(trailPoint, sunPos, orbitProfileBoost);
    }
  }

  setSceneScale(scale: number) {
    this.sceneScale = scale;
    // sceneScale는 현재 비선형 거리/크기엔 직접 사용하지 않지만, 향후 드리프트/보조 스케일에 활용 가능
  }
  setRadiusMeters(radiusMeters: number) {
    this.radiusMeters = Math.max(1, radiusMeters);
    this.ensureRadius();
  }

  setCinematicParams(logScale: number, sizeMult: number, orbitSpeedX: number, rotationMult: number, sizePower = 0.5) {
    this.logScaleFactor = logScale;
    this.sizeMultiplier = sizeMult;
    this.orbitSpeedX = orbitSpeedX;
    this.rotationMult = rotationMult;
    this.sizeCompressionPower = THREE.MathUtils.clamp(sizePower, 0.2, 0.75);
    this.ensureRadius();
  }
  setBloomIsolation(enabled: boolean) {
    this.bloomIsolation = Boolean(enabled);
  }

  getRenderRadius() { return this.radius; }

  enableTrail(scene: any, maxPoints = 256, color?: number, opacity = 0.6) {
    const boostedMax = Math.max(
      MIN_TRAIL_POINTS_HIGH_SPEED_SAFE,
      Math.floor(maxPoints * TRAIL_LENGTH_BOOST_MULTIPLIER),
    );
    this.trail.enable(scene, boostedMax, color ?? this.baseColor, opacity);
  }

  disableTrail(scene: any) {
    this.trail.disable(scene);
  }

  setTrailLength(scene: any, maxPoints: number) {
    const boostedMax = Math.max(
      MIN_TRAIL_POINTS_HIGH_SPEED_SAFE,
      Math.floor(maxPoints * TRAIL_LENGTH_BOOST_MULTIPLIER),
    );
    this.trail.setLength(scene, boostedMax);
  }
  resetTrail() {
    this.trail.reset();
    this.lastTrailRaw = null;
    this.lastTrailOut = null;
    this.lastValidDirection = null;
  }
  setAxisGuideVisible(visible: boolean) {
    if (!this.axisLine) return;
    this.axisLine.visible = Boolean(visible);
  }
  getAxisTopWorldPoint(offsetScale = 1.35) {
    const worldQ = new THREE.Quaternion();
    this.tiltPivot.getWorldQuaternion(worldQ);
    const axisDir = new THREE.Vector3(0, 1, 0).applyQuaternion(worldQ).normalize();
    const center = this.root.getWorldPosition(new THREE.Vector3());
    const scale = Math.max(0.1, this.mesh?.scale?.x ?? 1);
    const dist = Math.max(1e-6, this.radius * scale * offsetScale);
    return center.add(axisDir.multiplyScalar(dist));
  }
  getAxisWorldDirection() {
    const worldQ = new THREE.Quaternion();
    this.tiltPivot.getWorldQuaternion(worldQ);
    return new THREE.Vector3(0, 1, 0).applyQuaternion(worldQ).normalize();
  }
  alignAxisGuideToScreenVertical(camera: any) {
    if (!this.axisLine || !camera || !this.tiltPivot) return;
    const cameraUpWorld = new THREE.Vector3(0, 1, 0)
      .applyQuaternion(camera.quaternion)
      .normalize();
    const tiltWorldQ = new THREE.Quaternion();
    this.tiltPivot.getWorldQuaternion(tiltWorldQ);
    const localDir = cameraUpWorld.applyQuaternion(tiltWorldQ.clone().invert()).normalize();
    if (localDir.lengthSq() < 1e-12) return;
    this.axisLine.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), localDir);
  }
  setTrailRenderOffset(offset: any) {
    this.trail.setRenderOffset(offset);
  }
  addIntermediateTrailPoints(params: {
    sunPoint: any;
    orbitSpeedBoost: number;
    segments: number;
    maxSubSteps?: number;
  }) {
    if (!this.trail.isEnabled) return;
    const maxSubSteps = Math.max(1, Math.floor(params.maxSubSteps ?? 10));
    const segments = THREE.MathUtils.clamp(Math.floor(params.segments), 1, maxSubSteps);
    if (segments <= 1) return;
    const effStart = this.orbitEffPrevMs ?? this.orbitEffCurrMs;
    const effEnd = this.orbitEffCurrMs;
    if (effStart === null || effEnd === null) return;
    for (let i = 1; i < segments; i += 1) {
      const t = i / segments;
      const eff = THREE.MathUtils.lerp(effStart, effEnd, t);
      const p = getOrbitPosition(this.elements, eff);
      const scaledPos = scaleOrbitPositionLog(p, this.logScaleFactor);
      const local = new THREE.Vector3(scaledPos.x, scaledPos.y, scaledPos.z)
        .multiplyScalar(this.lastOrbitDistanceMultiplier);
      const world = params.sunPoint.clone().add(local);
      this.pushTrailPoint(world, params.sunPoint, params.orbitSpeedBoost, true);
    }
  }

  addIntermediateTrailPointsFromRenderedPath(params: {
    prevRaw: any;
    currentRaw: any;
    sunPoint: any;
    orbitSpeedBoost: number;
    segments: number;
    maxSubSteps?: number;
  }) {
    if (!this.trail.isEnabled) return;
    const maxSubSteps = Math.max(1, Math.floor(params.maxSubSteps ?? 10));
    const segments = THREE.MathUtils.clamp(Math.floor(params.segments), 1, maxSubSteps);
    if (segments <= 1) return;
    const prevLocal = params.prevRaw.clone().sub(params.sunPoint);
    const currLocal = params.currentRaw.clone().sub(params.sunPoint);
    const prevLen = prevLocal.length();
    const currLen = currLocal.length();
    const prevDir = prevLen > 1e-8 ? prevLocal.clone().multiplyScalar(1 / prevLen) : null;
    const currDir = currLen > 1e-8 ? currLocal.clone().multiplyScalar(1 / currLen) : null;
    let axis = new THREE.Vector3();
    let angle = 0;
    if (prevDir && currDir) {
      axis = new THREE.Vector3().crossVectors(prevDir, currDir);
      const axisLen = axis.length();
      if (axisLen > 1e-8) {
        axis.multiplyScalar(1 / axisLen);
        angle = prevDir.angleTo(currDir);
      } else {
        angle = 0;
      }
    }
    for (let i = 1; i < segments; i += 1) {
      const t = i / segments;
      const r = THREE.MathUtils.lerp(prevLen, currLen, t);
      let dir: any = null;
      if (prevDir && currDir) {
        if (angle > 1e-6 && axis.lengthSq() > 1e-10) {
          dir = prevDir.clone().applyAxisAngle(axis, angle * t);
        } else {
          dir = prevDir.clone().lerp(currDir, t).normalize();
        }
      }
      const world = dir
        ? params.sunPoint.clone().add(dir.multiplyScalar(r))
        : params.prevRaw.clone().lerp(params.currentRaw, t);
      this.pushTrailPoint(world, params.sunPoint, params.orbitSpeedBoost, true);
    }
  }

  pushTrailPoint(
    point?: any,
    sunPoint?: any,
    orbitSpeedBoost = 1,
    isImmediate = false,
  ) {
    if (!this.trail.isEnabled) return;
    const raw = (point ?? this.root.position).clone();
    if (!this.lastTrailRaw || !this.lastTrailOut) {
      this.lastTrailRaw = raw.clone();
      this.lastTrailOut = raw.clone();
      this.lastValidDirection = null;
      this.trail.update(raw);
      return;
    }

    const seg = raw.clone().sub(this.lastTrailRaw);
    const segLen = Math.max(1e-6, seg.length());
    let tangent: any = null;
    if (segLen >= MIN_TRAIL_DIRECTION_DISTANCE) {
      tangent = seg.clone().multiplyScalar(1 / segLen);
      this.lastValidDirection = tangent.clone();
    } else if (this.lastValidDirection && this.lastValidDirection.lengthSq?.() > 1e-10) {
      tangent = this.lastValidDirection.clone().normalize();
    } else {
      tangent = seg.clone().normalize();
    }
    const sunVec = sunPoint
      ? sunPoint.clone().sub(raw)
      : new THREE.Vector3(0, 0, 0);
    const lateral = sunVec.sub(tangent.clone().multiplyScalar(sunVec.dot(tangent)));
    const lateralLen = lateral.length();
    const lateralDir = lateralLen > 1e-6
      ? lateral.multiplyScalar(1 / lateralLen)
      : new THREE.Vector3(0, 1, 0);

    const curvature = THREE.MathUtils.clamp(this.trailCurvature, 0, 1);
    const sunW = THREE.MathUtils.clamp(this.trailSunWeight, 0, 1);
    const orbitB = Math.max(0.1, this.trailOrbitBoost);
    const bendModeScale = isImmediate ? 0.22 : 1.0;
    const bendAmp =
      segLen *
      curvature *
      (0.15 + sunW * 1.8) *
      (0.25 + orbitB * 0.6) *
      this.trailDamping *
      bendModeScale;
    // At high speed presets, inner planets can over-bend. Cap bend by current orbit radius.
    const orbitRadius =
      sunPoint && raw
        ? Math.max(1e-6, raw.distanceTo(sunPoint))
        : Math.max(1e-6, raw.length());
    const orbitScaledCap = orbitRadius * 0.025;
    const bend = lateralDir.multiplyScalar(
      Math.min(bendAmp, segLen * 1.5, orbitScaledCap)
    );
    const target = isImmediate ? raw.clone() : raw.clone().add(bend);

    const baseSmoothing = THREE.MathUtils.clamp(0.20 + curvature * 0.34, 0.14, 0.62);
    const speedResponsive = orbitSpeedBoost > 2
      ? THREE.MathUtils.clamp(1 - (orbitSpeedBoost - 2) * 0.1, 0.65, 1)
      : 1;
    const smoothing = THREE.MathUtils.clamp(baseSmoothing * speedResponsive, 0.1, 0.62);
    const prevOut = this.lastTrailOut.clone();
    const immediateMode = isImmediate;
    const out = immediateMode
      ? target.clone()
      : prevOut.clone().lerp(target, smoothing);
    if (immediateMode) {
      this.trail.update(out);
      this.lastTrailRaw.copy(raw);
      this.lastTrailOut.copy(out);
      return;
    }
    // Frame drops can create very large segment jumps in high-speed presets.
    // Split a long segment into a few sub-steps so trails remain visually stable.
    const maxSegLen = Math.max(1e-6, orbitRadius * 0.01);
    const subSteps = THREE.MathUtils.clamp(Math.ceil(segLen / maxSegLen), 1, 12);
    if (subSteps <= 1) {
      this.trail.update(out);
    } else {
      // Curve-preserving interpolation: blend along a quadratic arc toward curvature target,
      // so high time-compression speeds do not collapse trails into straight segments.
      for (let i = 1; i <= subSteps; i++) {
        const t = i / subSteps;
        const linear = prevOut.clone().lerp(out, t);
        const curved = prevOut.clone().lerp(target, t);
        const arcMix = t * (1 - t) * 4; // peak curvature at mid-segment
        this.trail.update(linear.lerp(curved, arcMix * 0.6));
      }
    }
    this.lastTrailRaw.copy(raw);
    this.lastTrailOut.copy(out);
  }

  private applyPerspectiveContrast(
    perspectiveBaseScale = 1,
    perspectiveContrast = this.perspectiveContrast
  ) {
    const targetScale = Math.pow(
      Math.max(perspectiveBaseScale, 1e-6),
      Math.max(0.1, perspectiveContrast)
    );
    this.currentVisualScale = targetScale;
    this.mesh.scale.setScalar(THREE.MathUtils.clamp(this.currentVisualScale, 0.55, 2500));
    this.earthLayers?.updateVisualScale(this.mesh.scale.x);
    this.marsAtmosphere?.updateVisualScale(this.mesh.scale.x);
    this.extraAtmosphere?.updateVisualScale(this.mesh.scale.x);
    this.saturnRings?.updateVisualScale(this.mesh.scale.x);
    this.updateAxisLineScale();
    if (this.material) {
      // "sun only bloom" mode: keep planets visible but below bloom threshold.
      const hasAlbedoTexture = (
        this.name === 'Moon' ||
        this.name === 'Phobos' ||
        this.name === 'Deimos' ||
        this.name === 'Io' ||
        this.name === 'Europa' ||
        this.name === 'Ganymede' ||
        this.name === 'Callisto' ||
        this.name === 'Mimas' ||
        this.name === 'Enceladus' ||
        this.name === 'Tethys' ||
        this.name === 'Dione' ||
        this.name === 'Rhea' ||
        this.name === 'Titan' ||
        this.name === 'Hyperion' ||
        this.name === 'Iapetus' ||
        this.name === 'Phoebe' ||
        this.name === 'Charon' ||
        this.name === 'Pluto' ||
        this.name === 'Mercury' ||
        this.name === 'Venus' ||
        this.name === 'Earth' ||
        this.name === 'Mars' ||
        this.name === 'Jupiter' ||
        this.name === 'Saturn' ||
        this.name === 'Uranus' ||
        this.name === 'Neptune'
      );
      const baseColorScale = this.bloomIsolation
        ? (this.name === 'Saturn' ? 0.32 : (hasAlbedoTexture ? 0.72 : 0.42))
        : (hasAlbedoTexture ? 1.1 : 0.95);
      const userData = (this.material as any).userData;
      if (userData?.setBaseColorScale) {
        userData.setBaseColorScale(baseColorScale);
      } else if ((this.material as any).color) {
        (this.material as any).color.copy(this.baseColorVec).multiplyScalar(baseColorScale);
      }
    }
  }
}
