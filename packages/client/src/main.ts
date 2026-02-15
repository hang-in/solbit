import { Engine } from './core/Engine.js';
import { Sun } from './entities/Sun.js';
import { SolarSync } from './hooks/useSolarSync.js';
import { Pane } from 'tweakpane';
import { Planet } from './entities/Planet.js';
import * as THREE from 'three';
import { AU, ORBITAL_DATA } from '@solbit/shared';
import {
  CINEMATIC_DEFAULTS,
  formatScaleInfo,
  galacticRadiusScaleToRadius,
  galacticSpeedScaleToBoost,
  shrinkWorldUnits,
  worldScaleToUnitsPerMeter
} from './config/cinematic.js';
import { scaleOrbitRadiusPower } from './entities/scale.js';

const app = document.getElementById('app')!;
const engine = await Engine.get(app);
engine.setSceneScale(worldScaleToUnitsPerMeter(CINEMATIC_DEFAULTS.worldScale));
engine.setTimeScale(CINEMATIC_DEFAULTS.timeScale);
const camera: any = engine.getCamera();
camera.near = 0.1;
camera.far = 200000;
camera.updateProjectionMatrix();
const sun = new Sun(worldScaleToUnitsPerMeter(CINEMATIC_DEFAULTS.worldScale));
sun.setGalacticParams({
  enabled: CINEMATIC_DEFAULTS.galacticEnabled,
  speedBoost: galacticSpeedScaleToBoost(CINEMATIC_DEFAULTS.galacticSpeedScale),
  radiusScale: galacticRadiusScaleToRadius(CINEMATIC_DEFAULTS.galacticRadiusScale),
  tiltDeg: CINEMATIC_DEFAULTS.galacticTiltDeg
});
engine.add(sun.mesh);
engine.focusOnSphereAnimated(sun.mesh.position, sun.getRenderRadius(), 0.62, 800);

