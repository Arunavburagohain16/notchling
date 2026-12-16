import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { BoneMap } from './boneMap';
import { Poser } from './pose';
import { ANIMS, type AnimCtx } from './animations';

const MAX_VISIBLE = 3;
const SCALE = 0.5;
// Floor spots beside and in front of him (x, z), inside the 320x420 full-body frame.
const SPOTS: [number, number][] = [[-0.62, 0.25], [0.62, 0.25], [0.95, -0.5]];
const POP = 0.25; // s to grow in / shrink out

interface Body { group: THREE.Group; poser: Poser; spot: number; shown: number }
interface Agent { id?: string; session?: string; body?: Body; dying?: number }

/** Mini copies of him for running subagents: one per SubagentStart, gone on the matching SubagentStop. */
export class Clones {
  private agents: Agent[] = []; // every running subagent; only the first MAX_VISIBLE get a body

  /** `template` must be copied before anything poses him: a clone takes its bones' current pose as its rest. */
  constructor(private template: THREE.Object3D, private scene: THREE.Scene) {}

  add(now: number, id?: string, session?: string) {
    this.agents.push({ id, session });
    this.layout(now);
  }

  /** Matching agent id, else the oldest (ids can be missing). */
  remove(now: number, id?: string) {
    const live = this.agents.filter((a) => a.dying === undefined);
    const a = live.find((x) => id && x.id === id) ?? live[0];
    if (a) a.dying = now;
  }

  /** A turn ending means its subagents are done, even if a SubagentStop got lost. */
  clearSession(now: number, session?: string) {
    for (const a of this.agents) if (a.session === session && a.dying === undefined) a.dying = now;
  }

  get count() { return this.agents.length; }

  update(now: number, ctx: AnimCtx) {
    const before = this.agents.length;
    this.agents = this.agents.filter((a) => {
      if (!a.body) return a.dying === undefined;
      const grow = Math.min(1, (now - a.body.shown) / POP);
      const shrink = a.dying === undefined ? 1 : 1 - (now - a.dying) / POP;
      if (shrink <= 0) { this.scene.remove(a.body.group); return false; }
      a.body.group.scale.setScalar(SCALE * Math.max(0.001, Math.min(grow, shrink)));
      a.body.poser.apply(ANIMS.typing(now + a.body.spot * 0.37, ctx)); // offset so they don't type in lockstep
      return true;
    });
    if (this.agents.length !== before) this.layout(now);
  }

  /** Gives bodies to the first MAX_VISIBLE agents that lack one. */
  private layout(now: number) {
    const used = new Set(this.agents.flatMap((a) => (a.body ? [a.body.spot] : [])));
    for (const a of this.agents.slice(0, MAX_VISIBLE)) {
      if (a.body) continue;
      const spot = [0, 1, 2].find((s) => !used.has(s))!;
      used.add(spot);
      // The group's origin is on the floor, so scaling it keeps the clone's feet on the ground.
      const group = new THREE.Group();
      const root = cloneSkinned(this.template);
      group.add(root);
      group.position.set(SPOTS[spot][0], 0, SPOTS[spot][1]);
      group.scale.setScalar(0.001);
      this.scene.add(group);
      group.updateMatrixWorld(true);
      a.body = { group, poser: new Poser(root, new BoneMap(root)), spot, shown: now };
    }
  }
}
