import type { Mesh, Object3D } from 'three';

/** Named shape keys (morph targets) across all meshes; names the model lacks are skipped. */
export class Face {
  private targets: { mesh: Mesh; index: number }[][] = [];
  private byName = new Map<string, { mesh: Mesh; index: number }[]>();

  constructor(root: Object3D) {
    root.traverse((o) => {
      const mesh = o as Mesh;
      for (const [name, index] of Object.entries(mesh.morphTargetDictionary ?? {})) {
        const list = this.byName.get(name) ?? [];
        list.push({ mesh, index });
        this.byName.set(name, list);
      }
    });
    this.set({}); // exporters may leave default weights at 1; always start neutral
  }

  get names() { return [...this.byName.keys()]; }

  /** Sets the given keys; every key not listed goes back to 0. */
  set(values: Record<string, number>) {
    for (const [name, list] of this.byName)
      for (const { mesh, index } of list) mesh.morphTargetInfluences![index] = values[name] ?? 0;
  }
}

export const PRESETS: Record<string, Record<string, number>> = {
  neutral: {},
  happy: { smile: 0.9, squint: 0.35, browUp: 0.2 },
  smirk: { smirk: 0.9, browDown: 0.2 },
  focused: { browDown: 0.7, squint: 0.2 },
  worried: { browUp: 0.8, frown: 0.6 },
  surprised: { browUp: 1, jawDrop: 1 },
  annoyed: { frown: 0.8, browDown: 0.9 },
  blink: { blink: 1 },
};
