// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_VIEW_OPTIONS, PartRegistry, createCharacter, type CharacterData } from '../src/core';
import { PLACEHOLDER_EXPRESSIONS, placeholderRegistry } from '../src/content/placeholder';
import { PORTRAIT_HAIR, facePose, mixPose, portraitArt } from '../src/content/portrait';
import { PortraitMotion, PortraitRenderer } from '../src/renderers/portrait';

const registry = new PartRegistry(placeholderRegistry);

/** A canvas context that records calls and fails on a coordinate that isn't a number. */
function recorder() {
  const calls: string[] = [];
  let depth = 0;
  const gradient = { addColorStop: (at: number, color: string) => {
    if (!(at >= 0 && at <= 1) || /NaN|undefined/.test(color)) throw new Error(`Bad gradient stop ${at} ${color}`);
  } };
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (_t, name: string) => (...args: unknown[]) => {
      if (name === 'save') depth++;
      if (name === 'restore') depth--;
      for (const a of args) if (typeof a === 'number' && !Number.isFinite(a)) throw new Error(`${name}(${args.join(', ')})`);
      calls.push(`${name}(${args.map((a) => (typeof a === 'number' ? a.toFixed(2) : String(a))).join()})`);
      return gradient;
    },
    set: (_t, name: string, value) => {
      if (typeof value === 'string' && /NaN|undefined/.test(value)) throw new Error(`${name} = ${value}`);
      calls.push(`${name}=${typeof value === 'object' ? 'gradient' : value}`);
      return true;
    },
  });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, calls, depth: () => depth };
}

const still = { blink: 0, lookX: 0, lookY: 0, breath: 0, tilt: 0, turn: 0, nod: 0, hair: 0, hairTip: 0, wave: 0, clock: 0 };

function draw(c: CharacterData, frame: Partial<typeof still> = {}, expression = 'neutral'): string {
  const r = recorder();
  portraitArt.draw(r.ctx, c, { ...still, ...frame, face: facePose(c, expression) });
  expect(r.depth()).toBe(0);
  return r.calls.join('\n');
}

const wearing = (parts: CharacterData['parts']): CharacterData => {
  const c = createCharacter(registry);
  return { ...c, parts: { ...c.parts, ...parts } };
};

afterEach(() => vi.restoreAllMocks());

describe('portrait art', () => {
  it('has a drawing for every hairstyle', () => {
    expect([...PORTRAIT_HAIR].sort()).toEqual(registry.partsFor('hair').map((p) => p.id).sort());
  });

  it('draws every part that is in frame differently from the others in its slot', () => {
    const shown = ['race', 'hair', 'eyes', 'brows', 'mouth', 'beard', 'top', 'chest', 'shoulders', 'back', 'body', 'hat', 'glasses', 'earrings', 'neck'];
    for (const slot of shown) {
      const parts = registry.partsFor(slot);
      const pictures = parts.map((p) => draw(wearing({ [slot]: p.id })));
      if (registry.slot(slot)?.optional) pictures.push(draw(wearing({ [slot]: null })));
      expect(new Set(pictures).size, slot).toBe(pictures.length);
    }
  });

  it('leaves off single armor pieces', () => {
    const c = wearing({ chest: 'chest.soldier', shoulders: 'shoulders.soldier' });
    const pictures = [[], ['chest.front'], ['shoulders.left'], ['shoulders.right']].map((piecesOff) => draw({ ...c, piecesOff }));
    expect(new Set(pictures).size).toBe(pictures.length);
  });

  it('gives every expression its own face', () => {
    const c = createCharacter(registry);
    const faces = PLACEHOLDER_EXPRESSIONS.map((e) => JSON.stringify(facePose(c, e.id)));
    expect(new Set(faces).size).toBe(faces.length);
  });

  it('still draws a character with parts it does not know', () => {
    expect(() => draw(wearing({ hair: 'hair.new', eyes: 'eyes.new', brows: 'x', mouth: 'x', top: 'top.new', body: 'body.new', hat: 'hat.new' }), {}, 'new')).not.toThrow();
  });

  it('keeps every number finite at the ends of the sliders and moves', () => {
    const ids = ['eyeSize', 'eyeSpacing', 'eyeOpen', 'eyeTilt', 'browHeight', 'mouthWidth', 'mouthHeight', 'faceWidth', 'jaw', 'chinWidth', 'chinLength', 'noseLength'];
    for (const v of [-1, 1]) {
      const c = { ...createCharacter(registry), shape: Object.fromEntries(ids.map((id) => [id, v])) };
      for (const { id } of PLACEHOLDER_EXPRESSIONS) draw(c, { blink: 1, turn: v, hair: v * 60, hairTip: v * 90, wave: 20, clock: 9 }, id);
      for (const id of ids) expect(draw({ ...c, shape: { [id]: v } }), id).not.toBe(draw({ ...c, shape: {} }));
    }
  });

  it('puts talking lips over the expression and eases between faces', () => {
    const c = createCharacter(registry);
    const angry = facePose(c, 'angry');
    const talking = facePose(c, 'angry', 'a');
    expect(talking.browIn).toBe(angry.browIn);
    expect(talking.mouthOpen).toBeGreaterThan(angry.mouthOpen);
    expect(mixPose(angry, talking, 0.5).mouthOpen).toBeCloseTo((angry.mouthOpen + talking.mouthOpen) / 2);
  });
});

