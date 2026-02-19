export type SpeedPreset = {
  label: string;
  value: number;
  symbol: 'UL' | 'L' | 'M' | 'H' | 'UH';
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
  }
  @keyframes solbitBrandShine {
    from { background-position: -180% 50%; }
    to { background-position: 240% 50%; }
  }
  .solbit-brand-shine {
    animation: solbitBrandShine 1.8s ease-out 1;
  }`;
  document.head.appendChild(style);

  const panel = document.createElement('div');
  panel.style.display = 'none';

  const fpsBadge = document.createElement('div');
  fpsBadge.style.position = 'fixed';
  fpsBadge.style.right = '12px';
  fpsBadge.style.top = '10px';
  fpsBadge.style.transform = 'none';
  fpsBadge.style.zIndex = '40';
  fpsBadge.style.color = 'rgba(225, 236, 255, 0.95)';
  fpsBadge.style.font = '700 12px/1 "Roboto Mono", "Roboto", monospace';
  fpsBadge.style.textAlign = 'right';
  fpsBadge.style.userSelect = 'none';
  fpsBadge.style.pointerEvents = 'none';
  fpsBadge.textContent = '0';
  opts.root.appendChild(fpsBadge);

  const simClockBadge = document.createElement('div');
  simClockBadge.style.position = 'fixed';
  simClockBadge.style.zIndex = '40';
  simClockBadge.style.color = 'rgba(208, 226, 255, 0.94)';
  simClockBadge.style.font = '600 10px/1 "Roboto Mono", "Roboto", monospace';
  simClockBadge.style.userSelect = 'none';
  simClockBadge.style.pointerEvents = 'none';
  simClockBadge.textContent = '';
  const applySimClockLayout = () => {
    const mobile = typeof window !== 'undefined' && window.matchMedia('(max-width: 900px)').matches;
    if (mobile) {
      simClockBadge.style.left = '10px';
      simClockBadge.style.top = '10px';
      simClockBadge.style.bottom = 'auto';
      simClockBadge.style.right = 'auto';
      simClockBadge.style.transform = 'none';
      simClockBadge.style.textAlign = 'left';
      simClockBadge.style.font = '600 9px/1 "Roboto Mono", "Roboto", monospace';
      return;
    }
    simClockBadge.style.left = '50%';
    simClockBadge.style.bottom = '30px';
    simClockBadge.style.top = 'auto';
    simClockBadge.style.right = 'auto';
    simClockBadge.style.transform = 'translateX(-50%)';
    simClockBadge.style.textAlign = 'center';
    simClockBadge.style.font = '600 10px/1 "Roboto Mono", "Roboto", monospace';
  };
  applySimClockLayout();
  if (typeof window !== 'undefined') {
    window.addEventListener('resize', applySimClockLayout);
  }
  opts.root.appendChild(simClockBadge);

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
  logo.style.font = '700 24px/1 "Roboto Condensed", "Roboto", sans-serif';
  logo.style.background = 'rgba(255, 166, 61, 0.18)';
  logo.style.backdropFilter = 'blur(2px)';
  logo.style.boxShadow = '0 0 14px rgba(255, 163, 71, 0.28)';
  logo.style.userSelect = 'none';
  logo.style.animation = 'solbitLogoSpin 14s linear infinite';
  logo.style.justifySelf = 'end';
  logo.textContent = 'O';
  logo.style.cursor = 'pointer';
  const onLogoClick = (ev: MouseEvent) => {
    ev.stopPropagation();
    opts.onFit();
  };
  logo.addEventListener('click', onLogoClick);

  const speedRow = document.createElement('div');
  speedRow.style.display = 'flex';
  speedRow.style.alignItems = 'center';
  speedRow.style.justifyContent = 'flex-end';
  speedRow.style.gap = '8px';
  const speedLabel = document.createElement('div');
  speedLabel.textContent = 'SPEED';
  speedLabel.style.color = 'rgba(195, 220, 250, 0.92)';
  speedLabel.style.font = '700 10px/1 "Roboto Mono", "Roboto", monospace';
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
  speedBtn.style.font = '800 12px/1 "Roboto Condensed", "Roboto", sans-serif';
  speedBtn.style.cursor = 'pointer';
  speedBtn.textContent = 'L';
  let speedOverrideLabel: string | null = null;

  const applySpeedButtonVisual = (symbol: string) => {
    speedBtn.style.borderColor =
      symbol === 'ESC'
        ? 'rgba(255, 208, 120, 0.82)'
        : symbol === 'UH'
        ? 'rgba(255, 94, 156, 0.82)'
        : symbol === 'H'
        ? 'rgba(255, 128, 128, 0.75)'
        : symbol === 'M'
          ? 'rgba(255, 214, 122, 0.75)'
          : symbol === 'L'
            ? 'rgba(88, 191, 255, 0.6)'
            : 'rgba(160, 200, 255, 0.65)';
    speedBtn.style.background =
      symbol === 'ESC'
        ? 'rgba(98, 66, 18, 0.9)'
        : symbol === 'UH'
        ? 'rgba(120, 18, 78, 0.88)'
        : symbol === 'H'
        ? 'rgba(106, 20, 20, 0.84)'
        : symbol === 'M'
          ? 'rgba(110, 78, 18, 0.84)'
          : symbol === 'L'
            ? 'rgba(17, 60, 84, 0.82)'
            : 'rgba(14, 36, 74, 0.84)';
    speedBtn.style.color =
      symbol === 'ESC'
        ? '#ffe5b4'
        : symbol === 'UH'
          ? '#ffd2ef'
          : symbol === 'H'
            ? '#ffd1d1'
            : symbol === 'M'
              ? '#ffeab8'
              : '#b7e7ff';
  };
  const onSpeedClick = (ev: MouseEvent) => {
    ev.stopPropagation();
    opts.onToggleSpeed();
  };
  speedBtn.addEventListener('click', onSpeedClick);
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
  modeLabel.style.font = '700 10px/1 "Roboto Mono", "Roboto", monospace';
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
  modeBtn.style.font = '800 14px/1 "Roboto Condensed", "Roboto", sans-serif';
  modeBtn.style.cursor = 'pointer';
  modeBtn.textContent = 'C';
  const onModeClick = (ev: MouseEvent) => {
    ev.stopPropagation();
    opts.onToggleMode();
  };
  modeBtn.addEventListener('click', onModeClick);
  modeRow.appendChild(modeLabel);
  modeRow.appendChild(modeBtn);

  const demoRow = document.createElement('div');
  demoRow.style.display = opts.onDemoAction ? 'flex' : 'none';
  demoRow.style.alignItems = 'center';
  demoRow.style.justifyContent = 'flex-end';
  demoRow.style.gap = '8px';
  const demoLabel = document.createElement('div');
  demoLabel.textContent = 'DEMO';
  demoLabel.style.color = 'rgba(205, 232, 255, 0.95)';
  demoLabel.style.font = '700 10px/1 "Roboto Mono", "Roboto", monospace';
  demoLabel.style.letterSpacing = '0.06em';
  const demoBtn = document.createElement('button');
  demoBtn.title = 'Run Cinematic Demo';
  demoBtn.setAttribute('aria-label', 'Run Cinematic Demo');
  demoBtn.style.width = '44px';
  demoBtn.style.height = '44px';
  demoBtn.style.border = '1px solid rgba(152, 213, 255, 0.68)';
  demoBtn.style.borderRadius = '999px';
  demoBtn.style.background = 'rgba(22, 57, 89, 0.86)';
  demoBtn.style.color = '#d8efff';
  demoBtn.style.font = '800 12px/1 "Roboto Condensed", "Roboto", sans-serif';
  demoBtn.style.cursor = 'pointer';
  demoBtn.textContent = 'D';
  const onDemoClick = (ev: MouseEvent) => {
    ev.stopPropagation();
    opts.onDemoAction?.();
  };
  demoBtn.addEventListener('click', onDemoClick);
  demoRow.appendChild(demoLabel);
  demoRow.appendChild(demoBtn);

  const brandRow = document.createElement('div');
  brandRow.style.display = 'flex';
  brandRow.style.alignItems = 'center';
  brandRow.style.justifyContent = 'flex-end';
  brandRow.style.gap = '8px';
  const brandText = document.createElement('div');
  brandText.style.display = 'inline-flex';
  brandText.style.alignItems = 'baseline';
  brandText.style.gap = '6px';
  brandText.style.letterSpacing = '0.02em';
  brandText.style.userSelect = 'none';
  brandText.style.pointerEvents = 'none';
  const brandWord = document.createElement('span');
  brandWord.textContent = 'SOLBIT';
  brandWord.style.color = 'transparent';
  brandWord.style.background =
    'linear-gradient(110deg, rgba(255,205,145,0.92) 0%, rgba(255,235,200,0.98) 18%, rgba(255,205,145,0.92) 34%, rgba(255,205,145,0.92) 100%)';
  brandWord.style.backgroundSize = '220% 100%';
  brandWord.style.backgroundPosition = '0% 50%';
  (brandWord.style as any).webkitBackgroundClip = 'text';
  brandWord.style.backgroundClip = 'text';
  brandWord.style.font = '700 15px/1 "Roboto Mono", "Roboto", monospace';
  const brandVersion = document.createElement('span');
  brandVersion.textContent = `v${typeof __SOLBIT_ROOT_VERSION__ === 'string' ? __SOLBIT_ROOT_VERSION__ : '0.0.0'}`;
  brandVersion.style.color = 'rgba(255, 205, 145, 0.92)';
  brandVersion.style.font = '700 10px/1 "Roboto Mono", "Roboto", monospace';
  brandVersion.style.letterSpacing = '0.06em';
  brandText.appendChild(brandWord);
  brandText.appendChild(brandVersion);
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
      modeBtn.textContent = isGalactic ? 'G' : 'C';
      modeBtn.style.borderColor = isGalactic ? 'rgba(125, 233, 188, 0.7)' : 'rgba(255, 187, 114, 0.65)';
      modeBtn.style.background = isGalactic ? 'rgba(12, 82, 58, 0.84)' : 'rgba(87, 44, 17, 0.84)';
      modeBtn.style.color = isGalactic ? '#c7ffe7' : '#ffd9b5';
    },
    setRenderer(kind: string) {
      void kind;
    },
    setSpeed(preset: SpeedPreset) {
      const symbol = preset.symbol ?? 'L';
      speedBtn.textContent = speedOverrideLabel ?? symbol;
      applySpeedButtonVisual(speedOverrideLabel ?? symbol);
    },
    setSpeedOverride(label: string | null) {
      speedOverrideLabel = label && label.trim() ? label.trim().toUpperCase() : null;
      speedBtn.textContent = speedOverrideLabel ?? speedBtn.textContent;
      applySpeedButtonVisual(speedOverrideLabel ?? speedBtn.textContent);
    },
    setFps(value: number) {
      fpsBadge.textContent = `${Math.max(0, Math.floor(value || 0))}`;
    },
    setSimClock(text: string) {
      simClockBadge.textContent = text;
    },
    triggerBrandShine() {
      brandWord.classList.remove('solbit-brand-shine');
      void brandWord.offsetWidth;
      brandWord.classList.add('solbit-brand-shine');
    },
    setDemoCounter(value: number | null) {
      void value;
    },
    setCameraView(text: string) {
      void text;
    },
    setUiVisible(visible: boolean) {
      panel.style.display = 'none';
      if (visible) {
        bottomStack.style.display = 'grid';
        speedRow.style.display = 'flex';
        modeRow.style.display = 'flex';
        demoRow.style.display = opts.onDemoAction ? 'flex' : 'none';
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
    dispose() {
      if (typeof window !== 'undefined') {
        window.removeEventListener('resize', applySimClockLayout);
      }
      logo.removeEventListener('click', onLogoClick);
      speedBtn.removeEventListener('click', onSpeedClick);
      modeBtn.removeEventListener('click', onModeClick);
      demoBtn.removeEventListener('click', onDemoClick);
      bottomStack.remove();
      simClockBadge.remove();
      fpsBadge.remove();
      panel.remove();
      style.remove();
    },
  };
}
