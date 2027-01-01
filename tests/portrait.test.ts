// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_VIEW_OPTIONS, PartRegistry, createCharacter, type CharacterData } from '../src/core';
import { PLACEHOLDER_EXPRESSIONS, placeholderRegistry } from '../src/content/placeholder';
import { PORTRAIT_HAIR, facePose, mixPose, portraitArt } from '../src/content/portrait';
import { bodyLook, bodySurface } from '../src/content/portrait/body';
import { fitFarEye, headSurface, seeFace, seeHead } from '../src/content/portrait/face';
import { lay, spotOf, type Tile } from '../src/content/portrait/skin';
import { PLACEHOLDER_SKIN } from '../src/content/skin';
import { Seen, curve, onto, project, viewAt, wrapAngle, type Surface } from '../src/content/portrait/space';
import { PortraitMotion, PortraitRenderer, type PortraitFrame } from '../src/renderers/portrait';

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

function draw(c: CharacterData, frame: Partial<PortraitFrame> = {}, expression = 'neutral'): string {
  const r = recorder();
  portraitArt.draw(r.ctx, c, { ...still, ...frame, face: facePose(c, expression) });
  expect(r.depth()).toBe(0);
  return r.calls.join('\n');
}

const wearing = (parts: CharacterData['parts']): CharacterData => {
  const c = createCharacter(registry);
  return { ...c, parts: { ...c.parts, ...parts } };
};

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('portrait art', () => {
  it('has a drawing for every hairstyle', () => {
    expect([...PORTRAIT_HAIR].sort()).toEqual(registry.partsFor('hair').filter((p) => p.standIn === undefined).map((p) => p.id).sort());
  });

  it('draws every part that is in frame differently from the others in its slot', () => {
    const shown = ['race', 'hair', 'eyes', 'brows', 'mouth', 'beard', 'top', 'chest', 'shoulders', 'back', 'body', 'hat', 'glasses', 'earrings', 'neck'];
    for (const slot of shown) {
      const parts = registry.partsFor(slot).filter((p) => p.standIn === undefined);
      const pictures = parts.map((p) => draw(wearing({ [slot]: p.id })));
      if (registry.slot(slot)?.optional) pictures.push(draw(wearing({ [slot]: null })));
      expect(new Set(pictures).size, slot).toBe(pictures.length);
    }
  }, 30_000);

  it('gives every build its own figure, and widens the shoulders with their slider', () => {
    const ids = ['slim', 'average', 'athletic', 'broad', 'heavy', 'female', 'female-slim', 'female-athletic', 'female-broad', 'female-heavy', 'female-hourglass', 'female-kori', 'female-swimmer'];
    const pictures = ids.map((id) => draw(wearing({ body: `body.${id}` })));
    const c = createCharacter(registry);
    pictures.push(...[-1, 1].map((shoulders) => draw({ ...c, shape: { shoulders } })));
    expect(new Set(pictures).size).toBe(pictures.length);
  });

  it('gives every woman a swim band under open tops, and men a bare chest', () => {
    const tones = (body: string, top: string) => ['#336699', '#cc5522'].map((outfitSecondary) => {
      const c = wearing({ body, top });
      return draw({ ...c, tints: { ...c.tints, outfitSecondary } });
    });
    for (const build of ['', '-slim', '-athletic', '-broad', '-heavy']) {
      const [one, other] = tones(`body.female${build}`, 'top.none');
      expect(one, build).not.toBe(other);
      for (const top of ['top.openShirt', 'top.tied']) {
        expect(draw(wearing({ body: `body.female${build}`, top })).length, top).toBeGreaterThan(draw(wearing({ body: 'body.average', top })).length);
      }
    }
    const [one, other] = tones('body.average', 'top.none');
    expect(one).toBe(other);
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

  it.each(registry.slots.map((s) => s.id))('draws every option of %s from every side', (slot) => {
    for (const part of registry.partsFor(slot)) {
      for (const yaw of [-2.4, -Math.PI / 2, 0.7, Math.PI]) draw(wearing({ [slot]: part.id }), { yaw, pitch: 0.1, spin: 0.4 });
    }
  });

  it('looks different from each side and the same after a full turn', () => {
    const c = createCharacter(registry);
    const sides = [0, 45, 90, 135, 180, 225, 270, 315].map((d) => draw(c, { yaw: (d * Math.PI) / 180 }));
    expect(new Set(sides).size).toBe(sides.length);
    expect(draw(c, { yaw: Math.PI * 2 })).toBe(sides[0]);
  });

  it('shows the face from the front and not from behind', () => {
    // The lashes of a cel eye, and the blue glint in a painted one.
    for (const [finish, mark] of [['cel', '#20120f'], ['painted', 'rgba(150,226,255']] as const) {
      const eyes = (yaw: number) => draw(createCharacter(registry), { yaw, finish }).includes(mark);
      expect([0, 0.8, -0.8].map(eyes), finish).toEqual([true, true, true]);
      expect([Math.PI, 2.5, -2.5].map(eyes), finish).toEqual([false, false, false]);
    }
  });

  it('is cel shaded unless told to be painted, and keeps numbers finite in both with any hair color', () => {
    const c = wearing({ hair: 'hair.long' });
    expect(draw(c)).toBe(draw(c, { finish: 'cel' }));
    expect(draw(c)).not.toBe(draw(c, { finish: 'painted' }));
    for (const hair of ['#000000', '#ffffff', '#ff0000', '#f0d489']) for (const finish of ['painted', 'cel'] as const) {
      draw({ ...c, tints: { ...c.tints, hair, skin: hair, eyes: hair } }, { finish, yaw: 0.7 });
    }
  });

  it('moves the fringe apart from the rest, and the eyes after a blink', () => {
    const c = wearing({ hair: 'hair.long' });
    const pictures = [{}, { fringe: 20 }, { bob: 20 }, { sway: 0.02 }, { follow: 0.1 }, { iris: 0.5 }, { lash: 0.5 }, { sparkX: 3 }, { sparkY: 3 }].map((f) => draw(c, f));
    expect(new Set(pictures).size).toBe(pictures.length);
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

describe('head shape', () => {
  const profile = (body: string) => {
    const seen = new Seen(headSurface(wearing({ body }), bodyLook(wearing({ body }))), viewAt(Math.PI / 2));
    return (y: number) => seen.at(seen.row(y).r, y)[0];
  };

  it.each(['body.average', 'body.female'])('has a nose, lips and chin in profile (%s)', (body) => {
    const x = profile(body);
    // The tip stands well clear of the bridge and the lip under it.
    expect(x(410) - x(354)).toBeGreaterThan(18);
    expect(x(410) - x(427)).toBeGreaterThan(12);
    // Lips stand in front of the crease between them and the one over the chin.
    for (const lip of [441, 456]) expect(x(lip)).toBeGreaterThan(x(449) + 1);
    expect(x(456)).toBeGreaterThan(x(474) + 4);
  });

  it('gives men the longer nose, and follows the nose slider', () => {
    const tip = (body: string, noseDepth = 0) => {
      const c = { ...wearing({ body }), shape: { noseDepth } };
      const head = headSurface(c, bodyLook(c));
      return head.bump!(0, 410);
    };
    expect(tip('body.average')).toBeGreaterThan(tip('body.female') + 3);
    expect(tip('body.average', 1)).toBeGreaterThan(tip('body.average') + 3);
  });

  it('keeps the cheeks round and the eyes set back', () => {
    const c = wearing({ body: 'body.average' });
    const { bump, cheek } = headSurface(c, bodyLook(c));
    expect(bump!(66, 356)).toBeLessThan(-5);
    expect(cheek(70, 396)).toBeGreaterThan(cheek(66, 440) + 5);
  });
});

describe('the far eye', () => {
  const fit = (yaw: number, parts: Record<string, string> = {}) => {
    const c = wearing({ body: 'body.female', ...parts });
    const [body, view] = [bodyLook(c), viewAt(yaw)];
    return fitFarEye(c, seeFace(c, body, view), seeHead(c, body, view));
  };

  it('is left alone from the front', () => expect(fit(0)).toBeNull());

  it.each([1, -1])('narrows, then goes behind the nose (side %i)', (side) => {
    const [part, more, gone] = [0.45, 0.75, 1.2].map((yaw) => fit(side * yaw)!);
    expect(part!.side).toBe(side);
    expect(part!.shown).toBe(true);
    expect(more!.width).toBeLessThan(part!.width);
    expect(more!.shown).toBe(true);
    expect(gone!.shown).toBe(false);
  });

  it('changes without jumps while turning', () => {
    let last = 1;
    for (let yaw = 0.1; yaw < 0.95; yaw += 0.02) {
      const width = fit(yaw)?.width ?? 1;
      expect(Math.abs(width - last)).toBeLessThan(0.09);
      last = width;
    }
  });
});

describe('flat art wrapped around a figure', () => {
  const post: Surface = { half: () => 100, front: () => 80, back: () => -80 };

  it('turns points and keeps angles within half a turn', () => {
    expect(wrapAngle(Math.PI * 3)).toBeCloseTo(Math.PI);
    expect(wrapAngle(-0.5 - Math.PI * 4)).toBeCloseTo(-0.5);
    // The nose points to the viewer's right after a quarter turn.
    const [x, , near] = project(viewAt(Math.PI / 2), [0, 0, 80]);
    expect([x, near].map(Math.round)).toEqual([530, 0]);
  });

  it('draws smooth curves that stay between their keys', () => {
    const c = curve([[0, 0], [10, 5], [20, 5], [30, 0]]);
    expect([c(-5), c(10), c(20), c(99)]).toEqual([0, 5, 5, 0]);
    for (let y = 0; y <= 30; y += 0.7) expect(c(y)).toBeGreaterThanOrEqual(0);
    for (let y = 0; y <= 30; y += 0.7) expect(c(y)).toBeLessThan(5.0001);
  });

  it('knows how wide a figure looks from each side', () => {
    const wide = (yaw: number) => {
      const { left, right } = new Seen(post, viewAt(yaw)).sides(0, 10);
      return right[0]![0] - left[0]![0];
    };
    expect(wide(0)).toBeCloseTo(200);
    expect(wide(Math.PI / 2)).toBeCloseTo(160);
  });

  it('hides front art from behind and folds it to the edge from the side', () => {
    const square = (yaw: number) => {
      const r = recorder();
      const ctx = onto(r.ctx, new Seen(post, viewAt(yaw)), 'front');
      ctx.beginPath();
      ctx.rect(430, 0, 40, 40);
      ctx.fill();
      return r.calls;
    };
    expect(square(0).filter((c) => c.startsWith('fill')).length).toBe(1);
    expect(square(Math.PI).filter((c) => c.startsWith('fill')).length).toBe(0);
    const xs = square(1.3).flatMap((c) => /To\((-?[\d.]+)/.exec(c)?.[1] ?? []).map(Number);
    expect(Math.max(...xs)).toBeLessThan(533);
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

  it('lets iris and lashes swing on after a blink, then settle', () => {
    const motion = new PortraitMotion();
    const view = { ...DEFAULT_VIEW_OPTIONS, idle: false };
    const go = (frames: number) => Array.from({ length: frames }, () => (motion.step(1 / 60, view), motion.frame(view)));
    motion.lids = 1;
    go(8);
    motion.lids = 0;
    const after = go(90);
    const spread = (key: 'iris' | 'lash') => [Math.min(...after.map((f) => f[key]!)), Math.max(...after.map((f) => f[key]!))];
    // It overshoots: both signs show up once the lids are open.
    for (const key of ['iris', 'lash'] as const) {
      const [low, high] = spread(key);
      expect(low, key).toBeLessThan(-0.05);
      expect(high, key).toBeGreaterThan(0.05);
      expect(after.at(-1)![key], key).toBeCloseTo(0, 1);
    }
  });

  it('settles the fringe before the long hair, and turns the shoulders less than the head', () => {
    const motion = new PortraitMotion();
    const view = { ...DEFAULT_VIEW_OPTIONS, idle: false };
    motion.nudge(3);
    const frames = Array.from({ length: 240 }, () => (motion.step(1 / 60, view), motion.frame(view)));
    const peak = (key: 'fringe' | 'hairTip') => frames.findIndex((f) => Math.abs(f[key]!) === Math.max(...frames.map((g) => Math.abs(g[key]!))));
    expect(peak('fringe')).toBeLessThan(peak('hairTip'));
    motion.lookAt([1, 0]);
    const looking = settle(motion);
    expect(looking.follow).toBeGreaterThan(0.01);
    expect(looking.follow).toBeLessThan(looking.turn * 0.15 * 0.5);
  });

  it('holds still with idle movement off', () => {
    const last = run({ idle: false }).at(-1)!;
    for (const key of ['breath', 'tilt', 'turn', 'nod', 'hair', 'hairTip', 'wave', 'lookX', 'fringe', 'bob', 'sway', 'follow', 'iris', 'lash', 'sparkX', 'sparkY'] as const) expect(last[key], key).toBeCloseTo(0, 5);
  });

  const settle = (motion: PortraitMotion, view: Partial<typeof DEFAULT_VIEW_OPTIONS> = {}, seconds = 2) => {
    const options = { ...DEFAULT_VIEW_OPTIONS, idle: false, ...view };
    for (let i = 0; i < seconds * 60; i++) motion.step(1 / 60, options);
    return motion.frame(options);
  };

  it('turns with a drag, runs on a little after a flick, and goes all the way round', () => {
    const motion = new PortraitMotion();
    for (let i = 0; i < 10; i++) {
      motion.dragBy(0.1, 1 / 60);
      motion.step(1 / 60, DEFAULT_VIEW_OPTIONS);
    }
    expect(motion.yaw).toBeCloseTo(1);
    // The hair trails behind.
    expect(motion.frame(DEFAULT_VIEW_OPTIONS).spin).toBeGreaterThan(0.05);
    motion.release();
    settle(motion);
    const stopped = motion.yaw;
    expect(stopped).toBeGreaterThan(1.1);
    settle(motion);
    expect(motion.yaw).toBeCloseTo(stopped, 2);
    motion.dragBy(Math.PI * 2, 1);
    expect(motion.yaw).toBeCloseTo(stopped, 2);
    motion.release();
    motion.turnTo(3);
    settle(motion);
    motion.turnTo(-3);
    settle(motion, {}, 0.1);
    // The short way, past the back.
    expect(Math.abs(motion.yaw)).toBeGreaterThan(2.9);
  });

  it('looks at a place with eyes and head, less so from the side and not from behind', () => {
    const looking = (yaw: number, view = {}) => {
      const motion = new PortraitMotion();
      motion.turnTo(yaw, true);
      motion.lookAt([0.8, 0.5]);
      return settle(motion, view);
    };
    const front = looking(0);
    expect(front.lookX).toBeGreaterThan(0.4);
    expect(front.lookY).toBeCloseTo(0.5, 1);
    expect(front.turn).toBeGreaterThan(1);
    expect(Math.abs(looking(-Math.PI / 2).turn)).toBeLessThan(front.turn / 2);
    const behind = looking(Math.PI);
    expect(behind.lookX).toBeCloseTo(0);
    expect(behind.turn).toBeCloseTo(0);
    expect(looking(0, { lookAtPointer: false }).lookX).toBeCloseTo(0);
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

  const pointer = (type: string, x: number, y = 0) =>
    Object.assign(new MouseEvent(type, { bubbles: true, clientX: x, clientY: y, button: 0 }), { pointerId: 1, pointerType: 'mouse' });

  it('turns when dragged, by key and by double click, and looks at the mouse', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(recorder().ctx as never);
    vi.spyOn(HTMLCanvasElement.prototype, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, width: 300, height: 320 } as DOMRect);
    let last: PortraitFrame | undefined;
    const view = new PortraitRenderer(registry, { ...portraitArt, draw: (_c, _ch, f) => void (last = f) }, { animate: false });
    document.body.append(view.canvas);
    view.mount(document.body);
    await view.render(createCharacter(registry));
    const wait = (seconds: number) => { for (let i = 0; i < seconds * 60; i++) view.update(1 / 60); };

    window.dispatchEvent(pointer('pointermove', 900, 115));
    wait(1);
    expect(last!.lookX).toBeGreaterThan(0.3);

    view.canvas.dispatchEvent(pointer('pointerdown', 100));
    view.canvas.dispatchEvent(pointer('pointermove', 200));
    expect(view.turn).toBeCloseTo(90);
    wait(1);
    view.canvas.dispatchEvent(pointer('pointerup', 200));
    wait(1);
    expect(view.turn).toBeCloseTo(90, 0);
    view.canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }));
    wait(2);
    expect(view.turn).toBeCloseTo(75, 0);
    view.canvas.dispatchEvent(new MouseEvent('dblclick'));
    wait(2);
    expect(Math.cos((view.turn * Math.PI) / 180)).toBeCloseTo(1, 3);
    view.setTurn(180, true);
    expect(last!.yaw).toBeCloseTo(Math.PI);

    view.dispose();
    view.canvas.dispatchEvent(pointer('pointerdown', 100));
    view.canvas.dispatchEvent(pointer('pointermove', 200));
    expect(view.turn).toBeCloseTo(180);
  });

  it('leaves the pointer alone when not interactive', () => {
    const view = new PortraitRenderer(registry, portraitArt, { animate: false, interactive: false });
    view.mount(document.createElement('div'));
    view.canvas.dispatchEvent(pointer('pointerdown', 100));
    view.canvas.dispatchEvent(pointer('pointermove', 200));
    expect(view.turn).toBe(0);
    expect(view.viewOptions).not.toContain('lookAtPointer');
  });
});

describe('skin on portraits', () => {
  const c = wearing({ body: 'body.average' });
  const body = bodyLook(c);
  const solid: Tile = { side: 8, data: new Uint8ClampedArray(8 * 8 * 4).fill(255) };
  const place = (area: 'face' | 'neck' | 'torso' | 'leftArm' | 'rightArm', x: number, y: number, yaw: number, more = {}) => {
    const surface = area === 'face' ? headSurface(c, body) : bodySurface(body);
    const patch = lay(solid, { design: 'tattoo.sun', size: 6, ...more }, spotOf({ area, x, y }, body, surface)!, new Seen(surface, viewAt(yaw)), 1);
    if (!patch) return null;
    let [n, sum, left, right] = [0, 0, Infinity, -Infinity];
    for (let i = 0; i < patch.data.length / 4; i++) {
      if (!patch.data[i * 4 + 3]) continue;
      const px = patch.x + (i % patch.width);
      (n++), (sum += px), (left = Math.min(left, px)), (right = Math.max(right, px));
    }
    return { n, x: sum / n, left, right };
  };

  it('keeps the size of a design, narrows it toward the edge and hides it behind', () => {
    const front = place('torso', 0, 0.25, 0)!;
    expect(front.x).toBeCloseTo(450, -1);
    expect(front.right - front.left).toBeGreaterThan(55);
    expect(front.right - front.left).toBeLessThan(68);
    const turned = place('torso', 0, 0.25, 1)!;
    expect(turned.x).toBeGreaterThan(front.x + 30);
    expect(turned.n).toBeLessThan(front.n * 0.85);
    expect(place('torso', 0, 0.25, Math.PI)).toBeNull();
    expect(place('torso', 0.5, 0.25, 0)).toBeNull();
    expect(place('torso', 0.5, 0.25, Math.PI)!.n).toBeGreaterThan(front.n * 0.9);
  });

  it('puts the left arm on the viewer\'s right, and keeps arms and chest apart', () => {
    expect(place('leftArm', -0.13, 0.24, 0)!.x).toBeGreaterThan(600);
    expect(place('rightArm', 0.13, 0.24, 0)!.x).toBeLessThan(300);
    const chest = place('torso', 0.2, 0.4, 0, { size: 19 })!;
    const arm = place('leftArm', -0.25, 0.26, 0, { size: 19 })!;
    expect(chest.right).toBeLessThan(arm.left);
  });

  it('goes all the way round an arm with a band', () => {
    const band = { design: 'tattoo.band' };
    for (const yaw of [0, 1, -1.5, Math.PI]) expect(place('leftArm', 0, 0.3, yaw, band) ?? place('rightArm', 0, 0.3, yaw, band)).not.toBeNull();
    const side = place('rightArm', 0, 0.3, Math.PI / 2, band)!;
    expect(side.right - side.left).toBeGreaterThan(100);
  });

  it('has a place for all that is on the bust, and none for legs', () => {
    for (const { places } of PLACEHOLDER_SKIN.designs) {
      for (const p of places) {
        const spot = spotOf(p, body, p.area === 'face' ? headSurface(c, body) : bodySurface(body));
        if (/Leg/.test(p.area)) expect(spot).toBeNull();
        else expect([spot!.angle, spot!.y].every(Number.isFinite)).toBe(true);
      }
    }
  });

  it('draws details over the skin with their opacity, and only once while nothing moves', () => {
    const put = vi.fn();
    vi.stubGlobal('ImageData', class {});
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => new Proxy({}, {
      get: (_t, name) => name === 'getImageData' ? (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4).fill(200) }) : name === 'putImageData' ? put : () => ({ addColorStop() {} }),
      set: () => true,
    })) as never);
    vi.stubGlobal('Path2D', class {});
    const marked = { ...c, skin: { details: [{ design: 'tattoo.moon', area: 'face' as const, x: 0.1, y: 0.5, size: 2.3, opacity: 0.4 }] } };
    const picture = draw(marked);
    expect(picture).toContain('globalAlpha=0.4\ndrawImage(');
    draw(marked);
    expect(put).toHaveBeenCalledTimes(1);
    draw(marked, { yaw: 0.5 });
    expect(put).toHaveBeenCalledTimes(2);
    expect(draw(marked, { yaw: Math.PI })).not.toContain('drawImage(');
  });

  it('shows every kind of makeup, stronger or weaker, on any mouth', () => {
    for (const { id, palette } of PLACEHOLDER_SKIN.makeup) {
      const worn = (strength: number, expression?: string) => draw({ ...c, skin: { makeup: { [id]: { color: palette[0]!, strength } } } }, {}, expression);
      expect(new Set([draw(c), worn(0.3), worn(1)]).size, id).toBe(3);
      expect(worn(1, 'laugh'), id).not.toBe(draw(c, {}, 'laugh'));
    }
  });
});