let syncedTime = Date.now();
let fps = 0, acc = 0, frames = 0, last = performance.now();
const pane = new Pane({ title: 'solbit' });
const monitor = (pane as any).addFolder({ title: 'monitor', expanded: false }) as any;
const state = {
  syncedTime,
  syncedTimeStr: '',
  latencyMs: 0,
  fps: 0,
  loaded: 0,
  focus: '' as any,
  sceneScale: worldScaleToUnitsPerMeter(CINEMATIC_DEFAULTS.worldScale),
  timeScaleX: engine.getTimeScale(),
  timeScaleUI: CINEMATIC_DEFAULTS.timeScale,
  sceneScaleInfo: formatScaleInfo(worldScaleToUnitsPerMeter(CINEMATIC_DEFAULTS.worldScale))
};
monitor.addBinding(state, 'fps', { readonly: true });
monitor.addBinding(state, 'syncedTimeStr', { readonly: true, label: 'synced time (UTC)' });
monitor.addBinding(state, 'latencyMs', { readonly: true });
monitor.addBinding(state, 'loaded', { readonly: true });
monitor.addBinding(state, 'timeScaleUI', { readonly: true, label: 'time scale' });
const motionFolder = (pane as any).addFolder({ title: 'Camera/Scale', expanded: false }) as any;
const cineFolder = (pane as any).addFolder({ title: 'Cinematic Scales', expanded: false }) as any;
const timeFolder = (pane as any).addFolder({ title: 'Time Control', expanded: false }) as any;
const galacticFolder = (pane as any).addFolder({ title: 'Galactic Motion', expanded: false }) as any;
const sunParams = {
  noiseScale: 0.2,
  noiseSpeed: 0.2,
  intensity: 0.9,
  pulseSpeed: 1.5,
  warpStrength: 0.05,
  coronaScale: 1.03,
  coronaIntensity: 1.0,
  coronaOpacity: 0.9,
  coronaFresnelPower: 2.6,
  coronaStreakDensity: 1.0,
  coronaStreakStrength: 1.0,
  coronaSpeed: 1.0,
  rimPower: 2.4,
  rimIntensity: 1.0,
  coronaWarpStrength: 0.08,
  coronaNoiseScale1: 1.0,
  coronaNoiseScale2: 2.1,
  displaceAmp: 0.002,
  displaceScale: 2.4,
  displaceSpeed: 0.7,
  debugMode: 0
};
const motionParams = {
  timeScale: CINEMATIC_DEFAULTS.timeScale,
  worldScale: CINEMATIC_DEFAULTS.worldScale
};
const cineParams = {
  distanceScaleFactor: CINEMATIC_DEFAULTS.distanceScaleFactor,
  baseSizeMultiplier: CINEMATIC_DEFAULTS.baseSizeMultiplier,
  sizeCompressionPower: CINEMATIC_DEFAULTS.sizeCompressionPower,
  sunSizeScale: CINEMATIC_DEFAULTS.sunSizeScale,
  trail: CINEMATIC_DEFAULTS.trail,
  trailLength: CINEMATIC_DEFAULTS.trailLength
};
const timeParams = {
  orbitSpeedBoost: CINEMATIC_DEFAULTS.orbitSpeedBoost,
  rotationSpeedBoost: CINEMATIC_DEFAULTS.rotationSpeedBoost,
  orbitVisibilityBoost: 8
};
const galacticParams = {
  enabled: Boolean(CINEMATIC_DEFAULTS.galacticEnabled),
  speedScale: CINEMATIC_DEFAULTS.galacticSpeedScale,
  radiusScale: CINEMATIC_DEFAULTS.galacticRadiusScale,
  tiltDeg: CINEMATIC_DEFAULTS.galacticTiltDeg
};
const trailParams = {
  trailCurvature: 0.45,
  trailSunWeight: CINEMATIC_DEFAULTS.trailSunWeight,
  trailOrbitBoost: CINEMATIC_DEFAULTS.trailOrbitBoost,
  perspectiveContrast: CINEMATIC_DEFAULTS.perspectiveContrast,
  perspectiveBaseScale: CINEMATIC_DEFAULTS.perspectiveBaseScale
};
const bloomParams = {
  enabled: true,
  selectiveSunBloom: true,
  threshold: 0.4,
  strength: 1.8,
  radius: 0.25,
  selectiveSunThreshold: 0.5
};
const SUN_SHADER_STORAGE_KEY = 'solbit.sun-shader.v1';
function loadSunShaderSettings() {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(SUN_SHADER_STORAGE_KEY) : null;
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (parsed?.sunParams && typeof parsed.sunParams === 'object') Object.assign(sunParams, parsed.sunParams);
    if (parsed?.bloomParams && typeof parsed.bloomParams === 'object') Object.assign(bloomParams, parsed.bloomParams);
  } catch {
    // ignore malformed persisted values
  }
}
function saveSunShaderSettings() {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(SUN_SHADER_STORAGE_KEY, JSON.stringify({ sunParams, bloomParams }));
  } catch {
    // ignore storage write failures
  }
}
function applySunShaderSettings(syncPlanets = false) {
  sun.setShaderParams({
    noiseScale: sunParams.noiseScale,
    noiseSpeed: sunParams.noiseSpeed,
    intensity: sunParams.intensity,
    pulseSpeed: sunParams.pulseSpeed,
    warpStrength: sunParams.warpStrength,
    coronaScale: sunParams.coronaScale,
    coronaIntensity: sunParams.coronaIntensity,
    coronaOpacity: sunParams.coronaOpacity,
    coronaFresnelPower: sunParams.coronaFresnelPower,
    coronaStreakDensity: sunParams.coronaStreakDensity,
    coronaStreakStrength: sunParams.coronaStreakStrength,
    coronaSpeed: sunParams.coronaSpeed,
    rimPower: sunParams.rimPower,
    rimIntensity: sunParams.rimIntensity,
    coronaWarpStrength: sunParams.coronaWarpStrength,
    coronaNoiseScale1: sunParams.coronaNoiseScale1,
    coronaNoiseScale2: sunParams.coronaNoiseScale2,
    displaceAmp: sunParams.displaceAmp,
    displaceScale: sunParams.displaceScale,
    displaceSpeed: sunParams.displaceSpeed,
    debugMode: sunParams.debugMode
  });
  engine.setBloomParams(bloomParams);
  if (syncPlanets) planets.forEach((p) => p.setBloomIsolation(Boolean(bloomParams.selectiveSunBloom)));
}
loadSunShaderSettings();
applySunShaderSettings();
saveSunShaderSettings();
window.addEventListener('beforeunload', saveSunShaderSettings);
const sunShaderFolder = (pane as any).addFolder({ title: 'Sun Shader', expanded: false }) as any;
const sunPresetFolder = (sunShaderFolder as any).addFolder({ title: 'Preset', expanded: false }) as any;
const saveNowBtn = (sunPresetFolder as any).addButton({ title: 'Save Now' });
saveNowBtn.on('click', () => {
  saveSunShaderSettings();
});
const loadSavedBtn = (sunPresetFolder as any).addButton({ title: 'Load Saved' });
loadSavedBtn.on('click', () => {
  loadSunShaderSettings();
  applySunShaderSettings(true);
  (pane as any).refresh?.();
});
const sunSurfaceFolder = (sunShaderFolder as any).addFolder({ title: 'Surface', expanded: false }) as any;
sunSurfaceFolder.addBinding(sunParams, 'noiseScale', { min: 0.2, max: 4, step: 0.01, label: 'noise scale' }).on('change', (ev: any) => {
  sun.setShaderParams({ noiseScale: ev.value });
  saveSunShaderSettings();
});
sunSurfaceFolder.addBinding(sunParams, 'noiseSpeed', { min: 0.02, max: 1.5, step: 0.01, label: 'plasma speed' }).on('change', (ev: any) => {
  sun.setShaderParams({ noiseSpeed: ev.value });
  saveSunShaderSettings();
});
sunSurfaceFolder.addBinding(sunParams, 'warpStrength', { min: 0, max: 1, step: 0.01, label: 'warp strength' }).on('change', (ev: any) => {
  sun.setShaderParams({ warpStrength: ev.value });
  saveSunShaderSettings();
});
const sunEmissionFolder = (sunShaderFolder as any).addFolder({ title: 'Emission', expanded: false }) as any;
sunEmissionFolder.addBinding(sunParams, 'intensity', { min: 0, max: 5, step: 0.01, label: 'intensity' }).on('change', (ev: any) => {
  sun.setShaderParams({ intensity: ev.value });
  saveSunShaderSettings();
});
sunEmissionFolder.addBinding(sunParams, 'pulseSpeed', { min: 0.01, max: 3, step: 0.01, label: 'pulse speed' }).on('change', (ev: any) => {
  sun.setShaderParams({ pulseSpeed: ev.value });
  saveSunShaderSettings();
});
const sunCoronaFolder = (sunShaderFolder as any).addFolder({ title: 'Corona', expanded: false }) as any;
sunCoronaFolder.addBinding(sunParams, 'coronaScale', { min: 1.01, max: 1.03, step: 0.001, label: 'scale' }).on('change', (ev: any) => {
  sun.setShaderParams({ coronaScale: ev.value });
  saveSunShaderSettings();
});
sunCoronaFolder.addBinding(sunParams, 'coronaIntensity', { min: 0, max: 4, step: 0.01, label: 'intensity' }).on('change', (ev: any) => {
  sun.setShaderParams({ coronaIntensity: ev.value });
  saveSunShaderSettings();
});
sunCoronaFolder.addBinding(sunParams, 'coronaOpacity', { min: 0, max: 2, step: 0.01, label: 'opacity' }).on('change', (ev: any) => {
  sun.setShaderParams({ coronaOpacity: ev.value });
  saveSunShaderSettings();
});
sunCoronaFolder.addBinding(sunParams, 'coronaFresnelPower', { min: 0.5, max: 6, step: 0.01, label: 'fresnel power' }).on('change', (ev: any) => {
  sun.setShaderParams({ coronaFresnelPower: ev.value });
  saveSunShaderSettings();
});
sunCoronaFolder.addBinding(sunParams, 'rimPower', { min: 0.2, max: 8, step: 0.01, label: 'rim power' }).on('change', (ev: any) => {
  sun.setShaderParams({ rimPower: ev.value });
  saveSunShaderSettings();
});
sunCoronaFolder.addBinding(sunParams, 'rimIntensity', { min: 0, max: 4, step: 0.01, label: 'rim intensity' }).on('change', (ev: any) => {
  sun.setShaderParams({ rimIntensity: ev.value });
  saveSunShaderSettings();
});
sunCoronaFolder.addBinding(sunParams, 'coronaWarpStrength', { min: 0, max: 1, step: 0.01, label: 'warp strength' }).on('change', (ev: any) => {
  sun.setShaderParams({ coronaWarpStrength: ev.value });
  saveSunShaderSettings();
});
sunCoronaFolder.addBinding(sunParams, 'coronaNoiseScale1', { min: 0.1, max: 6, step: 0.01, label: 'noise scale 1' }).on('change', (ev: any) => {
  sun.setShaderParams({ coronaNoiseScale1: ev.value });
  saveSunShaderSettings();
});
sunCoronaFolder.addBinding(sunParams, 'coronaNoiseScale2', { min: 0.1, max: 8, step: 0.01, label: 'noise scale 2' }).on('change', (ev: any) => {
  sun.setShaderParams({ coronaNoiseScale2: ev.value });
  saveSunShaderSettings();
});
sunCoronaFolder.addBinding(sunParams, 'coronaStreakDensity', { min: 0.2, max: 4, step: 0.01, label: 'streak density' }).on('change', (ev: any) => {
  sun.setShaderParams({ coronaStreakDensity: ev.value });
  saveSunShaderSettings();
});
sunCoronaFolder.addBinding(sunParams, 'coronaStreakStrength', { min: 0, max: 4, step: 0.01, label: 'streak strength' }).on('change', (ev: any) => {
  sun.setShaderParams({ coronaStreakStrength: ev.value });
  saveSunShaderSettings();
});
sunCoronaFolder.addBinding(sunParams, 'coronaSpeed', { min: 0, max: 3, step: 0.01, label: 'speed' }).on('change', (ev: any) => {
  sun.setShaderParams({ coronaSpeed: ev.value });
  saveSunShaderSettings();
});
const sunDisplaceFolder = (sunShaderFolder as any).addFolder({ title: 'Displacement', expanded: false }) as any;
sunDisplaceFolder.addBinding(sunParams, 'displaceAmp', { min: 0.001, max: 0.005, step: 0.0001, label: 'amp (ratio)' }).on('change', (ev: any) => {
  sun.setShaderParams({ displaceAmp: ev.value });
  saveSunShaderSettings();
});
sunDisplaceFolder.addBinding(sunParams, 'displaceScale', { min: 0.1, max: 8, step: 0.01, label: 'scale' }).on('change', (ev: any) => {
  sun.setShaderParams({ displaceScale: ev.value });
  saveSunShaderSettings();
});
sunDisplaceFolder.addBinding(sunParams, 'displaceSpeed', { min: 0, max: 3, step: 0.01, label: 'speed' }).on('change', (ev: any) => {
  sun.setShaderParams({ displaceSpeed: ev.value });
  saveSunShaderSettings();
});
const sunBloomFolder = (sunShaderFolder as any).addFolder({ title: 'Bloom', expanded: false }) as any;
sunBloomFolder.addBinding(bloomParams, 'enabled', { label: 'enabled' }).on('change', (ev: any) => {
  engine.setBloomParams({ enabled: ev.value });
  saveSunShaderSettings();
});
sunBloomFolder.addBinding(bloomParams, 'selectiveSunBloom', { label: 'sun only (emissive)' }).on('change', (ev: any) => {
  engine.setBloomParams({ selectiveSunBloom: ev.value });
  planets.forEach((p) => p.setBloomIsolation(Boolean(ev.value)));
  saveSunShaderSettings();
});
sunBloomFolder.addBinding(bloomParams, 'threshold', { min: 0, max: 4, step: 0.01, label: 'threshold' }).on('change', (ev: any) => {
  engine.setBloomParams({ threshold: ev.value });
  saveSunShaderSettings();
});
sunBloomFolder.addBinding(bloomParams, 'strength', { min: 0, max: 5, step: 0.01, label: 'strength' }).on('change', (ev: any) => {
  engine.setBloomParams({ strength: ev.value });
  saveSunShaderSettings();
});
sunBloomFolder.addBinding(bloomParams, 'radius', { min: 0, max: 1.5, step: 0.01, label: 'radius' }).on('change', (ev: any) => {
  engine.setBloomParams({ radius: ev.value });
  saveSunShaderSettings();
});
sunBloomFolder.addBinding(bloomParams, 'selectiveSunThreshold', { min: 0.1, max: 6, step: 0.01, label: 'sun threshold' }).on('change', (ev: any) => {
  engine.setBloomParams({ selectiveSunThreshold: ev.value });
  saveSunShaderSettings();
});
const sunDebugFolder = (sunShaderFolder as any).addFolder({ title: 'Debug', expanded: false }) as any;
sunDebugFolder.addBinding(sunParams, 'debugMode', {
  label: 'mode',
  options: {
    final: 0,
    noise: 1,
    temperature: 2,
    'corona alpha only': 3,
    'rim mask only': 4,
    'displacement grayscale': 5
  }
}).on('change', (ev: any) => {
  sun.setShaderParams({ debugMode: ev.value });
  saveSunShaderSettings();
});
const cameraParams = {
  lockSunCenter: false
};
const frameParams = {
  mode: 'cinematic' as 'cinematic' | 'galactic',
  modeLabel: 'cinematic'
};
let renderFrameBlend = frameParams.mode === 'galactic' ? 1 : 0;
let renderFrameTarget = renderFrameBlend;
function focusFromAxis(axis: any) {
  const camera: any = engine.getCamera();
  const target = sun.mesh.position.clone();
  const currentDistance = Math.max(250, camera.position.distanceTo(target));
  const next = target.clone().add(axis.clone().multiplyScalar(currentDistance));
  engine.setFollowTarget(null);
  (engine as any).animateCameraTo(next, target, 700);
}