describe('PortraitMotion', () => {
  const run = (view: Partial<typeof DEFAULT_VIEW_OPTIONS>, seconds = 20) => {
    const motion = new PortraitMotion();
    const options = { ...DEFAULT_VIEW_OPTIONS, ...view };
    const frames = [];
    for (let i = 0; i < seconds * 60; i++) {
      motion.step(1 / 60, options);
      frames.push(motion.frame(options));
    }
    return frames;
  };
  const most = (frames: ReturnType<typeof run>, key: 'hair' | 'hairTip' | 'breath' | 'tilt') => Math.max(...frames.map((f) => Math.abs(f[key])));

  it('breathes and sways, within bounds', () => {
    const frames = run({});
    expect(most(frames, 'breath')).toBeGreaterThan(0.9);
    expect(most(frames, 'hairTip')).toBeGreaterThan(1);
    expect(most(frames, 'hairTip')).toBeLessThan(60);
  });

  it('holds still with idle movement off', () => {
    const last = run({ idle: false }).at(-1)!;
    for (const key of ['breath', 'tilt', 'turn', 'nod', 'hair', 'hairTip', 'wave', 'lookX'] as const) expect(last[key], key).toBeCloseTo(0, 5);
  });

  it('keeps hair stiff without physics and blows it away from the wind', () => {
    expect(most(run({ hairPhysics: false }), 'hairTip')).toBe(0);
    expect(run({ idle: false, wind: true, windDirection: 90 }).at(-1)!.hairTip).toBeLessThan(-5);
    expect(run({ idle: false, wind: true, windDirection: -90 }).at(-1)!.hairTip).toBeGreaterThan(5);
  });

  it('stays bounded after a long pause and with everything turned up', () => {
    const motion = new PortraitMotion();
    const view = { ...DEFAULT_VIEW_OPTIONS, hairBounce: 2, speed: 2, wind: true, windStrength: 1, windDirection: 90 };
    for (let i = 0; i < 400; i++) {
      motion.step(i % 50 ? 0.1 : 600, view);
      if (i % 40 === 0) motion.nudge(3);
      expect(Math.abs(motion.frame(view).hairTip)).toBeLessThan(160);
    }
  });
});

describe('PortraitRenderer', () => {
  it('eases to a new expression, blinks only when allowed, and cleans up', async () => {
    const r = recorder();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(r.ctx as never);
    const seen: { face: { mouthOpen: number }; blink: number }[] = [];
    const view = new PortraitRenderer(registry, { ...portraitArt, draw: (_c, _ch, f) => void seen.push(f) }, { animate: false });
    const box = document.createElement('div');
    view.mount(box);
    await view.render(createCharacter(registry));
    view.setExpression('laugh');
    view.setFaceState({ blink: 1 });
    view.update(1 / 60);
    const goal = facePose(createCharacter(registry), 'laugh').mouthOpen;
    expect(seen.at(-1)!.face.mouthOpen).toBeGreaterThan(0);
    expect(seen.at(-1)!.face.mouthOpen).toBeLessThan(goal);
    expect(seen.at(-1)!.blink).toBe(1);
    for (let i = 0; i < 60; i++) view.update(1 / 60);
    expect(seen.at(-1)!.face.mouthOpen).toBeCloseTo(goal, 1);
    view.setOptions({ blink: false });
    expect(seen.at(-1)!.blink).toBe(0);
    view.dispose();
    expect(box.children.length).toBe(0);
  });
});
