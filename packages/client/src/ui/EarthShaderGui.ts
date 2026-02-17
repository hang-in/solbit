export function setupEarthShaderGui(opts: {
  pane: any;
  getPlanets: () => Map<string, any>;
}) {
  const params = {
    oceanBoost: 1.0,
    oceanTint: 0x4aa0ff,
    oceanDeep: 0x113a8b,
    bumpStrength: 0.36,
    bumpFreq: 36,
    debugBump: false
  };

  const apply = (patch: Record<string, any>) => {
    const earth = opts.getPlanets().get('Earth') as any;
    earth?.setEarthShaderParams?.(patch);
  };

  const folder = (opts.pane as any).addFolder({
    title: 'earth shader',
    expanded: false
  }) as any;

  folder
    .addBinding(params, 'oceanBoost', { min: 0, max: 2.0, step: 0.01, label: 'ocean' })
    .on('change', (ev: any) => apply({ oceanBoost: ev.value }));
  folder
    .addBinding(params, 'oceanTint', { view: 'color', label: 'ocean tint' })
    .on('change', (ev: any) => apply({ oceanTint: ev.value }));
  folder
    .addBinding(params, 'oceanDeep', { view: 'color', label: 'ocean deep' })
    .on('change', (ev: any) => apply({ oceanDeep: ev.value }));
  folder
    .addBinding(params, 'bumpStrength', { min: 0, max: 2.0, step: 0.01, label: 'bump str' })
    .on('change', (ev: any) => apply({ bumpStrength: ev.value }));
  folder
    .addBinding(params, 'bumpFreq', { min: 1, max: 120, step: 1, label: 'bump freq' })
    .on('change', (ev: any) => apply({ bumpFreq: ev.value }));
  folder
    .addBinding(params, 'debugBump', { label: 'debug bump' })
    .on('change', (ev: any) => apply({ debugBump: ev.value }));

  return { params };
}