function installCornerGizmoOverlay() {
  const root = document.createElement('div');
  root.style.position = 'fixed';
  root.style.left = '14px';
  root.style.top = '14px';
  root.style.zIndex = '30';
  root.style.width = '78px';
  root.style.height = '78px';
  root.style.display = 'grid';
  root.style.gridTemplateColumns = 'repeat(3, 1fr)';
  root.style.gridTemplateRows = 'repeat(3, 1fr)';
  root.style.gap = '4px';
  root.style.padding = '6px';
  root.style.background = 'rgba(0,0,0,0.45)';
  root.style.border = '1px solid rgba(255,255,255,0.2)';
  root.style.borderRadius = '10px';
  root.style.backdropFilter = 'blur(2px)';
  const isoTiltedAxis = new THREE.Vector3(1, 1, 1)
    .normalize()
    .applyAxisAngle(new THREE.Vector3(1, 0, 0), THREE.MathUtils.degToRad(-15));

  const cells: Array<{ label: string; color: string; axis: any; pos: [number, number] }> = [
    { label: 'ISO', color: '#e5e7eb', axis: isoTiltedAxis, pos: [0, 0] },
    { label: '+Y', color: '#4dd0e1', axis: new THREE.Vector3(0, 1, 0), pos: [1, 0] },
    { label: '-X', color: '#ff9f43', axis: new THREE.Vector3(-1, 0, 0), pos: [0, 1] },
    { label: '+Z', color: '#1dd1a1', axis: new THREE.Vector3(0, 0, 1), pos: [1, 1] },
    { label: '+X', color: '#ff6b6b', axis: new THREE.Vector3(1, 0, 0), pos: [2, 1] },
    { label: '-Y', color: '#54a0ff', axis: new THREE.Vector3(0, -1, 0), pos: [1, 2] },
    { label: '-Z', color: '#feca57', axis: new THREE.Vector3(0, 0, -1), pos: [2, 2] }
  ];

  for (const c of cells) {
    const btn = document.createElement('button');
    btn.textContent = c.label;
    btn.style.gridColumn = String(c.pos[0] + 1);
    btn.style.gridRow = String(c.pos[1] + 1);
    btn.style.border = '1px solid rgba(255,255,255,0.25)';
    btn.style.borderRadius = '6px';
    btn.style.background = c.color;
    btn.style.color = '#111';
    btn.style.font = '600 10px/1 sans-serif';
    btn.style.cursor = 'pointer';
    btn.style.padding = '0';
    btn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      focusFromAxis(c.axis);
    });
    root.appendChild(btn);
  }
  app.appendChild(root);
}
installCornerGizmoOverlay();

