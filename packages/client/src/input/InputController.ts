import { pickBody } from './Picking.js';

export class InputController {
  private canvas: HTMLCanvasElement;
  private getCamera: () => any;
  private getSunMesh: () => any;
  private getPlanetMeshes: () => any[];
  private onPick: (hit: { type: 'planet'; name: string } | { type: 'sun' } | null) => void;
  private onWheel: () => void;
  private onPointerDownBound: (ev: PointerEvent) => void;
  private onWheelBound: (ev: WheelEvent) => void;

  constructor(opts: {
    canvas: HTMLCanvasElement;
    getCamera: () => any;
    getSunMesh: () => any;
    getPlanetMeshes: () => any[];
    onPick: (hit: { type: 'planet'; name: string } | { type: 'sun' } | null) => void;
    onWheel: () => void;
  }) {
    this.canvas = opts.canvas;
    this.getCamera = opts.getCamera;
    this.getSunMesh = opts.getSunMesh;
    this.getPlanetMeshes = opts.getPlanetMeshes;
    this.onPick = opts.onPick;
    this.onWheel = opts.onWheel;
    this.onPointerDownBound = (ev) => {
      const hit = pickBody(
        ev,
        this.canvas,
        this.getCamera(),
        this.getSunMesh(),
        this.getPlanetMeshes()
      );
      this.onPick(hit as any);
    };
    this.onWheelBound = () => this.onWheel();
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

