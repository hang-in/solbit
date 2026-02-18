export function createModeBadge(root: HTMLElement) {
  const badge = document.createElement('div');
  badge.style.position = 'fixed';
  badge.style.right = '12px';
  badge.style.bottom = '12px';
  badge.style.zIndex = '45';
  badge.style.padding = '8px 10px';
  badge.style.background = 'rgba(0,0,0,0.68)';
  badge.style.border = '1px solid rgba(255,255,255,0.24)';
  badge.style.borderRadius = '8px';
  badge.style.color = '#f2f5f7';
  badge.style.font = '12px/1.4 "Roboto Mono", "Roboto", monospace';
  badge.style.pointerEvents = 'none';
  badge.style.whiteSpace = 'pre';
  root.appendChild(badge);

  return {
    render(mode: string, galacticEnabled: boolean) {
      badge.textContent = `Mode: ${mode}\nGalactic: ${galacticEnabled ? 'on' : 'off'}`;
    }
  };
}