motionFolder.addBinding(state, 'timeScaleX', { readonly: true, label: 'time scale (x)' });
motionFolder.addBinding(state, 'sceneScaleInfo', { readonly: true, label: 'scene scale' });
motionFolder.addBinding(motionParams, 'timeScale', { min: 0.1, max: 20, step: 0.1, label: 'time scale' }).on('change', (ev: any) => {
  engine.setTimeScale(ev.value);
  state.timeScaleX = ev.value;
  state.timeScaleUI = ev.value;
});
motionFolder.addBinding(motionParams, 'worldScale', { min: 0.2, max: 6, step: 0.05, label: 'world scale' }).on('change', (ev: any) => {
  const unitsPerMeter = worldScaleToUnitsPerMeter(ev.value);
  state.sceneScale = unitsPerMeter;
  engine.setSceneScale(unitsPerMeter);
  sun.setSceneScale(unitsPerMeter);
  applySunVisualScale();
  planets.forEach((p) => p.setSceneScale(unitsPerMeter));
  state.sceneScaleInfo = formatScaleInfo(unitsPerMeter);
  const ft: any = (engine as any).getFollowTarget?.();
  if (ft) {
    (engine as any).setFollowTarget(ft);
  }
});
cineFolder.addBinding(cineParams, 'distanceScaleFactor', { min: 200, max: 2000, step: 10, label: 'distance scale factor' }).on('change', () => {
  updateCameraBounds();
});
cineFolder.addBinding(cineParams, 'sizeCompressionPower', { min: 0.2, max: 0.75, step: 0.01, label: 'Size Compression (Power)' }).on('change', (ev: any) => {
  planets.forEach((p, name) => {
    const r = getSyntheticRadiusMeters(name, physicalRadiiMeters.Earth, ev.value);
    p.setRadiusMeters(r);
  });
  applySunVisualScale();
});
cineFolder.addBinding(cineParams, 'baseSizeMultiplier', { min: 180, max: 360, step: 1, label: 'Base Size Multiplier' }).on('change', () => {
  applySunVisualScale();
});
cineFolder.addBinding(cineParams, 'sunSizeScale', { min: 0.5, max: 20, step: 0.1, label: 'sun size scale' }).on('change', (ev: any) => {
  cineParams.sunSizeScale = ev.value;
  applySunVisualScale();
});
cineFolder.addBinding(cineParams, 'trail', { label: 'orbit trail' }).on('change', (ev: any) => {
  if (ev.value) sun.enableTrail(engine.getScene(), Math.max(384, cineParams.trailLength));
  else sun.disableTrail(engine.getScene());
  planets.forEach((p) => {
    if (ev.value) p.enableTrail(engine.getScene(), getAdaptiveTrailLength(p.name));
    else p.disableTrail(engine.getScene());
  });
});
cineFolder.addBinding(cineParams, 'trailLength', { min: 64, max: 2048, step: 16, label: 'Trail Length' }).on('change', (ev: any) => {
  sun.setTrailLength(engine.getScene(), Math.max(384, ev.value));
  applyAdaptiveTrailLengths();
});
timeFolder.addBinding(timeParams, 'orbitSpeedBoost', { min: 0.2, max: 30, step: 0.1, label: 'Orbit Speed Boost' }).on('change', () => {
  applyAdaptiveTrailLengths();
});
timeFolder.addBinding(timeParams, 'rotationSpeedBoost', { min: 0.2, max: 30, step: 0.1, label: 'rotation speed boost' }).on('change', (ev: any) => {
  sun.setRotationMultiplier(BASE_VISUAL_ROTATION * ev.value);
});
timeFolder.addBinding(timeParams, 'orbitVisibilityBoost', { min: 1, max: 30, step: 0.2, label: 'Orbit Visibility Boost' });
cineFolder.addBinding(trailParams, 'trailCurvature', { min: 0, max: 1, step: 0.01, label: 'Trail Curvature' });
timeFolder.addBinding(trailParams, 'trailSunWeight', { min: 0.02, max: 0.3, step: 0.01, label: 'trail sun weight' });
timeFolder.addBinding(trailParams, 'trailOrbitBoost', { min: 1, max: 2.5, step: 0.05, label: 'trail orbit boost' });
cineFolder.addBinding(trailParams, 'perspectiveContrast', { min: 0.8, max: 1.8, step: 0.05, label: 'perspective contrast' });
cineFolder.addBinding(trailParams, 'perspectiveBaseScale', { min: 0.5, max: 2, step: 0.02, label: 'perspective base' });
galacticFolder.addBinding(galacticParams, 'enabled', { label: 'galactic orbit' }).on('change', (ev: any) => {
  sun.setGalacticParams({ enabled: ev.value });
  frameParams.mode = ev.value ? 'galactic' : 'cinematic';
  frameParams.modeLabel = frameParams.mode;
  renderFrameTarget = ev.value ? 1 : 0;
  sun.resetTrail();
});
galacticFolder.addBinding(galacticParams, 'speedScale', { min: 0, max: 100, step: 0.1, label: 'Galactic Drift Strength' }).on('change', (ev: any) => {
  sun.setGalacticParams({ speedBoost: galacticSpeedScaleToBoost(ev.value) });
});
galacticFolder.addBinding(galacticParams, 'radiusScale', { min: 1, max: 12, step: 0.1, label: 'galactic radius' }).on('change', (ev: any) => {
  sun.setGalacticParams({ radiusScale: galacticRadiusScaleToRadius(ev.value) });
});
galacticFolder.addBinding(galacticParams, 'tiltDeg', { min: -45, max: 45, step: 1, label: 'galactic tilt (deg)' }).on('change', (ev: any) => {
  sun.setGalacticParams({ tiltDeg: ev.value });
});
motionFolder.addBinding(cameraParams, 'lockSunCenter', { label: 'lock sun center' });
motionFolder.addBinding(frameParams, 'modeLabel', { readonly: true, label: 'render frame' });
const toggleFrameBtn = (motionFolder as any).addButton({ title: 'Toggle Galactic Frame' });
toggleFrameBtn.on('click', () => {
  frameParams.mode = frameParams.mode === 'galactic' ? 'cinematic' : 'galactic';
  frameParams.modeLabel = frameParams.mode;
  renderFrameTarget = frameParams.mode === 'galactic' ? 1 : 0;
  // 사용자가 프레임을 galactic으로 전환하면 실제 은하 드리프트도 함께 켠다.
  if (frameParams.mode === 'galactic' && !galacticParams.enabled) {
    galacticParams.enabled = true;
    sun.setGalacticParams({ enabled: true });
  }
  sun.resetTrail();
});

