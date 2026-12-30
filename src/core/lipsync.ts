/**
 * Lip sync from sound: hears which mouth shape a recording needs at each
 * moment, for any renderer `FaceAnimator` drives.
 *
 * Adapted from CharacterStudio's `src/library/lipsync.js`
 * (https://github.com/M3-org/CharacterStudio), Copyright (c) 2022 Atlas
 * Foundation, MIT; see THIRD_PARTY_LICENSES.md. It keeps the idea (energy per
 * frequency band, silence shuts the mouth); the bands and rules are our own,
 * for this maker's three open mouths.
 */
import type { Viseme } from './animator';

const FFT_SIZE = 1024;
/** Quieter than this (root mean square) is silence. */
const SILENCE = 0.01;
/** Hz: the first formant of a closed vowel, that of an open one, the gap "e" and "i" leave, and their second formant. */
const LOW = [80, 620] as const;
const OPEN = [620, 1300] as const;
const GAP = [900, 1700] as const;
const BRIGHT = [1700, 3400] as const;

/** The mouth for a spectrum in dB, as `AnalyserNode.getFloatFrequencyData` gives it (bins from 0 Hz to half the sample rate). */
export function visemeFromSpectrum(spectrum: ArrayLike<number>, sampleRate: number): Viseme {
  const bin = (hz: number) => Math.min(spectrum.length - 1, Math.round((hz * 2 * spectrum.length) / sampleRate));
  const energy = ([from, to]: readonly [number, number]) => {
    let sum = 0;
    for (let i = bin(from); i <= bin(to); i++) sum += 10 ** (spectrum[i]! / 10);
    return 10 * Math.log10(sum + 1e-12);
  };
  if (energy(OPEN) > energy(LOW) - 10) return 'a';
  return energy(BRIGHT) > energy(GAP) + 1 ? 'e' : 'o';
}

/** Loudness of samples from -1 to 1. */
export function loudness(samples: ArrayLike<number>): number {
  let sum = 0;
  for (let i = 0; i < samples.length; i++) sum += samples[i]! ** 2;
  return samples.length ? Math.sqrt(sum / samples.length) : 0;
}

/** Plays a sound file and calls `mouth` with each shape as it is heard. */
export class LipSync {
  private context: AudioContext | null = null;
  private source: AudioBufferSourceNode | null = null;
  private frame = 0;
  /** Counts `play` and `stop`, so a file still being read knows it is no longer wanted. */
  private turn = 0;

  constructor(private readonly mouth: (viseme: Viseme) => void) {}

  /** Resolves when the sound has ended or was stopped. Rejects when the browser can't read it. Call it from a click: browsers keep pages silent before one. */
  async play(data: ArrayBuffer): Promise<void> {
    this.stop();
    const turn = this.turn;
    const context = (this.context ??= new AudioContext());
    void context.resume();
    const buffer = await context.decodeAudioData(data);
    if (turn !== this.turn) return;
    const analyser = context.createAnalyser();
    analyser.fftSize = FFT_SIZE;
    analyser.smoothingTimeConstant = 0.5;
    const source = (this.source = context.createBufferSource());
    source.buffer = buffer;
    source.connect(analyser).connect(context.destination);
    const samples = new Float32Array(FFT_SIZE);
    const spectrum = new Float32Array(analyser.frequencyBinCount);
    const listen = () => {
      this.frame = requestAnimationFrame(listen);
      analyser.getFloatTimeDomainData(samples);
      if (loudness(samples) < SILENCE) return this.mouth('closed');
      analyser.getFloatFrequencyData(spectrum);
      this.mouth(visemeFromSpectrum(spectrum, context.sampleRate));
    };
    await new Promise<void>((resolve) => {
      source.onended = () => {
        analyser.disconnect();
        if (this.source === source) this.stop();
        resolve();
      };
      source.start();
      listen();
    });
  }

  /** Silence, and the mouth back to the expression's own. */
  stop(): void {
    this.turn++;
    cancelAnimationFrame(this.frame);
    const { source } = this;
    this.source = null;
    if (!source) return;
    source.stop();
    source.disconnect();
    this.mouth('rest');
  }

  dispose(): void {
    this.stop();
    void this.context?.close();
    this.context = null;
  }
}
