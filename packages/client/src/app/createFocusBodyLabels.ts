type AnyVec3 = {
  clone: () => { project: (camera: any) => { x: number; y: number; z: number } };
};

export function createFocusBodyLabels(opts: {
  root: HTMLElement;
  engine: { getCamera: () => any };
  getWorldPoint: (name: string) => AnyVec3 | null | undefined;
  isVisible?: (name: string) => boolean;
}) {
  const labels = new Map<string, HTMLDivElement>();
  let targets: string[] = [];
  let enabled = true;
  let hiddenName: string | null = null;

  const ensureLabel = (name: string) => {
    const found = labels.get(name);
    if (found) return found;
    const el = document.createElement("div");
    el.style.position = "fixed";
    el.style.left = "0px";
    el.style.top = "0px";
    el.style.transform = "translate(-50%, -120%)";
    el.style.zIndex = "43";
    el.style.padding = "0";
    el.style.border = "none";
    el.style.background = "transparent";
    el.style.color = "#ffffff";
    el.style.font = '700 12px/1 "Roboto Mono", "Roboto", monospace';
    el.style.letterSpacing = "0.04em";
    el.style.pointerEvents = "none";
    el.style.opacity = "0";
    el.style.whiteSpace = "nowrap";
    el.textContent = name;
    opts.root.appendChild(el);
    labels.set(name, el);
    return el;
  };

  const hideAll = () => {
    labels.forEach((el) => {
      el.style.opacity = "0";
    });
  };

  const setTargets = (names: string[]) => {
    targets = Array.from(new Set(names.filter(Boolean)));
    hideAll();
    targets.forEach((name) => ensureLabel(name));
  };

  const update = () => {
    if (!enabled || !targets.length) {
      hideAll();
      return;
    }
    const cam = opts.engine.getCamera();
    targets.forEach((name) => {
      const label = labels.get(name);
      if (!label) return;
      if (hiddenName && name === hiddenName) {
        label.style.opacity = "0";
        return;
      }
      if (opts.isVisible && !opts.isVisible(name)) {
        label.style.opacity = "0";
        return;
      }
      const wp = opts.getWorldPoint(name);
      if (!wp?.clone) {
        label.style.opacity = "0";
        return;
      }
      const p = wp.clone().project(cam);
      if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || p.z < -1 || p.z > 1) {
        label.style.opacity = "0";
        return;
      }
      const x = (p.x * 0.5 + 0.5) * window.innerWidth;
      const y = (-p.y * 0.5 + 0.5) * window.innerHeight;
      label.style.left = `${Math.max(10, Math.min(window.innerWidth - 10, x))}px`;
      label.style.top = `${Math.max(10, Math.min(window.innerHeight - 10, y))}px`;
      label.style.opacity = "1";
    });
  };

  const clear = () => {
    targets = [];
    hiddenName = null;
    hideAll();
  };

  const setEnabled = (next: boolean) => {
    enabled = Boolean(next);
    if (!enabled) hideAll();
  };

  const setHiddenName = (name: string | null) => {
    hiddenName = name && name.trim() ? name.trim() : null;
    if (!enabled) return;
    update();
  };

  const dispose = () => {
    labels.forEach((el) => el.remove());
    labels.clear();
    targets = [];
  };

  return { setTargets, update, clear, dispose, setEnabled, setHiddenName };
}