const focusFolder = (pane as any).addFolder({ title: 'Focus', expanded: true }) as any;
// Keep landing UI minimal: show only monitor / Sun Shader / Focus.
const hidePaneFolder = (folder: any) => {
  const el = folder?.element as HTMLElement | undefined;
  if (el) el.style.display = 'none';
};
hidePaneFolder(motionFolder);
hidePaneFolder(cineFolder);
hidePaneFolder(timeFolder);
hidePaneFolder(galacticFolder);
const toggleFrameBtnFocus = (focusFolder as any).addButton({ title: 'Toggle Galactic Frame' });
toggleFrameBtnFocus.on('click', () => {
  frameParams.mode = frameParams.mode === 'galactic' ? 'cinematic' : 'galactic';
  frameParams.modeLabel = frameParams.mode;
  const enableGalactic = frameParams.mode === 'galactic';
  renderFrameTarget = enableGalactic ? 1 : 0;
  galacticParams.enabled = enableGalactic;
  sun.setGalacticParams({ enabled: enableGalactic });
  sun.resetTrail();
});
const fitAllBtn = (focusFolder as any).addButton({ title: 'Fit Solar System' });
fitAllBtn.on('click', () => {
  const center = sun.mesh.position;
  const sunRadius = sun.getRenderRadius();
  let maxR = sunRadius * 2.5;
  planets.forEach((p) => {
    const d = p.root.position.distanceTo(center) + p.getRenderRadius();
    if (d > maxR) maxR = d;
  });
  const cinematicRadius = Math.max(maxR * 0.8, sunRadius * 3);
  engine.setFollowTarget(null);
  engine.focusOnSphereAnimated(center, cinematicRadius, 0.85, 1000);
});

