import * as THREE from 'three';
import type { BoneMap } from './boneMap';

// Rotations in character space (radians, YXZ). The character faces +z, +x is his left, +y is up.
// +x tips a bone's top forward (lean / nod), +y turns toward his left, +z tips toward his right.
// Optional 4th value (arms only): twist about the bone's own relaxed axis, applied first.
// Fingers (thumb/index/middle/ring/pinky) are different: their rotations are in the bone's own frame
// relative to the hand, so a curl folds into the palm whichever way the wrist faces.
// Special key `hipsMove`: [x, y, z] offset of the hips in character space, in metres (bounces, sways).
export type Pose = Partial<Record<string, [number, number, number, number?]>>;

// Relaxed arm directions (character space). Aimed in order, so each bone sees its parent already aimed.
const ARM_REST_TARGET: [string, THREE.Vector3][] = [
  ['lUpperArm', new THREE.Vector3(0.12, -1, -0.02)], ['rUpperArm', new THREE.Vector3(-0.12, -1, -0.02)],
  ['lForeArm', new THREE.Vector3(0.06, -1, 0.1)], ['rForeArm', new THREE.Vector3(-0.06, -1, 0.1)],
];

// How far the collarbone follows a raised arm (radians at a full raise). Without it the shoulder caves
// in and the shirt pinches at the neck. Tune by eye against /?state=done.
const SHOULDER_LIFT = 0.5;

const _e = new THREE.Euler(0, 0, 0, 'YXZ');
const _w = new THREE.Quaternion();
const _p = new THREE.Quaternion();
const _r = new THREE.Quaternion();
const _t = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _o = new THREE.Vector3();
const FINGER = /(Thumb|Index|Middle|Ring|Pinky)\d$/;
const _fe = new THREE.Euler(0, 0, 0, 'XYZ');

/**
 * Applies a Pose on top of the rest pose, rig-independently: each rotation is taken in
 * character axes around the bone's pivot, so the same numbers work on Meshy (A-pose)
 * and Mixamo (T-pose) rigs. Upper arms are first aimed down so both rigs start relaxed.
 */
export class Poser {
  private rest = new Map<THREE.Bone, THREE.Quaternion>();
  private logical = new Map<THREE.Bone, string>();
  private aim = new Map<string, THREE.Quaternion>();
  private axis = new Map(ARM_REST_TARGET.map(([n, v]) => [n, v.clone().normalize()]));
  private hipsRest?: THREE.Vector3;

  constructor(private root: THREE.Object3D, private map: BoneMap) {
    this.hipsRest = map.get('hips')?.position.clone();
    for (const b of map.bones) this.rest.set(b, b.quaternion.clone());
    for (const name of [...map.names()]) this.logical.set(map.get(name)!, name);

    const rootInv = root.getWorldQuaternion(new THREE.Quaternion()).invert();
    for (const [name, target] of ARM_REST_TARGET) {
      this.apply({});
      const bone = map.get(name), child = bone?.children.find((c) => (c as THREE.Bone).isBone);
      if (!bone || !child) continue;
      const dir = child.getWorldPosition(new THREE.Vector3()).sub(bone.getWorldPosition(new THREE.Vector3()));
      this.aim.set(name, new THREE.Quaternion().setFromUnitVectors(dir.applyQuaternion(rootInv).normalize(), target.clone().normalize()));
    }
  }

  /** Collarbone raise for this pose's upper arm: 0 while it hangs, SHOULDER_LIFT when it points up. */
  private lift(side: 'l' | 'r', pose: Pose) {
    const rot = pose[`${side}UpperArm`];
    if (!rot) return 0;
    const y = _v.copy(this.axis.get(`${side}UpperArm`)!).applyEuler(_e.set(rot[0], rot[1], rot[2])).y;
    return SHOULDER_LIFT * THREE.MathUtils.smoothstep(y, -0.2, 0.9);
  }

  apply(pose: Pose) {
    this.root.updateMatrixWorld(true);
    const rootQ = this.root.getWorldQuaternion(_r);
    const hips = this.map.get('hips'), move = pose.hipsMove;
    if (hips && this.hipsRest) {
      _v.copy(this.hipsRest);
      if (move) {
        hips.parent!.localToWorld(_v).add(_o.set(move[0], move[1], move[2]).applyQuaternion(rootQ));
        hips.parent!.worldToLocal(_v);
      }
      hips.position.copy(_v);
    }
    const lift = { l: this.lift('l', pose), r: this.lift('r', pose) }, added = { l: 0, r: 0 };
    // map.bones is in traversal order, so parents are always updated before children.
    for (const bone of this.map.bones) {
      const q0 = this.rest.get(bone)!;
      const name = this.logical.get(bone);
      let rot = name ? pose[name] : undefined;
      const aim = name ? this.aim.get(name) : undefined;
      const side = name?.[0] as 'l' | 'r';
      if (name === 'lShoulder' || name === 'rShoulder') {
        // At least the lift the arm calls for; a pose's own bigger shrug wins (max keeps blends smooth).
        const s = side === 'l' ? 1 : -1, z = rot?.[2] ?? 0, zt = s * Math.max(s * z, lift[side]);
        added[side] = zt - z;
        if (zt) rot = [rot?.[0] ?? 0, rot?.[1] ?? 0, zt];
      }
      if (rot && FINGER.test(name!)) bone.quaternion.copy(q0).multiply(_t.setFromEuler(_fe.set(rot[0], rot[1], rot[2])));
      else if (!rot && !aim) bone.quaternion.copy(q0);
      else {
        _w.identity();
        if (rot) _w.setFromEuler(_e.set(rot[0], rot[1], rot[2]));
        if (rot?.[3] && this.axis.has(name!)) _w.multiply(_t.setFromAxisAngle(this.axis.get(name!)!, rot[3]));
        if (aim) _w.multiply(aim);
        // The arm hangs off the collarbone: take the added lift back out so the hand ends up where the pose put it.
        if ((name === 'lUpperArm' || name === 'rUpperArm') && added[side]) _w.multiply(_t.setFromEuler(_e.set(0, 0, -added[side])));
        _w.premultiply(rootQ).multiply(_p.copy(rootQ).invert());          // character -> world axes
        bone.parent!.getWorldQuaternion(_p);
        // local = P⁻¹ · W · P · rest
        bone.quaternion.copy(_p).invert().multiply(_w).multiply(_p).multiply(q0);
      }
      bone.updateWorldMatrix(false, false);
    }
  }
}
