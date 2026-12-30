import { describe, expect, it, vi } from 'vitest';
import { FaceAnimator, loudness, visemeFromSpectrum } from '../src/core';

const RATE = 44100;
/** A voice's spectrum in dB: peaks at the formants, falling off around them. */
const vowel = (...formants: [hz: number, db: number][]) =>
  Array.from({ length: 512 }, (_, i) => Math.max(-100, ...formants.map(([hz, db]) => db - Math.abs((i * RATE) / 1024 - hz) / 12)));

describe('visemeFromSpectrum', () => {
  it('tells open, wide and round vowels apart', () => {
    expect(visemeFromSpectrum(vowel([750, -30], [1250, -34], [2600, -55]), RATE)).toBe('a');
    expect(visemeFromSpectrum(vowel([300, -28], [2300, -42], [2950, -46]), RATE)).toBe('e');
    expect(visemeFromSpectrum(vowel([330, -28], [800, -44], [2400, -75]), RATE)).toBe('o');
  });

  it('does not depend on how loud the voice is', () => {
    for (const quieter of [0, 20]) expect(visemeFromSpectrum(vowel([750, -30 - quieter], [1250, -34 - quieter]), RATE)).toBe('a');
  });
});

it('measures loudness', () => {
  expect(loudness([])).toBe(0);
  expect(loudness([0.5, -0.5, 0.5, -0.5])).toBeCloseTo(0.5);
});

it('FaceAnimator.mouth takes over from a spoken line', async () => {
  vi.useFakeTimers();
  const mouths: unknown[] = [];
  const animator = new FaceAnimator({ setFaceState: (s) => mouths.push(s.mouth), setExpression: () => {} }, { blink: false });
  const line = animator.talk('Hello there');
  animator.mouth('a');
  await line;
  await vi.runAllTimersAsync();
  expect(mouths.at(-1)).toBe('a');
  vi.useRealTimers();
});
