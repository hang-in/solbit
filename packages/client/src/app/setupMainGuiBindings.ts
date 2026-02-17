export function setupMainGuiBindings(opts: {
  pane: any;
  state: any;
  motionParams: any;
  cineParams: any;
  timeParams: any;
  trailParams: any;
  galacticParams: any;
  cameraParams: any;
  frameParams: any;
  planets: Map<string, any>;
  sun: any;
  engine: any;
  hideAdvanced: boolean;
  onTimeScaleChanged: (v: number) => void;
  onWorldScaleChanged: (v: number) => void;
  onDistanceScaleChanged: () => void;
  onSizePowerChanged: (v: number) => void;
  onBaseSizeChanged: () => void;
  onSunScaleChanged: (v: number) => void;
  onTrailToggle: (enabled: boolean) => void;
  onTrailLengthChanged: (v: number) => void;
  onOrbitSpeedChanged: () => void;
  onOrbitContrastChanged: () => void;
  onRotationSpeedChanged: (v: number) => void;
  onGalacticEnabled: (enabled: boolean) => void;
  onGalacticSpeed: (v: number) => void;
  onGalacticRadius: (v: number) => void;
  onGalacticTilt: (v: number) => void;
  onToggleFrame: () => void;
}) {
  const monitor = (opts.pane as any).addFolder({ title: 'monitor', expanded: false }) as any;
  monitor.addBinding(opts.state, 'fps', { readonly: true });
  monitor.addBinding(opts.state, 'syncedTimeStr', { readonly: true, label: 'synced time (UTC)' });
  monitor.addBinding(opts.state, 'latencyMs', { readonly: true });
  monitor.addBinding(opts.state, 'loaded', { readonly: true });
  monitor.addBinding(opts.state, 'timeScaleUI', { readonly: true, label: 'time scale' });

  const motionFolder = (opts.pane as any).addFolder({ title: 'Camera/Scale', expanded: false }) as any;
  const cineFolder = (opts.pane as any).addFolder({ title: 'Cinematic Scales', expanded: false }) as any;
  const timeFolder = (opts.pane as any).addFolder({ title: 'Time Control', expanded: false }) as any;
  const galacticFolder = (opts.pane as any).addFolder({ title: 'Galactic Motion', expanded: false }) as any;

  motionFolder.addBinding(opts.state, 'timeScaleX', { readonly: true, label: 'time scale (x)' });
  motionFolder.addBinding(opts.state, 'sceneScaleInfo', { readonly: true, label: 'scene scale' });
  motionFolder.addBinding(opts.motionParams, 'timeScale', { min: 0.1, max: 20, step: 0.1, label: 'time scale' }).on('change', (ev: any) => {
    opts.onTimeScaleChanged(ev.value);
  });
  motionFolder.addBinding(opts.motionParams, 'worldScale', { min: 0.2, max: 6, step: 0.05, label: 'world scale' }).on('change', (ev: any) => {
    opts.onWorldScaleChanged(ev.value);
  });

  cineFolder.addBinding(opts.cineParams, 'distanceScaleFactor', { min: 200, max: 2000, step: 10, label: 'distance scale factor' }).on('change', () => {
    opts.onDistanceScaleChanged();
  });
  cineFolder.addBinding(opts.cineParams, 'sizeCompressionPower', { min: 0.2, max: 0.75, step: 0.01, label: 'Size Compression (Power)' }).on('change', (ev: any) => {
    opts.onSizePowerChanged(ev.value);
  });
  cineFolder.addBinding(opts.cineParams, 'baseSizeMultiplier', { min: 180, max: 360, step: 1, label: 'Base Size Multiplier' }).on('change', () => {
    opts.onBaseSizeChanged();
  });
  cineFolder.addBinding(opts.cineParams, 'sunSizeScale', { min: 0.5, max: 20, step: 0.1, label: 'sun size scale' }).on('change', (ev: any) => {
    opts.onSunScaleChanged(ev.value);
  });
  cineFolder.addBinding(opts.cineParams, 'trail', { label: 'orbit trail' }).on('change', (ev: any) => {
    opts.onTrailToggle(Boolean(ev.value));
  });
  cineFolder.addBinding(opts.cineParams, 'trailLength', { min: 64, max: 2048, step: 16, label: 'Trail Length' }).on('change', (ev: any) => {
    opts.onTrailLengthChanged(ev.value);
  });

  timeFolder.addBinding(opts.timeParams, 'orbitSpeedBoost', { min: 0.001, max: 30, step: 0.001, label: 'Orbit Speed Boost' }).on('change', () => {
    opts.onOrbitSpeedChanged();
  });
  timeFolder.addBinding(opts.timeParams, 'orbitSpeedContrast', { min: 0.2, max: 1.2, step: 0.01, label: 'Orbit Speed Contrast' }).on('change', () => {
    opts.onOrbitContrastChanged();
  });
  timeFolder.addBinding(opts.timeParams, 'rotationSpeedBoost', { min: 0.2, max: 30, step: 0.1, label: 'rotation speed boost' }).on('change', (ev: any) => {
    opts.onRotationSpeedChanged(ev.value);
  });
  timeFolder.addBinding(opts.timeParams, 'orbitVisibilityBoost', { min: 1, max: 30, step: 0.2, label: 'Orbit Visibility Boost' });

  cineFolder.addBinding(opts.trailParams, 'trailCurvature', { min: 0, max: 1, step: 0.01, label: 'Trail Curvature' });
  timeFolder.addBinding(opts.trailParams, 'trailSunWeight', { min: 0.02, max: 0.3, step: 0.01, label: 'trail sun weight' });
  timeFolder.addBinding(opts.trailParams, 'trailOrbitBoost', { min: 1, max: 2.5, step: 0.05, label: 'trail orbit boost' });
  cineFolder.addBinding(opts.trailParams, 'perspectiveContrast', { min: 0.8, max: 1.8, step: 0.05, label: 'perspective contrast' });
  cineFolder.addBinding(opts.trailParams, 'perspectiveBaseScale', { min: 0.5, max: 2, step: 0.02, label: 'perspective base' });

  galacticFolder.addBinding(opts.galacticParams, 'enabled', { label: 'galactic orbit' }).on('change', (ev: any) => {
    opts.onGalacticEnabled(Boolean(ev.value));
  });
  galacticFolder.addBinding(opts.galacticParams, 'speedScale', { min: 0, max: 100, step: 0.1, label: 'Galactic Drift Strength' }).on('change', (ev: any) => {
    opts.onGalacticSpeed(ev.value);
  });
  galacticFolder.addBinding(opts.galacticParams, 'radiusScale', { min: 1, max: 120, step: 0.1, label: 'galactic radius' }).on('change', (ev: any) => {
    opts.onGalacticRadius(ev.value);
  });
  galacticFolder.addBinding(opts.galacticParams, 'tiltDeg', { min: -45, max: 45, step: 1, label: 'galactic tilt (deg)' }).on('change', (ev: any) => {
    opts.onGalacticTilt(ev.value);
  });

  motionFolder.addBinding(opts.cameraParams, 'lockSunCenter', { label: 'lock sun center' });
  motionFolder.addBinding(opts.frameParams, 'modeLabel', { readonly: true, label: 'render frame' });

  const toggleFrameBtn = (motionFolder as any).addButton({ title: 'Toggle Galactic Frame' });
  toggleFrameBtn.on('click', () => opts.onToggleFrame());

  if (opts.hideAdvanced) {
    const hide = (folder: any) => {
      const el = folder?.element as HTMLElement | undefined;
      if (el) el.style.display = 'none';
    };
    hide(motionFolder);
    hide(cineFolder);
    hide(timeFolder);
    hide(galacticFolder);
  }

  return { monitor, motionFolder, cineFolder, timeFolder, galacticFolder };
}
