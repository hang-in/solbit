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
  label.style.transform = "translate(0, -50%)";
  label.style.zIndex = "42";
  label.style.padding = "0";
  label.style.borderRadius = "0";
  label.style.border = "none";
  label.style.background = "transparent";
  label.style.color = "#ffffff";
  label.style.font =
    '700 12px/1 ui-monospace, "Roboto Mono", "SFMono-Regular", Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace';
  label.style.letterSpacing = "0.04em";
  label.style.whiteSpace = "pre-line";
  label.style.pointerEvents = "none";
  label.style.opacity = "0";
  label.style.transition = "opacity 260ms ease";
  label.textContent = "";
  root.appendChild(label);
  label.className = "solbit-hover-label";

  let hideTimer: number | null = null;
  let enabled = true;
  let lastPointerX: number | null = null;
  let lastPointerY: number | null = null;
  const onPointerMove = (ev: PointerEvent | MouseEvent) => {
    lastPointerX = Number(ev.clientX);
    lastPointerY = Number(ev.clientY);
  };
  if (typeof window !== "undefined") {
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("mousemove", onPointerMove as any, { passive: true });
  }

  const show = (
    name: string,
    worldPoint?: ProjectablePoint,
    showOpts?: { hideDelayMs?: number | null },
  ) => {
    if (!enabled) return;
    label.textContent = name;
    if (lastPointerX !== null && lastPointerY !== null) {
      const x = lastPointerX + 14;
      const y = lastPointerY;
      const clampedX = Math.max(10, Math.min(window.innerWidth - 10, x));
      const clampedY = Math.max(10, Math.min(window.innerHeight - 10, y));
      label.style.left = `${clampedX}px`;
      label.style.top = `${clampedY}px`;
    } else if (worldPoint?.clone) {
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
    const requestedDelay = showOpts?.hideDelayMs;
    if (requestedDelay === null) return;
    const delay = Math.max(0, Number(requestedDelay ?? hideDelayMs));
    hideTimer = window.setTimeout(() => {
      label.style.opacity = "0";
      hideTimer = null;
    }, delay);
  };

  const hide = () => {
    if (hideTimer !== null) {
      window.clearTimeout(hideTimer);
      hideTimer = null;
    }
    label.style.opacity = "0";
  };

  const dispose = () => {
    if (hideTimer !== null) {
      window.clearTimeout(hideTimer);
      hideTimer = null;
    }
    if (typeof window !== "undefined") {
      window.removeEventListener("pointermove", onPointerMove as any);
      window.removeEventListener("mousemove", onPointerMove as any);
    }
    label.remove();
  };

  const setEnabled = (next: boolean) => {
    enabled = Boolean(next);
    if (!enabled) label.style.opacity = "0";
  };

  return { show, hide, dispose, setEnabled };
}
