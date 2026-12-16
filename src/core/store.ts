import {
  createCharacter,
  randomizeCharacter,
  resetCharacter,
  setPart,
  setTint,
  type RandomizeOptions,
} from './character';
import { pickTrait, rollPersonality, type PersonalityDef, type RollTableId } from './personality';
import type { PartRegistry } from './registry';
import { createRng, randomSeed } from './rng';
import type { CharacterData, PartId, SlotId, TintChannelId } from './types';

export type Listener = (character: CharacterData) => void;

export interface StoreOptions {
  /** Roll tables. With them, randomize also rolls a personality. */
  personality?: PersonalityDef;
}

/** Holds the character being edited and tells renderers and UI when it changes. */
export class CharacterStore {
  private current: CharacterData;
  private readonly listeners = new Set<Listener>();
  readonly personality: PersonalityDef | undefined;

  constructor(
    readonly registry: PartRegistry,
    initial?: CharacterData,
    options: StoreOptions = {},
  ) {
    this.personality = options.personality;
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

  /** Appearance back to defaults; name and personality stay. */
  reset(): void {
    this.set(resetCharacter(this.registry, this.current));
  }

  /** Random appearance, plus a fresh personality when roll tables are set. */
  randomize(seed: number = randomSeed(), options?: RandomizeOptions): void {
    const rng = createRng(seed);
    const next = randomizeCharacter(this.registry, this.current, rng, options);
    if (this.personality) next.personality = rollPersonality(this.personality, rng);
    this.set(next);
  }

  /** Roll every table, or only the ones named, keeping the other traits. */
  rollPersonality(only?: RollTableId[], seed: number = randomSeed()): void {
    const def = this.requirePersonality();
    this.set({
      ...this.current,
      personality: rollPersonality(def, createRng(seed), this.current.personality, only),
      updated: new Date().toISOString(),
    });
  }

  /** Choose a table entry by hand. */
  pickTrait(table: RollTableId, entry: string): void {
    const def = this.requirePersonality();
    this.set({
      ...this.current,
      personality: pickTrait(def, this.current.personality, table, entry),
      updated: new Date().toISOString(),
    });
  }

  private requirePersonality(): PersonalityDef {
    if (!this.personality) throw new Error('This store has no roll tables');
    return this.personality;
  }
}
