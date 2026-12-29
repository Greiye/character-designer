// @vitest-environment jsdom
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PartRegistry, createCharacter, DEFAULT_VIEW_OPTIONS } from '../src/core';
import { placeholderRegistry } from '../src/content/placeholder';
import { placeholderPackThree } from '../src/content/placeholder/three';
import { createStage } from '../src/content/stage';
import { ThreeRenderer } from '../src/renderers/three';
import { OptionsPanel } from '../src/ui/OptionsPanel';

const stage = createStage('public/stage/');

/** Names of the models in a kit. */
function models(kit: string): string[] {
  const file = readFileSync(stage.kitUrl(kit));
  const json = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)).toString());
  return json.scenes[json.scene ?? 0].nodes.map((n: number) => json.nodes[n].name);
}

describe('backgrounds and props', () => {
  it('uses only models that are in the kits, and packs none that nothing uses', () => {
    const used = new Set([...stage.scenes.flatMap((s) => (s.place ?? []).map((p) => p.model)), ...stage.elements.map((e) => e.model)]);
    const packed = ['fantasy', 'village', 'scifi', 'nature'].flatMap((kit) => models(kit).map((m) => `${kit}/${m}`));
    expect([...used].sort()).toEqual(packed.sort());
  });

  it('has a picture for every scene, unique ids, and a white floor under a sky', () => {
    for (const scene of stage.scenes) expect(existsSync(scene.image!), scene.id).toBe(true);
    const ids = [...stage.scenes, ...stage.elements].map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    const white = stage.scenes.find((s) => s.id === 'white')!;
    expect(white.floor).toMatchObject({ color: '#ffffff', unlit: true });
    expect(white.sky.horizon).toBe('#ffffff');
  });

  it('leaves room to turn the camera around the character', () => {
    for (const scene of stage.scenes) {
      for (const { model, at } of scene.place ?? []) {
        expect(Math.hypot(at[0], at[1]), `${scene.id} ${model}`).toBeGreaterThan(/Platform|Floor|Chandelier/.test(model) ? -1 : 1.2);
      }
    }
  });
});

describe('Options panel', () => {
  it('picks a scene, toggles props and offers the T-pose', () => {
    let values = { ...DEFAULT_VIEW_OPTIONS };
    const panel = new OptionsPanel(values, [], (next) => (values = next), () => {});
    panel.show(['tPose', 'scene', 'elements', 'background'], stage);
    document.body.append(panel.element);
    const press = (label: string) => [...panel.element.querySelectorAll('button')].find((b) => b.textContent === label)!.click();
    press('White void');
    press('Barrel');
    press('Tree');
    expect([values.scene, values.elements]).toEqual(['white', ['barrel', 'tree']]);
    press('Barrel');
    press('None');
    expect([values.scene, values.elements]).toEqual([null, ['tree']]);
    const row = [...panel.element.querySelectorAll('label')].find((l) => l.textContent === 'T-pose')!;
    row.querySelector('input')!.click();
    expect(values.tPose).toBe(true);
  });
});

describe('T-pose', () => {
  it('holds the arms straight out, comes back to it after a clip, and leaves it again', async () => {
    const renderer = new ThreeRenderer(new PartRegistry(placeholderRegistry), placeholderPackThree);
    await renderer.render(createCharacter(renderer.registry));
    expect(renderer.viewOptions).toContain('tPose');
    const run = (seconds: number) => {
      for (let t = 0; t < seconds; t += 1 / 30) renderer.update(1 / 30);
      renderer.object.updateMatrixWorld(true);
    };
    const drop = () => {
      const height = (bone: string) => renderer.object.getObjectByName(bone)!.matrixWorld.elements[13]!;
      return height('leftUpperArm') - height('leftHand');
    };
    renderer.setOptions({ tPose: true });
    run(0.5);
    expect(Math.abs(drop())).toBeLessThan(0.03);
    void renderer.play('jump');
    run(3);
    expect(renderer.playing).toBe('tPose');
    expect(Math.abs(drop())).toBeLessThan(0.03);
    renderer.setOptions({ tPose: false });
    run(0.5);
    expect(renderer.playing).toBe('idle');
    expect(drop()).toBeGreaterThan(0.3);
  });
});
