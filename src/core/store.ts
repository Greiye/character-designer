import {
  applySet,
  createCharacter,
  randomizeCharacter,
  resetCharacter,
  setPart,
  setTint,
  type RandomizeOptions,
} from './character';
import { shapeLock, type LockId } from './locks';
import { defaultFace, isPaint, type ExpressionDef, type ExpressionId } from './face';
import { pickTrait, rollPersonality, type PersonalityDef, type RollTableId } from './personality';
import { defaultStats, randomStats, setStat, type StatId, type StatsDef } from './stats';
import { randomShape, setShapeValue, type LikenessData, type ShapeId, type ShapeSliderDef } from './shape';
import { MAX_SKIN_DETAILS, newDetail, randomSkin, tidyDetail, tidySkin, type MakeupId, type MakeupValue, type SkinData, type SkinDef, type SkinDesignId, type SkinDetail, type SkinPlace } from './skin';
import { setPiece } from './pieces';
import { addOutfit, removeOutfit, renameOutfit, replaceOutfit, syncOutfit, wearOutfit } from './outfits';
import type { PoseDef, PoseId } from './pose';
import type { PartRegistry } from './registry';
import { createRng, randomSeed } from './rng';
import type { CategoryId, CharacterData, OutfitId, PartId, PieceId, SlotId, TintChannelId } from './types';

export type Listener = (character: CharacterData) => void;

export interface StoreOptions {
  /** Roll tables. With them, randomize also rolls a personality. */
  personality?: PersonalityDef;
  /** Point-buy rules. With them, characters carry stats and randomize spends the pool. */
  stats?: StatsDef;
  /** Expressions the art pack draws. With them, characters carry a face. */
  expressions?: ExpressionDef[];
  /** Face sliders. With them, randomize also picks a face shape. */
  shape?: ShapeSliderDef[];
  /** Poses the art packs have. Without them any clip name is taken. */
  poses?: PoseDef[];
  /** Skin designs and makeup. With them, characters can have tattoos, scars, freckles, moles and makeup. */
  skin?: SkinDef;
}

/** Holds the character being edited and tells renderers and UI when it changes. */
export class CharacterStore {
  private current: CharacterData;
  private readonly listeners = new Set<Listener>();
  readonly personality: PersonalityDef | undefined;
  readonly stats: StatsDef | undefined;
  readonly expressions: ExpressionDef[] | undefined;
  readonly shape: ShapeSliderDef[] | undefined;
  readonly poses: PoseDef[] | undefined;
  readonly skin: SkinDef | undefined;

  constructor(
    readonly registry: PartRegistry,
    initial?: CharacterData,
    options: StoreOptions = {},
  ) {
    this.personality = options.personality;
    this.stats = options.stats;
    this.expressions = options.expressions;
    this.shape = options.shape;
    this.poses = options.poses;
    this.skin = options.skin;
    this.current = this.complete(initial ?? createCharacter(registry));
  }

  /** Adds stats and face when the store has rules for them and the character lacks them, and keeps the worn outfit up to date. */
  private complete(character: CharacterData): CharacterData {
    let next = syncOutfit(this.registry, character);
    if (this.stats && !next.stats) next = { ...next, stats: defaultStats(this.stats) };
    if (this.expressions && !next.face) next = { ...next, face: defaultFace(this.expressions) };
    return next;
  }

