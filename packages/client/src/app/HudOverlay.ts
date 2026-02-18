export type SpeedPreset = {
  label: string;
  value: number;
  symbol: 'UL' | 'L' | 'M' | 'H';
};

export function createHudOverlay(opts: {
  root: HTMLElement;
  onToggleSpeed: () => void;
  onToggleMode: () => void;
  onFit: () => void;
  onDemoAction?: () => void;
}) {
  const style = document.createElement('style');
  style.textContent = `
  @keyframes solbitLogoSpin {
    from { transform: rotate(0deg); }
    to { transform: rotate(-360deg); }
  }`;
  document.head.appendChild(style);

  const panel = document.createElement('div');
  panel.style.position = 'fixed';
  panel.style.right = '12px';
  panel.style.top = '10px';
  panel.style.zIndex = '40';
  panel.style.display = 'block';
  panel.style.gap = '0';
  panel.style.minWidth = '0';
  panel.style.padding = '0';
  panel.style.borderRadius = '0';
  panel.style.border = 'none';
  panel.style.background = 'transparent';
  panel.style.backdropFilter = 'none';

  const rendererLine = document.createElement('div');
  rendererLine.style.color = '#9cc9ff';
  rendererLine.style.font = '600 11px/1 ui-monospace, SFMono-Regular, Menlo, monospace';
  rendererLine.style.textAlign = 'right';
  rendererLine.textContent = 'WebGPU';
  const frameLine = document.createElement('div');
  frameLine.style.marginTop = '3px';
  frameLine.style.color = 'rgba(205, 223, 255, 0.9)';
  frameLine.style.font = '600 10px/1 ui-monospace, SFMono-Regular, Menlo, monospace';
  frameLine.style.textAlign = 'right';
  frameLine.textContent = 'Classic';

  panel.appendChild(rendererLine);
  panel.appendChild(frameLine);
  opts.root.appendChild(panel);

  const fpsBadge = document.createElement('div');
  fpsBadge.style.position = 'fixed';
  fpsBadge.style.left = '50%';
  fpsBadge.style.top = '10px';
  fpsBadge.style.transform = 'translateX(-50%)';
  fpsBadge.style.zIndex = '40';
  fpsBadge.style.color = 'rgba(225, 236, 255, 0.95)';
  fpsBadge.style.font = '700 12px/1 ui-monospace, SFMono-Regular, Menlo, monospace';
  fpsBadge.style.userSelect = 'none';
  fpsBadge.style.pointerEvents = 'none';
  fpsBadge.textContent = 'FPS 0';
  opts.root.appendChild(fpsBadge);

  const demoCounterBadge = document.createElement('div');
  demoCounterBadge.style.position = 'fixed';
  demoCounterBadge.style.left = '50%';
  demoCounterBadge.style.top = '30px';
  demoCounterBadge.style.transform = 'translateX(-50%)';
  demoCounterBadge.style.zIndex = '40';
  demoCounterBadge.style.color = 'rgba(205, 245, 225, 0.96)';
  demoCounterBadge.style.font = '800 12px/1 ui-monospace, SFMono-Regular, Menlo, monospace';
  demoCounterBadge.style.userSelect = 'none';
  demoCounterBadge.style.pointerEvents = 'none';
  demoCounterBadge.style.display = 'none';
  demoCounterBadge.textContent = 'DEMO 3';
  opts.root.appendChild(demoCounterBadge);

  const bottomStack = document.createElement('div');
  bottomStack.style.position = 'fixed';
  bottomStack.style.right = '14px';
  bottomStack.style.bottom = '14px';
  bottomStack.style.display = 'grid';
  bottomStack.style.justifyItems = 'end';
  bottomStack.style.gap = '8px';
  bottomStack.style.zIndex = '40';

  const logo = document.createElement('div');
  logo.title = 'Fit Solar System';
  logo.style.width = '44px';
  logo.style.height = '44px';
  logo.style.border = '1px solid rgba(255, 200, 120, 0.7)';
  logo.style.borderRadius = '999px';
  logo.style.display = 'grid';
  logo.style.placeItems = 'center';
  logo.style.color = '#ffc36b';
  logo.style.font = '700 24px/1 ui-sans-serif, system-ui, -apple-system, Segoe UI, sans-serif';
  logo.style.background = 'rgba(255, 166, 61, 0.18)';
  logo.style.backdropFilter = 'blur(2px)';
  logo.style.boxShadow = '0 0 14px rgba(255, 163, 71, 0.28)';
  logo.style.userSelect = 'none';
  logo.style.animation = 'solbitLogoSpin 14s linear infinite';
  logo.style.justifySelf = 'end';
  logo.textContent = 'O';
  logo.style.cursor = 'pointer';
  logo.addEventListener('click', (ev) => {
    ev.stopPropagation();
    opts.onFit();
  });

  const speedRow = document.createElement('div');
  speedRow.style.display = 'flex';
  speedRow.style.alignItems = 'center';
  speedRow.style.justifyContent = 'flex-end';
  speedRow.style.gap = '8px';
  const speedLabel = document.createElement('div');
  speedLabel.textContent = 'SPEED';
  speedLabel.style.color = 'rgba(195, 220, 250, 0.92)';
  speedLabel.style.font = '700 10px/1 ui-monospace, SFMono-Regular, Menlo, monospace';
  speedLabel.style.letterSpacing = '0.06em';

  const speedBtn = document.createElement('button');
  speedBtn.title = 'Toggle Speed';
  speedBtn.setAttribute('aria-label', 'Toggle Speed');
  speedBtn.style.width = '44px';
  speedBtn.style.height = '44px';
  speedBtn.style.border = '1px solid rgba(88, 191, 255, 0.6)';
  speedBtn.style.borderRadius = '999px';
  speedBtn.style.background = 'rgba(17, 60, 84, 0.82)';
  speedBtn.style.color = '#b7e7ff';
  speedBtn.style.font = '800 12px/1 ui-sans-serif, system-ui, -apple-system, Segoe UI, sans-serif';
  speedBtn.style.cursor = 'pointer';
  speedBtn.textContent = 'L';
  speedBtn.addEventListener('click', (ev) => {
    ev.stopPropagation();
    opts.onToggleSpeed();
  });
  speedRow.appendChild(speedLabel);
  speedRow.appendChild(speedBtn);

  const modeRow = document.createElement('div');
  modeRow.style.display = 'flex';
  modeRow.style.alignItems = 'center';
  modeRow.style.justifyContent = 'flex-end';
  modeRow.style.gap = '8px';
  const modeLabel = document.createElement('div');
  modeLabel.textContent = 'MODE';
  modeLabel.style.color = 'rgba(255, 215, 180, 0.95)';
  modeLabel.style.font = '700 10px/1 ui-monospace, SFMono-Regular, Menlo, monospace';
  modeLabel.style.letterSpacing = '0.06em';

  const modeBtn = document.createElement('button');
  modeBtn.title = 'Toggle Frame Mode';
  modeBtn.setAttribute('aria-label', 'Toggle Frame Mode');
  modeBtn.style.width = '44px';
  modeBtn.style.height = '44px';
  modeBtn.style.border = '1px solid rgba(255, 187, 114, 0.65)';
  modeBtn.style.borderRadius = '999px';
  modeBtn.style.background = 'rgba(87, 44, 17, 0.84)';
  modeBtn.style.color = '#ffd9b5';
  modeBtn.style.font = '800 14px/1 ui-sans-serif, system-ui, -apple-system, Segoe UI, sans-serif';
  modeBtn.style.cursor = 'pointer';
  modeBtn.textContent = 'C';
  modeBtn.addEventListener('click', (ev) => {
    ev.stopPropagation();
    opts.onToggleMode();
  });
  modeRow.appendChild(modeLabel);
  modeRow.appendChild(modeBtn);

  const demoRow = document.createElement('div');
  demoRow.style.display = 'flex';
  demoRow.style.alignItems = 'center';
  demoRow.style.justifyContent = 'flex-end';
  demoRow.style.gap = '8px';
  const demoLabel = document.createElement('div');
  demoLabel.textContent = 'DEMO';
  demoLabel.style.color = 'rgba(190, 255, 210, 0.95)';
  demoLabel.style.font = '700 10px/1 ui-monospace, SFMono-Regular, Menlo, monospace';
  demoLabel.style.letterSpacing = '0.06em';

  const demoBtn = document.createElement('button');
  demoBtn.title = 'Run Demo Camera';
  demoBtn.setAttribute('aria-label', 'Run Demo Camera');
  demoBtn.style.width = '44px';
  demoBtn.style.height = '44px';
  demoBtn.style.border = '1px solid rgba(141, 255, 181, 0.65)';
  demoBtn.style.borderRadius = '999px';
  demoBtn.style.background = 'rgba(16, 84, 43, 0.84)';
  demoBtn.style.color = '#ccffde';
  demoBtn.style.font = '900 13px/1 ui-sans-serif, system-ui, -apple-system, Segoe UI, sans-serif';
  demoBtn.style.cursor = 'pointer';
  demoBtn.textContent = '▶';
  demoBtn.addEventListener('click', (ev) => {
    ev.stopPropagation();
    opts.onDemoAction?.();
  });
  demoRow.appendChild(demoLabel);
  demoRow.appendChild(demoBtn);
  const brandRow = document.createElement('div');
  brandRow.style.display = 'flex';
  brandRow.style.alignItems = 'center';
  brandRow.style.justifyContent = 'flex-end';
  brandRow.style.gap = '8px';
  const brandText = document.createElement('div');
  brandText.textContent = `SOLBIT v${typeof __SOLBIT_ROOT_VERSION__ === 'string' ? __SOLBIT_ROOT_VERSION__ : '0.0.0'} beta`;
  brandText.style.color = 'rgba(255, 205, 145, 0.92)';
  brandText.style.font = '700 11px/1 ui-monospace, SFMono-Regular, Menlo, monospace';
  brandText.style.letterSpacing = '0.02em';
  brandText.style.userSelect = 'none';
  brandText.style.pointerEvents = 'none';
  brandRow.appendChild(brandText);
  brandRow.appendChild(logo);

  bottomStack.appendChild(speedRow);
  bottomStack.appendChild(modeRow);
  bottomStack.appendChild(demoRow);
  bottomStack.appendChild(brandRow);
  opts.root.appendChild(bottomStack);

  return {
    setFrame(mode: 'cinematic' | 'galactic') {
      const isGalactic = mode === 'galactic';
      frameLine.textContent = isGalactic ? 'Galactic' : 'Classic';
      modeBtn.textContent = isGalactic ? 'G' : 'C';
      modeBtn.style.borderColor = isGalactic ? 'rgba(125, 233, 188, 0.7)' : 'rgba(255, 187, 114, 0.65)';
      modeBtn.style.background = isGalactic ? 'rgba(12, 82, 58, 0.84)' : 'rgba(87, 44, 17, 0.84)';
      modeBtn.style.color = isGalactic ? '#c7ffe7' : '#ffd9b5';
    },
    setRenderer(kind: string) {
      const k = kind.toLowerCase();
      rendererLine.textContent = k === 'webgl' ? 'WebGL' : 'WebGPU';
    },
    setSpeed(preset: SpeedPreset) {
      const symbol = preset.symbol ?? 'L';
      speedBtn.textContent = symbol;
      speedBtn.style.borderColor =
        symbol === 'H'
          ? 'rgba(255, 128, 128, 0.75)'
          : symbol === 'M'
            ? 'rgba(255, 214, 122, 0.75)'
            : symbol === 'L'
              ? 'rgba(88, 191, 255, 0.6)'
              : 'rgba(160, 200, 255, 0.65)';
      speedBtn.style.background =
        symbol === 'H'
          ? 'rgba(106, 20, 20, 0.84)'
          : symbol === 'M'
            ? 'rgba(110, 78, 18, 0.84)'
            : symbol === 'L'
              ? 'rgba(17, 60, 84, 0.82)'
              : 'rgba(14, 36, 74, 0.84)';
      speedBtn.style.color =
        symbol === 'H' ? '#ffd1d1' : symbol === 'M' ? '#ffeab8' : '#b7e7ff';
    },
    setFps(value: number) {
      fpsBadge.textContent = `FPS ${Math.max(0, Math.floor(value || 0))}`;
    },
    setDemoCounter(value: number | null) {
      if (value === null || !Number.isFinite(value)) {
        demoCounterBadge.style.display = 'none';
        return;
      }
      demoCounterBadge.style.display = 'block';
      demoCounterBadge.textContent = `DEMO ${Math.floor(value)}`;
    },
    setUiVisible(visible: boolean) {
      panel.style.display = visible ? 'block' : 'none';
      if (visible) {
        bottomStack.style.display = 'grid';
        speedRow.style.display = 'flex';
        modeRow.style.display = 'flex';
        demoRow.style.display = 'flex';
        brandRow.style.display = 'flex';
      } else {
        // Keep branding visible during landing, hide control buttons only.
        bottomStack.style.display = 'grid';
        speedRow.style.display = 'none';
        modeRow.style.display = 'none';
        demoRow.style.display = 'none';
        brandRow.style.display = 'flex';
      }
    },
  };
}
