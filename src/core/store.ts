import {
  createCharacter,
  randomizeCharacter,
  resetCharacter,
  setPart,
  setTint,
  type RandomizeOptions,
} from './character';
import type { PartRegistry } from './registry';
import { createRng, randomSeed } from './rng';
import type { CharacterData, PartId, SlotId, TintChannelId } from './types';

export type Listener = (character: CharacterData) => void;

/** Holds the character being edited and tells renderers and UI when it changes. */
export class CharacterStore {
  private current: CharacterData;
  private readonly listeners = new Set<Listener>();

  constructor(
    readonly registry: PartRegistry,
    initial?: CharacterData,
  ) {
    this.current = initial ?? createCharacter(registry);
  }

  get(): CharacterData {
    return this.current;
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  set(next: CharacterData): void {
    this.current = next;
    for (const listener of this.listeners) listener(next);
  }

  setPart(slot: SlotId, part: PartId | null): void {
    this.set(setPart(this.registry, this.current, slot, part));
  }

  setTint(channel: TintChannelId, color: string): void {
    this.set(setTint(this.registry, this.current, channel, color));
  }

  rename(name: string): void {
    this.set({ ...this.current, name, updated: new Date().toISOString() });
  }

  reset(): void {
    this.set(resetCharacter(this.registry, this.current));
  }

  randomize(seed: number = randomSeed(), options?: RandomizeOptions): void {
    this.set(randomizeCharacter(this.registry, this.current, createRng(seed), options));
  }
}