const planets = new Map<string, Planet>();
const planetMeta = new Map<string, { colorHex: string; radiusKm: number }>();
const physicalRadiiMeters: Record<string, number> = {
  Mercury: 2.439e6,
  Venus: 6.052e6,
  Earth: 6.371e6,
  Mars: 3.390e6,
  Jupiter: 6.9911e7,
  Saturn: 5.8232e7,
  Uranus: 2.5362e7,
  Neptune: 2.4622e7
};
const planetVisualRatio: Record<string, number> = {
  Sun: 4.08,
  Mercury: 0.75,
  Venus: 0.98,
  Earth: 1.0,
  Mars: 0.83,
  Jupiter: 2.06,
  Saturn: 1.96,
  Uranus: 1.52,
  Neptune: 1.5
};
function applySunVisualScale() {
  const earthRenderRadius =
    shrinkWorldUnits(Math.pow(physicalRadiiMeters.Earth, cineParams.sizeCompressionPower) * cineParams.baseSizeMultiplier);
  const targetSunRadius =
    earthRenderRadius * (planetVisualRatio.Sun ?? 4.08) * Math.max(0.1, cineParams.sunSizeScale);
  const sunBaseRadiusAtSceneScale = 6.9634e8 * engine.getSceneScale();
  const boost = targetSunRadius / Math.max(1e-9, sunBaseRadiusAtSceneScale);
  sun.setSizeBoost(boost);
  updateCameraBounds();
}

function updateCameraBounds() {
  const c: any = (engine as any).getControls?.();
  const cam: any = engine.getCamera();
  const sunRadius = sun.getRenderRadius();
  const neptuneOrbit = scaleOrbitRadiusPower(ORBITAL_DATA.Neptune.a * AU, cineParams.distanceScaleFactor);
  // Debug phase: allow extreme zoom-in for shader tuning.
  const minDistance = 1;
  const maxDistance = Math.max(minDistance + 1000, neptuneOrbit * 1.5);
  if (c) {
    c.minDistance = minDistance;
    c.maxDistance = maxDistance;
  }
  cam.far = Math.max(150000, maxDistance * 2.5);
  cam.updateProjectionMatrix();
}

applySunVisualScale();
if (cineParams.trail) {
  sun.enableTrail(engine.getScene(), Math.max(384, cineParams.trailLength));
}
const orbitSpeedRatio: Record<string, number> = {
  Sun: 1.84,
  Mercury: 1.15,
  Venus: 1.05,
  Earth: 1.0,
  Mars: 0.94,
  Jupiter: 0.78,
  Saturn: 0.71,
  Uranus: 0.64,
  Neptune: 0.60
};
const planetOrbitSpeedScale: Record<string, number> = {
  Jupiter: 1.25,
  Saturn: 1.35,
  Uranus: 1.45,
  Neptune: 1.5,
  Pluto: 1.8
};
// Hard-coded cinematic orbit radii (render units), ordered to avoid inner-planet overlap.
// Real orbital ordering is preserved; these are visual staging values, not physical AU units.
const planetRenderOrbitRadius: Record<string, number> = {
  Mercury: 180,
  Venus: 290,
  Earth: 410,
  Mars: 550,
  Jupiter: 860,
  Saturn: 1220,
  Uranus: 1700,
  Neptune: 2200
};
const planetTrailLengthScale: Record<string, number> = {
  Mercury: 0.45,
  Venus: 0.6,
  Earth: 0.75,
  Mars: 0.9,
  Jupiter: 7.2,
  Saturn: 19.6,
  Uranus: 198,
  Neptune: 608,
  Pluto: 608
};
const ORBIT_RATIO_EXP = 0.22;
const BASE_VISUAL_SPEED = ORBITAL_DATA.Earth.period / 60;
const BASE_VISUAL_ROTATION = BASE_VISUAL_SPEED / 24;

