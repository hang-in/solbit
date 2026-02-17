export function initializeFocusDebugFlag(): void {
  const gv = globalThis as any;
  if (gv.__DEBUG_FOCUS__ === undefined) {
    gv.__DEBUG_FOCUS__ = false;
  }
}

export function isDebugFocusEnabled(): boolean {
  const gv = globalThis as any;
  return gv.__DEBUG_FOCUS__ !== undefined ? Boolean(gv.__DEBUG_FOCUS__) : false;
}

export function debugFocusLog(payload: Record<string, unknown>): void {
  if (!isDebugFocusEnabled()) return;
  console.log("[FOCUS DEBUG]", JSON.stringify(payload));
}
