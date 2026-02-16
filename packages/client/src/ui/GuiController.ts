import { Pane } from 'tweakpane';

export class GuiController {
  pane: any;
  focusFolder: any;

  constructor(title = 'solbit') {
    this.pane = new Pane({ title });
    this.focusFolder = (this.pane as any).addFolder({ title: 'Quick', expanded: false }) as any;
  }

  setupFocusControls(opts: {
    getPlanetNames: () => string[];
    onSelectBody: (name: string) => void;
    onFocusSun: () => void;
    onFocusEarth: () => void;
    onFocusMars: () => void;
  }) {
    const refresh = () => {};
    return { refresh };
  }

  setFocusBody(_body: string) {}
}
