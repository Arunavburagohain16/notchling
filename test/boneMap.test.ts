import { describe, expect, it } from 'vitest';
import { Bone, Group } from 'three';
import { BoneMap } from '../web/boneMap';

const rig = (names: string[]) => {
  const g = new Group();
  for (const n of names) g.add(Object.assign(new Bone(), { name: n }));
  return new BoneMap(g);
};

describe('BoneMap', () => {
  it('resolves the Meshy rig (top-down spine numbering)', () => {
    const m = rig(['Hips', 'Spine02', 'Spine01', 'Spine', 'neck', 'Head', 'RightHand']);
    expect(m.rig).toBe('meshy');
    expect(m.get('spine')?.name).toBe('Spine02');
    expect(m.get('upperChest')?.name).toBe('Spine');
    expect(m.get('rHand')?.name).toBe('RightHand');
    expect(m.hasFingers).toBe(false);
  });

  it('resolves Mixamo names with or without the colon', () => {
    const m = rig(['mixamorigHips', 'mixamorig:Spine1', 'mixamorigRightHandIndex1', 'mixamorig1:LeftHandThumb3']);
    expect(m.rig).toBe('mixamo');
    expect(m.get('hips')?.name).toBe('mixamorigHips');
    expect(m.get('chest')?.name).toBe('mixamorig:Spine1');
    expect(m.get('lThumb3')?.name).toBe('mixamorig1:LeftHandThumb3');
    expect(m.hasFingers).toBe(true);
    expect(m.missing).toContain('neck');
  });
});
