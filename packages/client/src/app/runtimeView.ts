export function isMobileViewport(): boolean {
  if (typeof window === "undefined") return false;
  const coarse = window.matchMedia?.("(pointer: coarse)")?.matches ?? false;
  const narrow = window.matchMedia?.("(max-width: 1024px)")?.matches ?? false;
  const touch = (navigator as any)?.maxTouchPoints > 0;
  const uaMobile =
    /Android|iPhone|iPad|iPod|Mobile|webOS|BlackBerry|IEMobile|Opera Mini/i.test(
      navigator.userAgent ?? "",
    );
  return coarse || narrow || touch || uaMobile;
}

export function detectRendererBackend(renderer: any): "webgpu" | "webgl" {
  if (renderer?.isWebGPURenderer) return "webgpu";
  if (renderer?.isWebGLRenderer) return "webgl";
  const ctor = renderer?.constructor?.name?.toLowerCase?.() ?? "";
  if (ctor.includes("webgpu")) return "webgpu";
  if (ctor.includes("webgl")) return "webgl";
  return "webgpu";
}