function getSyntheticRadiusMeters(name: string, earthRadiusMeters: number, sizePower: number) {
  const ratio = planetVisualRatio[name] ?? 1;
  const p = Math.max(0.2, sizePower);
  return earthRadiusMeters * Math.pow(ratio, 1 / p);
}
function getOrbitRatioNormalized(name: string) {
  const ratio = orbitSpeedRatio[name] ?? 1;
  return Math.pow(Math.max(0.01, ratio), ORBIT_RATIO_EXP);
}
function getPlanetOrbitBoost(name: string, orbitSpeedBoost: number) {
  const perPlanetScale = planetOrbitSpeedScale[name] ?? 1;
  return BASE_VISUAL_SPEED * getOrbitRatioNormalized(name) * orbitSpeedBoost * perPlanetScale;
}
function getOrbitDistanceMultiplier(name: string, distanceScaleFactor: number) {
  const el = (ORBITAL_DATA as any)[name];
  if (!el || !planetRenderOrbitRadius[name]) return 1;
  const baseRenderA = scaleOrbitRadiusPower(el.a * AU, distanceScaleFactor);
  return planetRenderOrbitRadius[name] / Math.max(baseRenderA, 1e-6);
}
function getAdaptiveTrailLength(name: string) {
  const speed = getOrbitRatioNormalized(name) * (planetOrbitSpeedScale[name] ?? 1);
  const speedSafe = Math.max(0.05, speed);
  const slowLongFactor = Math.pow(1 / speedSafe, 0.9);
  const bodyWeight = planetTrailLengthScale[name] ?? 1;
  const globalSpeedComp = Math.pow(Math.max(timeParams.orbitSpeedBoost, 0.1), 0.25);
  const raw = (cineParams.trailLength * slowLongFactor * bodyWeight) / globalSpeedComp;
  const minLen = Math.max(40, Math.floor(cineParams.trailLength * 0.35));
  const maxLen = Math.max(
    minLen + 16,
    Math.min(20000, Math.floor(cineParams.trailLength * Math.max(5.2, bodyWeight * 1.2)))
  );
  return Math.max(minLen, Math.min(maxLen, Math.floor(raw)));
}
function applyAdaptiveTrailLengths() {
  if (!cineParams.trail) return;
  planets.forEach((p, name) => p.setTrailLength(engine.getScene(), getAdaptiveTrailLength(name)));
}
sun.setRotationMultiplier(BASE_VISUAL_ROTATION * timeParams.rotationSpeedBoost);

function focusSunWideView() {
  const center = sun.mesh.position;
  const sunRadius = sun.getRenderRadius();
  const focusRadius = Math.max(sunRadius * 1.8, 160);
  engine.setFollowTarget(null);
  engine.focusOnSphereAnimated(center, focusRadius, 0.72, 850);
}

const shaderPanel = document.createElement('div');
shaderPanel.style.position = 'fixed';
shaderPanel.style.left = '12px';
shaderPanel.style.top = '12px';
shaderPanel.style.zIndex = '20';
shaderPanel.style.padding = '10px 12px';
shaderPanel.style.minWidth = '260px';
shaderPanel.style.background = 'rgba(0,0,0,0.62)';
shaderPanel.style.border = '1px solid rgba(255,255,255,0.2)';
shaderPanel.style.borderRadius = '8px';
shaderPanel.style.color = '#f2f5f7';
shaderPanel.style.font = '12px/1.45 monospace';
shaderPanel.style.pointerEvents = 'none';
shaderPanel.style.whiteSpace = 'pre-wrap';
shaderPanel.style.display = 'none';
app.appendChild(shaderPanel);

function renderShaderPanel() {
  if (!state.focus) {
    shaderPanel.style.display = 'none';
    return;
  }
  shaderPanel.style.display = 'block';
  const isSun = state.focus === 'Sun';
  const meta = planetMeta.get(state.focus);
  const lines = [
    `Selected: ${state.focus}`,
    isSun ? 'Material: MeshStandardNodeMaterial (TSL)' : 'Material: MeshPhongMaterial',
    isSun ? `Noise scale: ${sunParams.noiseScale.toFixed(2)}` : `Base color: ${meta?.colorHex ?? '#ffffff'}`,
    isSun ? `Noise speed: ${sunParams.noiseSpeed.toFixed(2)}` : `Base radius: ${(meta?.radiusKm ?? 0).toLocaleString()} km`,
    isSun ? `Intensity: ${sunParams.intensity.toFixed(2)}` : `Base size multiplier: ${cineParams.baseSizeMultiplier.toFixed(0)}x`,
    isSun ? `Pulse speed: ${sunParams.pulseSpeed.toFixed(2)}` : `Distance scale: ${cineParams.distanceScaleFactor.toExponential(2)}`,
    `Size power: ${cineParams.sizeCompressionPower.toFixed(2)}`,
    `Orbit speed boost: ${timeParams.orbitSpeedBoost.toFixed(2)}x`,
    `Orbit visibility boost: ${timeParams.orbitVisibilityBoost.toFixed(2)}x`,
    `Rotation speed boost: ${timeParams.rotationSpeedBoost.toFixed(2)}x`,
    `Trail curvature: ${trailParams.trailCurvature.toFixed(2)}`,
    `Trail sun/orbit: ${trailParams.trailSunWeight.toFixed(2)} / ${trailParams.trailOrbitBoost.toFixed(1)}`,
    `Perspective contrast: ${trailParams.perspectiveContrast.toFixed(2)}`,
    `Time scale: ${motionParams.timeScale.toFixed(2)}`,
    `Galactic orbit: ${galacticParams.enabled ? 'on' : 'off'}`,
    `Galactic speed: ${galacticParams.speedScale.toFixed(1)} (${galacticSpeedScaleToBoost(galacticParams.speedScale).toExponential(2)})`,
    `Galactic radius: ${Math.round(galacticRadiusScaleToRadius(galacticParams.radiusScale)).toLocaleString()}`
  ];
  shaderPanel.textContent = lines.join('\n');
}

