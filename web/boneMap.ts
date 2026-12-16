import type { Bone, Object3D } from 'three';

export type RigType = 'mixamo' | 'meshy' | 'unknown';

// Logical name -> [Meshy name, Mixamo name (without the "mixamorig" prefix)].
// Meshy's spine is numbered top-down: Hips > Spine02 > Spine01 > Spine (shoulders hang off Spine).
const SIDES = { l: 'Left', r: 'Right' } as const;
const TABLE: Record<string, [string | null, string]> = {
  hips: ['Hips', 'Hips'],
  spine: ['Spine02', 'Spine'],
  chest: ['Spine01', 'Spine1'],
  upperChest: ['Spine', 'Spine2'],
  neck: ['neck', 'Neck'],
  head: ['Head', 'Head'],
};
for (const [s, Side] of Object.entries(SIDES)) {
  Object.assign(TABLE, {
    [`${s}Shoulder`]: [`${Side}Shoulder`, `${Side}Shoulder`],
    [`${s}UpperArm`]: [`${Side}Arm`, `${Side}Arm`],
    [`${s}ForeArm`]: [`${Side}ForeArm`, `${Side}ForeArm`],
    [`${s}Hand`]: [`${Side}Hand`, `${Side}Hand`],
    [`${s}UpperLeg`]: [`${Side}UpLeg`, `${Side}UpLeg`],
    [`${s}LowerLeg`]: [`${Side}Leg`, `${Side}Leg`],
    [`${s}Foot`]: [`${Side}Foot`, `${Side}Foot`],
    [`${s}Toe`]: [`${Side}ToeBase`, `${Side}ToeBase`],
  });
  for (const f of ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky'])
    for (const j of [1, 2, 3]) TABLE[`${s}${f}${j}`] = [null, `${Side}Hand${f}${j}`];
}
export const LOGICAL_BONES = Object.keys(TABLE);

// three.js strips ":" from node names, so accept "mixamorig:Hips", "mixamorigHips", "mixamorig1:Hips".
const MIXAMO_PREFIX = /^mixamorig\d*:?/;

export class BoneMap {
  readonly rig: RigType;
  readonly bones: Bone[];
  readonly missing: string[];
  private map = new Map<string, Bone>();

  constructor(root: Object3D) {
    const bones: Bone[] = [];
    root.traverse((o) => { if ((o as Bone).isBone) bones.push(o as Bone); });
    this.bones = bones;
    this.rig = bones.some((b) => MIXAMO_PREFIX.test(b.name)) ? 'mixamo'
      : bones.some((b) => b.name === 'Spine01') ? 'meshy' : 'unknown';

    const byName = new Map(bones.map((b) => [b.name.replace(MIXAMO_PREFIX, ''), b]));
    for (const [logical, [meshy, mixamo]] of Object.entries(TABLE)) {
      const b = byName.get(this.rig === 'meshy' ? meshy ?? '' : mixamo);
      if (b) this.map.set(logical, b);
    }
    this.missing = LOGICAL_BONES.filter((n) => !this.map.has(n));
  }

  get(logical: string): Bone | undefined { return this.map.get(logical); }
  names() { return this.map.keys(); }
  get hasFingers(): boolean { return this.map.has('rIndex1'); }
  /** 'mitten' = Mixamo rigged fused fingers: the index chain drives all four fingers. */
  get fingers(): 'full' | 'mitten' | 'none' {
    return !this.hasFingers ? 'none' : this.map.has('rMiddle1') ? 'full' : 'mitten';
  }
}