  get(): CharacterData {
    return this.current;
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  set(next: CharacterData): void {
    next = this.complete(next);
    this.current = next;
    for (const listener of this.listeners) listener(next);
  }

  setPart(slot: SlotId, part: PartId | null): void {
    this.set(setPart(this.registry, this.current, slot, part));
  }

  /** Put on or take off one piece of a part, e.g. the left shoulder. */
  setPiece(piece: PieceId, on: boolean): void {
    this.set(setPiece(this.registry, this.current, piece, on));
  }

  /** Put on a whole set of the registry in one step. */
  applySet(id: string): void {
    this.set(applySet(this.registry, this.current, id));
  }

  setTint(channel: TintChannelId, color: string): void {
    this.set(setTint(this.registry, this.current, channel, color));
  }

  rename(name: string): void {
    this.set({ ...this.current, name, updated: new Date().toISOString() });
  }

  /** Appearance back to defaults; name and personality stay. */
  reset(): void {
    this.set(resetCharacter(this.registry, this.current, this.expressions?.[0]?.id));
  }

  /** Random appearance, plus a fresh personality when roll tables are set. */
  randomize(seed: number = randomSeed(), options?: RandomizeOptions): void {
    const rng = createRng(seed);
    const next = randomizeCharacter(this.registry, this.current, rng, options);
    delete next.model; // someone new, made of the maker's own parts
    const open = (lock: LockId) => !options?.locks?.has(lock);
    if (this.personality && open('personality')) next.personality = rollPersonality(this.personality, rng);
    if (this.stats && open('stats')) next.stats = randomStats(this.stats, rng);
    if (this.expressions?.length && open('expression')) {
      const pick = this.expressions[Math.floor(rng() * this.expressions.length)]!;
      next.face = { ...(next.face ?? defaultFace(this.expressions)), expression: pick.id };
    }
    if (this.shape) {
      const kept = this.shape.filter((d) => !open(shapeLock(d.category))).map((d) => d.id);
      const old = Object.entries(this.current.shape ?? {}).filter(([id]) => kept.includes(id));
      const rolled = Object.entries(randomShape(this.shape, rng)).filter(([id]) => !kept.includes(id));
      if (kept.length < this.shape.length) next.shape = Object.fromEntries([...old, ...rolled]);
      if (open('shape')) delete next.likeness; // a random person is not the scanned one
    }
    if (this.skin && open('skin')) {
      const skin = randomSkin(this.skin, rng);
      delete next.skin;
      if (skin) next.skin = skin;
    }
    this.set(next);
  }

  /** Save the clothes the character has on as a new outfit, and wear it. */
  addOutfit(name: string): void {
    this.set(addOutfit(this.registry, this.current, name));
  }

  /** Change into a saved outfit. */
  wearOutfit(id: OutfitId): void {
    this.set(wearOutfit(this.registry, this.current, id));
  }

  /** Put the clothes the character has on into a saved outfit, and wear that one. */
  replaceOutfit(id: OutfitId): void {
    this.set(replaceOutfit(this.registry, this.current, id));
  }

  renameOutfit(id: OutfitId, name: string): void {
    this.set(renameOutfit(this.current, id, name));
  }

  removeOutfit(id: OutfitId): void {
    this.set(removeOutfit(this.current, id));
  }

  /** The clip to rest in, or null to just stand. */
  setPose(pose: PoseId | null): void {
    if (pose !== null && this.poses && !this.poses.some((p) => p.id === pose)) throw new Error(`Unknown pose "${pose}"`);
    const { pose: _old, ...rest } = this.current;
    this.set({ ...rest, ...(pose ? { pose } : {}), updated: new Date().toISOString() });
  }

  /** Move one slider. */
  setShape(id: ShapeId, value: number): void {
    if (!this.shape) throw new Error('This store has no face sliders');
    this.set({ ...this.current, shape: setShapeValue(this.shape, this.current.shape, id, value), updated: new Date().toISOString() });
  }

  /** The sliders of one tab back to 0: the face's, or those of a `category`. */
  resetShape(category?: CategoryId): void {
    const { shape: old = {}, ...rest } = this.current;
    const other = Object.entries(old).filter(([id]) => this.shape?.find((d) => d.id === id)?.category !== category);
    this.set({ ...rest, ...(other.length ? { shape: Object.fromEntries(other) } : {}), updated: new Date().toISOString() });
  }

  private setSkin(skin: SkinData): void {
    const { skin: _old, ...rest } = this.current;
    const tidy = tidySkin(skin);
    this.set({ ...rest, ...(tidy ? { skin: tidy } : {}), updated: new Date().toISOString() });
  }

  /** Put a tattoo, scar, freckles or mole on the skin. Returns its index. */
  addSkinDetail(design: SkinDesignId, place?: SkinPlace): number {
    const def = this.skin?.designs.find((d) => d.id === design);
    if (!def) throw new Error(`Unknown skin detail "${design}"`);
    return this.insertSkinDetail(newDetail(def, place));
  }

  /** Put a finished detail on, over the others. Returns its index. */
  insertSkinDetail(detail: SkinDetail): number {
    const details = this.current.skin?.details ?? [];
    if (details.length >= MAX_SKIN_DETAILS) throw new Error(`A character can have up to ${MAX_SKIN_DETAILS} skin details`);
    this.setSkin({ ...this.current.skin, details: [...details, tidyDetail(detail)] });
    return details.length;
  }

  /** Move or change one detail. */
  setSkinDetail(index: number, change: Partial<SkinDetail>): void {
    const details = this.current.skin?.details ?? [];
    if (!details[index]) throw new Error(`No skin detail ${index}`);
    this.setSkin({ ...this.current.skin, details: details.map((d, i) => (i === index ? tidyDetail({ ...d, ...change }) : d)) });
  }

  removeSkinDetail(index: number): void {
    this.setSkin({ ...this.current.skin, details: (this.current.skin?.details ?? []).filter((_, i) => i !== index) });
  }

  /** Put on or change one kind of makeup, or take it off with null. */
  setMakeup(id: MakeupId, value: MakeupValue | null): void {
    if (!this.skin?.makeup.some((m) => m.id === id)) throw new Error(`Unknown makeup "${id}"`);
    const { [id]: _old, ...rest } = this.current.skin?.makeup ?? {};
    const strength = value ? Math.round(Math.min(1, Math.max(0, value.strength)) * 100) / 100 : 0;
    this.setSkin({ ...this.current.skin, makeup: value ? { ...rest, [id]: { color: value.color, strength } } : rest });
  }

  /** Put a face scan on the character, or take it off with null. */
  setLikeness(likeness: LikenessData | null): void {
    const { likeness: _old, ...rest } = this.current;
    this.set({ ...rest, ...(likeness ? { likeness } : {}), updated: new Date().toISOString() });
  }

  /** Point-buy: set one stat. Throws when out of range or over budget. */
  setStat(stat: StatId, value: number): void {
    if (!this.stats) throw new Error('This store has no stats');
    const values = this.current.stats ?? defaultStats(this.stats);
    this.set({ ...this.current, stats: setStat(this.stats, values, stat, value), updated: new Date().toISOString() });
  }

  /** All stats back to base, refunding the pool. */
  resetStats(): void {
    if (!this.stats) throw new Error('This store has no stats');
    this.set({ ...this.current, stats: defaultStats(this.stats), updated: new Date().toISOString() });
  }

  setExpression(expression: ExpressionId): void {
    if (this.expressions && !this.expressions.some((e) => e.id === expression)) {
      throw new Error(`Unknown expression "${expression}"`);
    }
    const face = { ...(this.current.face ?? defaultFace(this.expressions)), expression };
    this.set({ ...this.current, face, updated: new Date().toISOString() });
  }

  /** Set the painted face layer (PNG data URL), or clear it with null. */
  setPaint(paint: string | null): void {
    if (paint !== null && !isPaint(paint)) throw new Error('Face paint must be a PNG data URL under the size limit');
    const { paint: _old, ...rest } = this.current.face ?? defaultFace(this.expressions);
    const face = paint ? { ...rest, paint } : rest;
    this.set({ ...this.current, face, updated: new Date().toISOString() });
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
