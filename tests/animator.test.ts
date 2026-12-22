import { describe, expect, it, vi } from 'vitest';
import { FaceAnimator, visemesFor, type FaceState } from '../src/core';

describe('visemesFor', () => {
  it('opens on vowels, shuts on m/b/p, pauses on punctuation', () => {
    const frames = visemesFor('Hi mom!');
    expect(frames.map((f) => f.viseme)).toEqual(['closed', 'e', 'closed', 'o', 'closed', 'rest']);
    expect(frames.every((f) => f.duration >= 0)).toBe(true);
    expect(frames.find((f) => f.viseme === 'rest')!.duration).toBeGreaterThan(200);
  });

  it('merges repeats and ends at rest', () => {
    const frames = visemesFor('aaa');
    expect(frames).toHaveLength(2);
    expect(frames[1]!.viseme).toBe('rest');
  });
});

describe('FaceAnimator', () => {
  const setup = () => {
    vi.useFakeTimers();
    const states: FaceState[] = [];
    const expressions: (string | null)[] = [];
    const target = { setFaceState: (s: FaceState) => states.push(s), setExpression: (e: string | null) => expressions.push(e) };
    const animator = new FaceAnimator(target, { random: () => 0, blinkEvery: [1, 1] });
    return { animator, states, expressions };
  };

  it('talks through the frames and returns to rest', async () => {
    const { animator, states } = setup();
    const done = animator.talk('Hello there');
    expect(states[0]!.mouth).not.toBe('rest');
    await vi.runAllTimersAsync();
    await done;
    expect(states.at(-1)!.mouth).toBe('rest');
    expect(new Set(states.map((s) => s.mouth)).size).toBeGreaterThan(2);
    vi.useRealTimers();
  });

  it('blinks on its own and reacts with a temporary expression', async () => {
    const { animator, states, expressions } = setup();
    animator.start();
    await vi.advanceTimersByTimeAsync(1200);
    expect(states.some((s) => s.blink === 1)).toBe(true);
    expect(states.at(-1)!.blink).toBe(0);
    void animator.react('angry', 500);
    expect(expressions).toEqual(['angry']);
    await vi.advanceTimersByTimeAsync(600);
    expect(expressions).toEqual(['angry', null]);
    animator.stop();
    vi.useRealTimers();
  });
});
