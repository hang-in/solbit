export function setupSpaceBackgroundGui(opts: {
  pane: any;
  spaceBackground: {
    getParams: () => any;
    setParams: (patch: Record<string, any>) => void;
    getRenderMode: () => 'fallback' | 'backgroundNode' | 'dome';
    setRenderMode: (mode: 'fallback' | 'backgroundNode' | 'dome') => void;
    getLayerView: () => 'final' | 'stars' | 'milkyWay' | 'nebula' | 'base';
    setLayerView: (layer: 'final' | 'stars' | 'milkyWay' | 'nebula' | 'base') => void;
  };
}) {
  const params = { ...opts.spaceBackground.getParams() };
  const debugView = {
    renderMode: opts.spaceBackground.getRenderMode(),
    layerView: opts.spaceBackground.getLayerView(),
  };

  const folder = (opts.pane as any).addFolder({
    title: 'Space Background',
    expanded: false,
  }) as any;

  const intens = folder.addFolder({ title: 'Intensity', expanded: false }) as any;
  intens
    .addBinding(params, 'starsEnabled', { label: 'stars on' })
    .on('change', (ev: any) => opts.spaceBackground.setParams({ starsEnabled: !!ev.value }));
  intens
    .addBinding(params, 'starsBackEnabled', { label: 'stars back' })
    .on('change', (ev: any) => opts.spaceBackground.setParams({ starsBackEnabled: !!ev.value }));
  intens
    .addBinding(params, 'starsFrontEnabled', { label: 'stars front' })
    .on('change', (ev: any) => opts.spaceBackground.setParams({ starsFrontEnabled: !!ev.value }));
  intens
    .addBinding(params, 'starsBackCount', { min: 0, max: 6000, step: 10, label: 'back count' })
    .on('change', (ev: any) => opts.spaceBackground.setParams({ starsBackCount: ev.value }));
  intens
    .addBinding(params, 'starsFrontCount', { min: 0, max: 2000, step: 10, label: 'front count' })
    .on('change', (ev: any) => opts.spaceBackground.setParams({ starsFrontCount: ev.value }));
  intens
    .addBinding(params, 'starsIntensity', { min: 0, max: 5, step: 0.01, label: 'stars' })
    .on('change', (ev: any) => opts.spaceBackground.setParams({ starsIntensity: ev.value }));
  intens
    .addBinding(params, 'starsThreshold', { min: 0.8, max: 0.9999, step: 0.0001, label: 'stars th' })
    .on('change', (ev: any) => opts.spaceBackground.setParams({ starsThreshold: ev.value }));
  intens
    .addBinding(params, 'nebulaIntensity', { min: 0, max: 5, step: 0.01, label: 'nebula' })
    .on('change', (ev: any) => opts.spaceBackground.setParams({ nebulaIntensity: ev.value }));
  intens
    .addBinding(params, 'starTwinkleSpeed', { min: 0, max: 6, step: 0.01, label: 'twinkle' })
    .on('change', (ev: any) => opts.spaceBackground.setParams({ starTwinkleSpeed: ev.value }));
  intens
    .addBinding(params, 'starSizeMin', { min: 0.02, max: 1.5, step: 0.01, label: 'star min' })
    .on('change', (ev: any) => opts.spaceBackground.setParams({ starSizeMin: ev.value }));
  intens
    .addBinding(params, 'starSizeMax', { min: 0.02, max: 2.5, step: 0.01, label: 'star max' })
    .on('change', (ev: any) => opts.spaceBackground.setParams({ starSizeMax: ev.value }));

  const colors = folder.addFolder({ title: 'Color', expanded: false }) as any;
  colors
    .addBinding(params, 'nebulaColor', { view: 'color', label: 'nebula' })
    .on('change', (ev: any) => opts.spaceBackground.setParams({ nebulaColor: ev.value }));
  colors
    .addBinding(params, 'starColorCool', { view: 'color', label: 'star cool' })
    .on('change', (ev: any) => opts.spaceBackground.setParams({ starColorCool: ev.value }));
  colors
    .addBinding(params, 'starColorMid', { view: 'color', label: 'star mid' })
    .on('change', (ev: any) => opts.spaceBackground.setParams({ starColorMid: ev.value }));
  colors
    .addBinding(params, 'starColorWarm', { view: 'color', label: 'star warm' })
    .on('change', (ev: any) => opts.spaceBackground.setParams({ starColorWarm: ev.value }));
  colors
    .addBinding(params, 'baseTopColor', { view: 'color', label: 'base top' })
    .on('change', (ev: any) => opts.spaceBackground.setParams({ baseTopColor: ev.value }));
  colors
    .addBinding(params, 'baseMidColor', { view: 'color', label: 'base mid' })
    .on('change', (ev: any) => opts.spaceBackground.setParams({ baseMidColor: ev.value }));
  colors
    .addBinding(params, 'baseBottomColor', { view: 'color', label: 'base bottom' })
    .on('change', (ev: any) => opts.spaceBackground.setParams({ baseBottomColor: ev.value }));

  const view = folder.addFolder({ title: 'View', expanded: false }) as any;
  view
    .addBinding(debugView, 'renderMode', {
      label: 'render',
      options: {
        fallback: 'fallback',
        backgroundNode: 'backgroundNode',
        dome: 'dome',
      },
    })
    .on('change', (ev: any) => opts.spaceBackground.setRenderMode(ev.value));
  view
    .addBinding(debugView, 'layerView', {
      label: 'layer',
      options: {
        final: 'final',
        stars: 'stars',
        nebula: 'nebula',
        base: 'base',
      },
    })
    .on('change', (ev: any) => opts.spaceBackground.setLayerView(ev.value));

  const debug = folder.addFolder({ title: 'Debug', expanded: false }) as any;
  debug.addButton({ title: 'Force Visible' }).on('click', () => {
    (globalThis as any).__SOLBIT_SPACE_BG__?.forceVisible?.();
  });

  return { params };
}
