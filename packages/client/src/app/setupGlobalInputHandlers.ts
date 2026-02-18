export function setupGlobalInputHandlers(opts: {
  mainCanvas: HTMLCanvasElement;
  firstPersonLandingState: any;
  requestFirstPersonPointerLock: () => void;
  exitFirstPersonLanding: () => void;
  enterFirstPersonLandingOnBodyFromView: (bodyName: string) => void;
  focusCameraOnBody: (bodyName: string, durationMs?: number) => void;
  handleFirstPersonLookMove: (ev: MouseEvent | PointerEvent) => void;
}) {
  const onKeyDown = (ev: KeyboardEvent) => {
    if (
      opts.firstPersonLandingState.active &&
      (ev.code === 'KeyW' ||
        ev.code === 'KeyA' ||
        ev.code === 'KeyS' ||
        ev.code === 'KeyD' ||
        ev.code === 'ShiftLeft' ||
        ev.code === 'ShiftRight' ||
        ev.code === 'ArrowLeft' ||
        ev.code === 'ArrowRight' ||
        ev.code === 'ArrowUp' ||
        ev.code === 'ArrowDown')
    ) {
      ev.preventDefault();
    }
    if (ev.code === 'KeyW') opts.firstPersonLandingState.keyW = true;
    if (ev.code === 'KeyA') opts.firstPersonLandingState.keyA = true;
    if (ev.code === 'KeyS') opts.firstPersonLandingState.keyS = true;
    if (ev.code === 'KeyD') opts.firstPersonLandingState.keyD = true;
    if (ev.code === 'ShiftLeft' || ev.code === 'ShiftRight') opts.firstPersonLandingState.keyShift = true;
    if (ev.code === 'ArrowLeft') opts.firstPersonLandingState.keyLookLeft = true;
    if (ev.code === 'ArrowRight') opts.firstPersonLandingState.keyLookRight = true;
    if (ev.code === 'ArrowUp') opts.firstPersonLandingState.keyLookUp = true;
    if (ev.code === 'ArrowDown') opts.firstPersonLandingState.keyLookDown = true;
    if (ev.key === 'Escape' && opts.firstPersonLandingState.active) {
      ev.preventDefault();
      opts.exitFirstPersonLanding();
      return;
    }
    if (ev.key === '1') return opts.enterFirstPersonLandingOnBodyFromView('Mercury');
    if (ev.key === '2') return opts.enterFirstPersonLandingOnBodyFromView('Venus');
    if (ev.key === '3') return opts.enterFirstPersonLandingOnBodyFromView('Earth');
    if (ev.key === '4') return opts.enterFirstPersonLandingOnBodyFromView('Mars');
    if (ev.key === '5') return opts.focusCameraOnBody('Jupiter', 1100);
    if (ev.key === '6') return opts.focusCameraOnBody('Saturn', 1100);
    if (ev.key === '7') return opts.focusCameraOnBody('Uranus', 1100);
    if (ev.key === '8') return opts.focusCameraOnBody('Neptune', 1100);
    if (ev.key === '9') return opts.focusCameraOnBody('Pluto', 1100);
    if (ev.key === '0') return opts.enterFirstPersonLandingOnBodyFromView('Moon');
  };

  const onKeyUp = (ev: KeyboardEvent) => {
    if (ev.code === 'KeyW') opts.firstPersonLandingState.keyW = false;
    if (ev.code === 'KeyA') opts.firstPersonLandingState.keyA = false;
    if (ev.code === 'KeyS') opts.firstPersonLandingState.keyS = false;
    if (ev.code === 'KeyD') opts.firstPersonLandingState.keyD = false;
    if (ev.code === 'ShiftLeft' || ev.code === 'ShiftRight') opts.firstPersonLandingState.keyShift = false;
    if (ev.code === 'ArrowLeft') opts.firstPersonLandingState.keyLookLeft = false;
    if (ev.code === 'ArrowRight') opts.firstPersonLandingState.keyLookRight = false;
    if (ev.code === 'ArrowUp') opts.firstPersonLandingState.keyLookUp = false;
    if (ev.code === 'ArrowDown') opts.firstPersonLandingState.keyLookDown = false;
  };

  const onPointerLockChange = () => {
    const wasLocked = opts.firstPersonLandingState.pointerLocked;
    opts.firstPersonLandingState.pointerLocked = document.pointerLockElement === opts.mainCanvas;
    opts.firstPersonLandingState.hasLastLook = false;
    if (opts.firstPersonLandingState.active && wasLocked && !opts.firstPersonLandingState.pointerLocked) {
      // Keep landing mode active even when pointer lock is released (tab switch / focus loss).
      opts.firstPersonLandingState.lookDrag = false;
    }
  };

  const onPointerLockError = () => {
    opts.firstPersonLandingState.pointerLocked = false;
  };

  const onMouseDown = (ev: MouseEvent) => {
    if (!opts.firstPersonLandingState.active) return;
    if (ev.button !== 0) return;
    opts.firstPersonLandingState.lookDrag = true;
    opts.firstPersonLandingState.hasLastLook = false;
    opts.requestFirstPersonPointerLock();
  };

  const onMouseUp = () => {
    opts.firstPersonLandingState.lookDrag = false;
    opts.firstPersonLandingState.hasLastLook = false;
  };

  const onContextMenu = (ev: MouseEvent) => {
    if (!opts.firstPersonLandingState.active) return;
    ev.preventDefault();
  };

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('mousemove', opts.handleFirstPersonLookMove);
  window.addEventListener('pointermove', opts.handleFirstPersonLookMove as any);
  document.addEventListener('pointerlockchange', onPointerLockChange);
  document.addEventListener('pointerlockerror', onPointerLockError);
  opts.mainCanvas.addEventListener('mousedown', onMouseDown);
  window.addEventListener('mouseup', onMouseUp);
  opts.mainCanvas.addEventListener('contextmenu', onContextMenu);

  return () => {
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('mousemove', opts.handleFirstPersonLookMove);
    window.removeEventListener('pointermove', opts.handleFirstPersonLookMove as any);
    document.removeEventListener('pointerlockchange', onPointerLockChange);
    document.removeEventListener('pointerlockerror', onPointerLockError);
    opts.mainCanvas.removeEventListener('mousedown', onMouseDown);
    window.removeEventListener('mouseup', onMouseUp);
    opts.mainCanvas.removeEventListener('contextmenu', onContextMenu);
  };
}
