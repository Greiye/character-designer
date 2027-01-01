// @vitest-environment jsdom
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { PartRegistry, applySet, createCharacter, importCharacter, type CharacterData } from '../src/core';
import { HUMANOID_ARMOR, buildArmor } from '../src/content/humanoid/armor';
import { HUMANOID_BONES } from '../src/content/humanoid/rig';
import { layers } from '../src/content/lowpoly/clothes';
import { Figure, reshapeCm, skinTriangles } from '../src/content/lowpoly/figure';
import { Sculpt } from '../src/content/lowpoly/sculpt';
import { placeholderRegistry } from '../src/content/placeholder';
import { placeholderPackThree } from '../src/content/placeholder/three';

const registry = new PartRegistry(placeholderRegistry);
const soldier = applySet(registry, createCharacter(registry), 'soldier');
const bodies = registry.partsFor('body').map((p) => p.id);

const bodyOf = (id: string) => ({ positions: skinTriangles(), reshape: reshapeCm(id), lift: layers(soldier.parts) });
function forge(id: string, body: string): Sculpt {
  const s = new Sculpt();
  buildArmor(id, bodyOf(body), s, soldier);
  return s;
}
const wearing = (body: string, parts: CharacterData['parts'] = {}) => ({ ...soldier, parts: { ...soldier.parts, body, ...parts } });

describe('armor', () => {
  it.each(bodies)('fits every piece on %s, weighted to its bones', (body) => {
    for (const id of HUMANOID_ARMOR) {
      const s = forge(id, body);
      expect(s.corners, id).toBeGreaterThan(0);
      expect(s.position.every((v) => Number.isFinite(v) && Math.abs(v) < 200), id).toBe(true);
      const weight = s.geometry([...HUMANOID_BONES, ...s.joints.map((j) => j.name)]).getAttribute('skinWeight');
      for (let i = 0; i < weight.count; i++) expect(weight.getX(i) + weight.getY(i) + weight.getZ(i) + weight.getW(i), id).toBeCloseTo(1, 4);
    }
  });

  it('is the same on the left and the right', () => {
    for (const id of ['shoulders.soldier', 'arms.soldier', 'legs.soldier', 'shoulders.tiered', 'arms.bracers', 'legs.tassets']) {
      const x = forge(id, 'body.average').position.filter((_, i) => i % 3 === 0);
      expect(Math.min(...x), id).toBeCloseTo(-Math.max(...x), 2);
    }
  });

  it('stands off by the thickness of the clothes under it', () => {
    const front = (lift: number) => {
      const s = new Sculpt();
      buildArmor('chest.soldier', { ...bodyOf('body.average'), lift: { torso: lift, hips: lift, legs: lift, arms: lift } }, s, { parts: {} });
      return Math.max(...s.position.filter((_, i) => i % 3 === 2));
    };
    expect(front(2) - front(0)).toBeGreaterThan(1.5);
  });

  it('keeps a full set low-poly on every body', () => {
    for (const body of bodies) {
      for (const set of ['soldier', 'cracked']) {
        const worn = Object.values(applySet(registry, createCharacter(registry), set).parts).filter((id) => HUMANOID_ARMOR.includes(id ?? '')) as string[];
        expect(worn.length, set).toBeGreaterThan(3);
        expect(worn.reduce((n, id) => n + forge(id, body).corners / 3, 0), `${set} on ${body}`).toBeLessThan(3600);
      }
      expect((forge('back.salvager', body).corners + forge('belt.tools', body).corners) / 3, `scavenger on ${body}`).toBeLessThan(3600);
    }
  });

  it('holds the soft bones under a chest plate, and frees them when it comes off', () => {
    const figure = new Figure('body.female', new THREE.MeshBasicMaterial());
    const root = new THREE.Group().add(figure.mesh);
    figure.update(wearing('body.female', { chest: null }));
    const bust = root.getObjectByName('leftBust')!;
    const wear = (chest: string | null) => placeholderPackThree.update!(root, wearing('body.female', { chest }), { expression: null, mouth: null, blink: 0 });
    /** How far a hop moves the bone from its place. */
    const hop = () => {
      let most = 0;
      for (let i = 0; i < 30; i++) {
        root.position.y = 0.2 * Math.sin((i / 30) * Math.PI);
        figure.simulate(1 / 60);
        most = Math.max(most, new THREE.Vector3().setFromMatrixPosition(bust.matrix).distanceTo(bust.position));
      }
      return most;
    };
    expect(hop()).toBeGreaterThan(0.002);
    wear('chest.soldier');
    figure.simulate(1 / 60);
    expect(hop()).toBeLessThan(1e-6);
    wear(null);
    expect(hop()).toBeGreaterThan(0.002);
  });
});

describe('saves from before clothes had their own slots', () => {
  const old = (parts: Record<string, string | null>) => {
    const { parts: now, ...rest } = createCharacter(registry);
    return importCharacter({ ...rest, parts: { body: now.body, hair: 'hair.bob', ...parts } }, registry);
  };

  it('keep what they wore', () => {
    const { character, warnings } = old({ outfit: 'outfit.robe' });
    expect(warnings).toEqual([]);
    expect(character.parts).toMatchObject({ top: 'top.robe', bottom: 'bottom.robe', shoes: 'shoes.basic', gloves: null, chest: null, hair: 'hair.bob' });
    expect(character.parts).not.toHaveProperty('outfit');
    for (const id of ['tee', 'jacket', 'armor']) expect(old({ outfit: `outfit.${id}` }).warnings, id).toEqual([]);
    expect(old({ outfit: 'outfit.armor' }).character.parts.top).toBe('top.plates');
  });

  it('let slots named in the file win', () => {
    expect(old({ outfit: 'outfit.robe', shoes: 'shoes.boots' }).character.parts).toMatchObject({ top: 'top.robe', shoes: 'shoes.boots' });
  });
});
