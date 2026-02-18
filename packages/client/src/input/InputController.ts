import { pickBody, type PickHit } from './Picking.js';

export class InputController {
  private canvas: HTMLCanvasElement;
  private getCamera: () => any;
  private getSunMesh: () => any;
  private getPlanetMeshes: () => any[];
  private onPick: (hit: PickHit | null) => void;
  private onDoublePick: (hit: PickHit | null) => void;
  private onWheel: (ev: WheelEvent) => void;
  private onPointerDownBound: (ev: PointerEvent) => void;
  private onWheelBound: (ev: WheelEvent) => void;
  private lastPointerDownMs = 0;
  private lastPointerX = 0;
  private lastPointerY = 0;

  constructor(opts: {
    canvas: HTMLCanvasElement;
    getCamera: () => any;
    getSunMesh: () => any;
    getPlanetMeshes: () => any[];
    onPick: (hit: PickHit | null) => void;
    onDoublePick?: (hit: PickHit | null) => void;
    onWheel: (ev: WheelEvent) => void;
  }) {
    this.canvas = opts.canvas;
    this.getCamera = opts.getCamera;
    this.getSunMesh = opts.getSunMesh;
    this.getPlanetMeshes = opts.getPlanetMeshes;
    this.onPick = opts.onPick;
    this.onDoublePick = opts.onDoublePick ?? (() => {});
    this.onWheel = opts.onWheel;
    this.onPointerDownBound = (ev) => {
      const now = performance.now();
      const dt = now - this.lastPointerDownMs;
      const dx = ev.clientX - this.lastPointerX;
      const dy = ev.clientY - this.lastPointerY;
      const dist2 = dx * dx + dy * dy;
      const isDoublePrimaryClick = ev.button === 0 && dt <= 300 && dist2 <= 100;

      const hit = pickBody(
        ev,
        this.canvas,
        this.getCamera(),
        this.getSunMesh(),
        this.getPlanetMeshes()
      );
      if (isDoublePrimaryClick) {
        this.onDoublePick(hit);
      } else {
        this.onPick(hit as any);
      }
      this.lastPointerDownMs = now;
      this.lastPointerX = ev.clientX;
      this.lastPointerY = ev.clientY;
    };
    this.onWheelBound = (ev) => this.onWheel(ev);
  }

  mount() {
    this.canvas.addEventListener('pointerdown', this.onPointerDownBound);
    this.canvas.addEventListener('wheel', this.onWheelBound, { passive: true });
  }

  unmount() {
    this.canvas.removeEventListener('pointerdown', this.onPointerDownBound);
    this.canvas.removeEventListener('wheel', this.onWheelBound);
  }
}

