export function setupSunShaderGui(opts: {
  pane: any;
  sun: any;
  engine: any;
  planets: Map<string, any>;
  initialSunParams?: Partial<any>;
  initialBloomParams?: Partial<any>;
}) {
  const sunParams = {
    noiseScale: 0.5,
    noiseSpeed: 0.02,
    intensity: 4,
    pulseSpeed: 0.5,
    warpStrength: 0.15,
    coronaScale: 1.03,
    coronaIntensity: 0.5,
    coronaOpacity: 0.1,
    coronaFresnelPower: 1.0,
    coronaStreakDensity: 2.0,
    coronaStreakStrength: 1.2,
    coronaSpeed: 0.0,
    rimPower: 4.0,
    rimIntensity: 0.5,
    coronaWarpStrength: 0.08,
    coronaNoiseScale1: 1.0,
    coronaNoiseScale2: 2.1,
    displaceAmp: 0.005,
    displaceScale: 8.0,
    displaceSpeed: 0.0,
    debugMode: 0
  };
  const bloomParams = {
    enabled: true,
    selectiveSunBloom: true,
    threshold: 0.0,
    strength: 1.18,
    radius: 0.0,
    selectiveSunThreshold: 0.53
  };
  if (opts.initialSunParams) Object.assign(sunParams, opts.initialSunParams);
  if (opts.initialBloomParams) Object.assign(bloomParams, opts.initialBloomParams);

  const SUN_SHADER_STORAGE_KEY = 'solbit.sun-shader.v1';
  const SUN_SHADER_RELEASE_KEY = 'solbit.sun-shader.release';
  const CURRENT_RELEASE = typeof __SOLBIT_ROOT_VERSION__ === 'string' ? __SOLBIT_ROOT_VERSION__ : '0.0.0';
  const ensureReleaseSync = () => {
    try {
      if (typeof localStorage === 'undefined') return;
      const storedRelease = localStorage.getItem(SUN_SHADER_RELEASE_KEY);
      if (storedRelease === CURRENT_RELEASE) return;
      localStorage.removeItem(SUN_SHADER_STORAGE_KEY);
      localStorage.setItem(SUN_SHADER_RELEASE_KEY, CURRENT_RELEASE);
    } catch {}
  };
  const load = () => {
    try {
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(SUN_SHADER_STORAGE_KEY) : null;
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed?.sunParams && typeof parsed.sunParams === 'object') Object.assign(sunParams, parsed.sunParams);
      if (parsed?.bloomParams && typeof parsed.bloomParams === 'object') Object.assign(bloomParams, parsed.bloomParams);
    } catch {}
  };
  const save = () => {
    try {
      if (typeof localStorage === 'undefined') return;
      localStorage.setItem(SUN_SHADER_STORAGE_KEY, JSON.stringify({ sunParams, bloomParams }));
    } catch {}
  };
  const apply = (syncPlanets = false) => {
    opts.sun.setShaderParams({ ...sunParams });
    opts.engine.setBloomParams(bloomParams);
    if (syncPlanets) opts.planets.forEach((p) => p.setBloomIsolation(Boolean(bloomParams.selectiveSunBloom)));
  };

  ensureReleaseSync();
  load();
  apply();
  save();
  const onBeforeUnload = () => save();
  window.addEventListener('beforeunload', onBeforeUnload);

  const sunShaderFolder = (opts.pane as any).addFolder({ title: 'Sun Shader', expanded: false }) as any;
  const sunPresetFolder = (sunShaderFolder as any).addFolder({ title: 'Preset', expanded: false }) as any;
  (sunPresetFolder as any).addButton({ title: 'Save Now' }).on('click', () => save());
  (sunPresetFolder as any).addButton({ title: 'Load Saved' }).on('click', () => {
    load();
    apply(true);
    (opts.pane as any).refresh?.();
  });
  const sunSurfaceFolder = (sunShaderFolder as any).addFolder({ title: 'Surface', expanded: false }) as any;
  sunSurfaceFolder.addBinding(sunParams, 'noiseScale', { min: 0.2, max: 4, step: 0.01, label: 'noise scale' }).on('change', (ev: any) => { opts.sun.setShaderParams({ noiseScale: ev.value }); save(); });
  sunSurfaceFolder.addBinding(sunParams, 'noiseSpeed', { min: 0.02, max: 1.5, step: 0.01, label: 'plasma speed' }).on('change', (ev: any) => { opts.sun.setShaderParams({ noiseSpeed: ev.value }); save(); });
  sunSurfaceFolder.addBinding(sunParams, 'warpStrength', { min: 0, max: 1, step: 0.01, label: 'warp strength' }).on('change', (ev: any) => { opts.sun.setShaderParams({ warpStrength: ev.value }); save(); });
  const sunEmissionFolder = (sunShaderFolder as any).addFolder({ title: 'Emission', expanded: false }) as any;
  sunEmissionFolder.addBinding(sunParams, 'intensity', { min: 0, max: 5, step: 0.01, label: 'intensity' }).on('change', (ev: any) => { opts.sun.setShaderParams({ intensity: ev.value }); save(); });
  sunEmissionFolder.addBinding(sunParams, 'pulseSpeed', { min: 0.01, max: 3, step: 0.01, label: 'pulse speed' }).on('change', (ev: any) => { opts.sun.setShaderParams({ pulseSpeed: ev.value }); save(); });
  const sunCoronaFolder = (sunShaderFolder as any).addFolder({ title: 'Corona', expanded: false }) as any;
  sunCoronaFolder.addBinding(sunParams, 'coronaScale', { min: 1.01, max: 1.03, step: 0.001, label: 'scale' }).on('change', (ev: any) => { opts.sun.setShaderParams({ coronaScale: ev.value }); save(); });
  sunCoronaFolder.addBinding(sunParams, 'coronaIntensity', { min: 0, max: 4, step: 0.01, label: 'intensity' }).on('change', (ev: any) => { opts.sun.setShaderParams({ coronaIntensity: ev.value }); save(); });
  sunCoronaFolder.addBinding(sunParams, 'coronaOpacity', { min: 0, max: 2, step: 0.01, label: 'opacity' }).on('change', (ev: any) => { opts.sun.setShaderParams({ coronaOpacity: ev.value }); save(); });
  sunCoronaFolder.addBinding(sunParams, 'coronaFresnelPower', { min: 0.5, max: 6, step: 0.01, label: 'fresnel power' }).on('change', (ev: any) => { opts.sun.setShaderParams({ coronaFresnelPower: ev.value }); save(); });
  sunCoronaFolder.addBinding(sunParams, 'rimPower', { min: 0.2, max: 8, step: 0.01, label: 'rim power' }).on('change', (ev: any) => { opts.sun.setShaderParams({ rimPower: ev.value }); save(); });
  sunCoronaFolder.addBinding(sunParams, 'rimIntensity', { min: 0, max: 4, step: 0.01, label: 'rim intensity' }).on('change', (ev: any) => { opts.sun.setShaderParams({ rimIntensity: ev.value }); save(); });
  sunCoronaFolder.addBinding(sunParams, 'coronaWarpStrength', { min: 0, max: 1, step: 0.01, label: 'warp strength' }).on('change', (ev: any) => { opts.sun.setShaderParams({ coronaWarpStrength: ev.value }); save(); });
  sunCoronaFolder.addBinding(sunParams, 'coronaNoiseScale1', { min: 0.1, max: 6, step: 0.01, label: 'noise scale 1' }).on('change', (ev: any) => { opts.sun.setShaderParams({ coronaNoiseScale1: ev.value }); save(); });
  sunCoronaFolder.addBinding(sunParams, 'coronaNoiseScale2', { min: 0.1, max: 8, step: 0.01, label: 'noise scale 2' }).on('change', (ev: any) => { opts.sun.setShaderParams({ coronaNoiseScale2: ev.value }); save(); });
  sunCoronaFolder.addBinding(sunParams, 'coronaStreakDensity', { min: 0.2, max: 4, step: 0.01, label: 'streak density' }).on('change', (ev: any) => { opts.sun.setShaderParams({ coronaStreakDensity: ev.value }); save(); });
  sunCoronaFolder.addBinding(sunParams, 'coronaStreakStrength', { min: 0, max: 4, step: 0.01, label: 'streak strength' }).on('change', (ev: any) => { opts.sun.setShaderParams({ coronaStreakStrength: ev.value }); save(); });
  sunCoronaFolder.addBinding(sunParams, 'coronaSpeed', { min: 0, max: 3, step: 0.01, label: 'speed' }).on('change', (ev: any) => { opts.sun.setShaderParams({ coronaSpeed: ev.value }); save(); });
  const sunDisplaceFolder = (sunShaderFolder as any).addFolder({ title: 'Displacement', expanded: false }) as any;
  sunDisplaceFolder.addBinding(sunParams, 'displaceAmp', { min: 0.001, max: 0.005, step: 0.0001, label: 'amp (ratio)' }).on('change', (ev: any) => { opts.sun.setShaderParams({ displaceAmp: ev.value }); save(); });
  sunDisplaceFolder.addBinding(sunParams, 'displaceScale', { min: 0.1, max: 8, step: 0.01, label: 'scale' }).on('change', (ev: any) => { opts.sun.setShaderParams({ displaceScale: ev.value }); save(); });
  sunDisplaceFolder.addBinding(sunParams, 'displaceSpeed', { min: 0, max: 3, step: 0.01, label: 'speed' }).on('change', (ev: any) => { opts.sun.setShaderParams({ displaceSpeed: ev.value }); save(); });
  const sunBloomFolder = (sunShaderFolder as any).addFolder({ title: 'Bloom', expanded: false }) as any;
  sunBloomFolder.addBinding(bloomParams, 'enabled', { label: 'enabled' }).on('change', (ev: any) => { opts.engine.setBloomParams({ enabled: ev.value }); save(); });
  sunBloomFolder.addBinding(bloomParams, 'selectiveSunBloom', { label: 'sun only (emissive)' }).on('change', (ev: any) => {
    opts.engine.setBloomParams({ selectiveSunBloom: ev.value });
    opts.planets.forEach((p) => p.setBloomIsolation(Boolean(ev.value)));
    save();
  });
  sunBloomFolder.addBinding(bloomParams, 'threshold', { min: 0, max: 4, step: 0.01, label: 'threshold' }).on('change', (ev: any) => { opts.engine.setBloomParams({ threshold: ev.value }); save(); });
  sunBloomFolder.addBinding(bloomParams, 'strength', { min: 0, max: 5, step: 0.01, label: 'strength' }).on('change', (ev: any) => { opts.engine.setBloomParams({ strength: ev.value }); save(); });
  sunBloomFolder.addBinding(bloomParams, 'radius', { min: 0, max: 1.5, step: 0.01, label: 'radius' }).on('change', (ev: any) => { opts.engine.setBloomParams({ radius: ev.value }); save(); });
  sunBloomFolder.addBinding(bloomParams, 'selectiveSunThreshold', { min: 0.1, max: 6, step: 0.01, label: 'sun threshold' }).on('change', (ev: any) => { opts.engine.setBloomParams({ selectiveSunThreshold: ev.value }); save(); });
  const sunDebugFolder = (sunShaderFolder as any).addFolder({ title: 'Debug', expanded: false }) as any;
  sunDebugFolder.addBinding(sunParams, 'debugMode', {
    label: 'mode',
    options: { final: 0, noise: 1, temperature: 2, 'corona alpha only': 3, 'rim mask only': 4, 'displacement grayscale': 5 }
  }).on('change', (ev: any) => { opts.sun.setShaderParams({ debugMode: ev.value }); save(); });

  return {
    sunParams,
    bloomParams,
    apply,
    load,
    save,
    dispose: () => window.removeEventListener('beforeunload', onBeforeUnload),
  };
}