let earth: Planet | null = null;
async function loadPlanets() {
  const base = (import.meta as any).env?.VITE_SOLAR_SERVER || 'http://localhost:3001';
  const tryUrls = ['/api/planets', `${base}/api/planets`];
  let lastErr: any;
  for (const url of tryUrls) {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const colors: Record<string, number> = {
        Mercury: 0xaaaaaa, Venus: 0xccaa66, Earth: 0x3366ff, Mars: 0xff5533,
        Jupiter: 0xd2b48c, Saturn: 0xf5deb3, Uranus: 0x66ccff, Neptune: 0x3333ff
      };
      Object.keys(data).forEach((name) => {
        if (name === 'Sun') return;
        const el = data[name];
        const r = getSyntheticRadiusMeters(name, physicalRadiiMeters.Earth, cineParams.sizeCompressionPower);
        const c = colors[name] ?? 0xffffff;
        const p = new Planet(name, el, r, c, engine.getSceneScale());
        p.setBloomIsolation(Boolean(bloomParams.selectiveSunBloom));
        planets.set(name, p);
        planetMeta.set(name, { colorHex: `#${c.toString(16).padStart(6, '0')}`, radiusKm: Math.round(r / 1000) });
        engine.add(p.root);
        if (cineParams.trail) p.enableTrail(engine.getScene(), getAdaptiveTrailLength(name));
      });
      earth = planets.get('Earth') || null;
      state.loaded = planets.size;
      console.log('[solbit] loaded planets:', Array.from(planets.keys()));
      // 랜딩 시 전체를 다 담지 않고, 태양계를 약 50%만 보이게 줌인 프레이밍
      let maxR = sun.getRenderRadius() * 2;
      const center = sun.mesh.position;
      planets.forEach((p) => {
        const d = p.root.position.distanceTo(center) + p.getRenderRadius();
        if (d > maxR) maxR = d;
      });
      engine.setFollowTarget(null);
      engine.focusOnSphereAnimated(center, maxR * 0.5, 0.8, 900);
      return;
    } catch (err) {
      lastErr = err;
    }
  }
  console.warn('Failed to load planets from all endpoints. Skipping Earth placement.', lastErr);
}
await loadPlanets();

const raycaster = new THREE.Raycaster();
const mouse = new THREE.Vector2();
function pickPlanet(ev: PointerEvent) {
  const rect = (engine.getRenderer().domElement as HTMLCanvasElement).getBoundingClientRect();
  mouse.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
  mouse.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(mouse as any, engine.getCamera());
  const hits = raycaster.intersectObject(sun.mesh, true);
  if (hits.length > 0) {
    focusSunWideView();
    state.focus = 'Sun';
    renderShaderPanel();
  }
}
(engine.getRenderer().domElement as HTMLCanvasElement).addEventListener('pointerdown', pickPlanet);

const sync = new SolarSync((import.meta as any).env?.VITE_SOLAR_SERVER || 'http://localhost:3001', (t, l) => {
  syncedTime = t;
  state.latencyMs = l;
});
sync.start();

let visualEpochMs = syncedTime;
engine.onTick((dt) => {
  const targetSyncedTime = sync.getSyncedTime();
  const deltaSimSeconds = Math.max(0, dt / 1000) * engine.getTimeScale();
  visualEpochMs += deltaSimSeconds * 1000;
  visualEpochMs += (targetSyncedTime - visualEpochMs) * 0.02;

  syncedTime = visualEpochMs;
  state.syncedTime = visualEpochMs;
  state.syncedTimeStr = new Date(visualEpochMs).toISOString().replace('T', ' ').replace('Z', ' UTC');
  sun.setSyncedTime(visualEpochMs);

  sun.update(deltaSimSeconds, getOrbitRatioNormalized('Sun') * timeParams.orbitSpeedBoost, {
    perspectiveBaseScale: trailParams.perspectiveBaseScale,
    perspectiveContrast: trailParams.perspectiveContrast
  });
  const sunWorldPos = sun.mesh.position.clone();
  // Dual mode: galactic(absolute=1) <-> cinematic(sun-locked=0) 프레임을 부드럽게 보간
  const blendK = 1 - Math.exp(-Math.max(0, dt) / 320);
  renderFrameBlend = THREE.MathUtils.lerp(renderFrameBlend, renderFrameTarget, blendK);
  const sunRenderPos = sunWorldPos.clone().multiplyScalar(renderFrameBlend);
  sun.mesh.position.copy(sunRenderPos);
  sun.pushTrailPoint(sunRenderPos);
  const now = performance.now();
  frames++; acc += dt;
  if (now - last > 500) {
    fps = Math.round((frames / acc) * 1000);
    state.fps = fps;
    frames = 0; acc = 0; last = now;
  }
  if (planets.size > 0) {
    const params = {
      logScale: cineParams.distanceScaleFactor,
      sizeMult: cineParams.baseSizeMultiplier,
      sizePower: cineParams.sizeCompressionPower,
      orbitSpeedX: 1,
      rotationMult: BASE_VISUAL_ROTATION * timeParams.rotationSpeedBoost,
      orbitVisibilityBoost: timeParams.orbitVisibilityBoost,
      trailCurvature: trailParams.trailCurvature,
      trailSunWeight: trailParams.trailSunWeight,
      trailOrbitBoost: trailParams.trailOrbitBoost,
      perspectiveContrast: trailParams.perspectiveContrast,
      perspectiveBaseScale: trailParams.perspectiveBaseScale
    };
    planets.forEach((p, name) => p.updateAtTime(visualEpochMs, sunRenderPos, {
      ...params,
      orbitProfileBoost: getPlanetOrbitBoost(name, timeParams.orbitSpeedBoost),
      orbitDistanceMultiplier: getOrbitDistanceMultiplier(name, cineParams.distanceScaleFactor)
    }));
  }
  if (frameParams.mode === 'galactic') {
    if ((engine as any).getFollowTarget?.() !== sun.mesh) engine.setFollowTarget(sun.mesh);
  } else if (cameraParams.lockSunCenter) {
    if ((engine as any).getFollowTarget?.() !== sun.mesh) engine.setFollowTarget(sun.mesh);
  } else if ((engine as any).getFollowTarget?.() === sun.mesh) {
    engine.setFollowTarget(null);
  }
  if (state.focus) renderShaderPanel();
});
engine.start();
