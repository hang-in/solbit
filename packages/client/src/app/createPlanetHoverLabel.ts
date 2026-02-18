type ProjectablePoint = {
  clone: () => { project: (camera: any) => { x: number; y: number } };
};

export function createPlanetHoverLabel(opts: {
  root: HTMLElement;
  engine: { getCamera: () => any };
  hideDelayMs?: number;
}) {
  const { root, engine, hideDelayMs = 2000 } = opts;
  const label = document.createElement("div");
  label.style.position = "fixed";
  label.style.left = "0px";
  label.style.top = "0px";
  label.style.transform = "translate(-50%, -120%)";
  label.style.zIndex = "42";
  label.style.padding = "6px 10px";
  label.style.borderRadius = "8px";
  label.style.border = "none";
  label.style.background = "rgba(12, 24, 40, 0.72)";
  label.style.color = "rgba(224, 239, 255, 0.96)";
  label.style.font = "700 12px/1 ui-monospace, SFMono-Regular, Menlo, monospace";
  label.style.letterSpacing = "0.04em";
  label.style.pointerEvents = "none";
  label.style.opacity = "0";
  label.style.transition = "opacity 260ms ease";
  label.textContent = "";
  root.appendChild(label);

  let hideTimer: number | null = null;

  const show = (name: string, worldPoint?: ProjectablePoint) => {
    label.textContent = name;
    if (worldPoint?.clone) {
      const cam = engine.getCamera();
      const p = worldPoint.clone().project(cam);
      const x = (p.x * 0.5 + 0.5) * window.innerWidth;
      const y = (-p.y * 0.5 + 0.5) * window.innerHeight;
      const clampedX = Math.max(10, Math.min(window.innerWidth - 10, x));
      const clampedY = Math.max(10, Math.min(window.innerHeight - 10, y));
      label.style.left = `${clampedX}px`;
      label.style.top = `${clampedY}px`;
    }
    label.style.opacity = "1";
    if (hideTimer !== null) window.clearTimeout(hideTimer);
    hideTimer = window.setTimeout(() => {
      label.style.opacity = "0";
      hideTimer = null;
    }, hideDelayMs);
  };

  const dispose = () => {
    if (hideTimer !== null) {
      window.clearTimeout(hideTimer);
      hideTimer = null;
    }
    label.remove();
  };

  return { show, dispose };
}
