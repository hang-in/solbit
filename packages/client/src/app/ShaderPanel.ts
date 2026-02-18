export function createShaderPanel(root: HTMLElement) {
  const panel = document.createElement('div');
  panel.style.position = 'fixed';
  panel.style.left = '12px';
  panel.style.top = '12px';
  panel.style.zIndex = '40';
  panel.style.padding = '10px 12px';
  panel.style.minWidth = '260px';
  panel.style.background = 'rgba(0,0,0,0.62)';
  panel.style.border = '1px solid rgba(255,255,255,0.2)';
  panel.style.borderRadius = '8px';
  panel.style.color = '#f2f5f7';
  panel.style.font = '12px/1.45 "Roboto Mono", "Roboto", monospace';
  panel.style.pointerEvents = 'none';
  panel.style.whiteSpace = 'pre-wrap';
  panel.style.display = 'none';
  root.appendChild(panel);

  return {
    render(lines: string[]) {
      if (lines.length === 0) {
        panel.style.display = 'none';
        panel.textContent = '';
        return;
      }
      panel.style.display = 'block';
      panel.textContent = lines.join('\n');
    }
  };
}
