import { ALICE_PARTS, SCHOOL, SCHOOL_TINTS } from '../alice/character';
import { BODY_GROUPS, BODY_PARTS, DEFAULT_BODY } from './bodies';
import type { PieceDef, RegistryDef } from '../../core/types';

const clothes = (top: string, bottom = 'bottom.pants') => ({ top, bottom, shoes: 'shoes.basic', gloves: null });
const UNIFORM = { top: 'top.field', bottom: 'bottom.cargo', shoes: 'shoes.boots', gloves: 'gloves.fingerless' };
const SOLDIER = {
  ...UNIFORM,
  hat: 'hat.helmet',
  chest: 'chest.soldier',
  shoulders: 'shoulders.soldier',
  arms: 'arms.soldier',
  belt: 'belt.soldier',
  legs: 'legs.soldier',
  back: 'back.pack',
};
/** Angular plates with cracks over a hoodie, from Mike's concept sheet. */
export const CRACKED = {
  top: 'top.hoodie', bottom: 'bottom.cargo', shoes: 'shoes.boots', gloves: null, hat: null,
  chest: 'chest.plates', shoulders: 'shoulders.tiered', arms: 'arms.bracers', belt: null, legs: 'legs.tassets', back: null,
};
export const CRACKED_TINTS = { armor: '#8c3135', outfitPrimary: '#4d4c4f', outfitSecondary: '#3a393c', pants: '#574d47', shoes: '#393433', straps: '#2f2c2d' };
/** The PSX heroine's clothes and colors. */
const WAYFARER = { top: 'top.laced', bottom: 'bottom.fitted', shoes: 'shoes.laced', gloves: 'gloves.long', neck: 'acc.scarf' };
const WAYFARER_TINTS = { outfitPrimary: '#2f6b5e', outfitSecondary: '#d8b25a', pants: '#4a3f52', shoes: '#6e4528', gloves: '#7d5535', straps: '#4d3122', accent: '#c8452f' };
/** Salvaged gear over the field uniform: everything in it comes off by itself. */
const SCAVENGER = {
  ...UNIFORM,
  hat: 'hat.flaps', glasses: 'glasses.goggles', mask: 'mask.respirator',
  chest: null, shoulders: null, arms: null, belt: 'belt.tools', legs: null, back: 'back.salvager',
};
/** Muted cloth with one accent. */
const scavengerTints = (coat: string, trousers: string, leather: string, hard: string, accent: string) => ({
  outfitPrimary: coat, outfitSecondary: leather, pants: trousers, shoes: leather, gloves: leather, straps: leather, armor: hard, accent,
});
export const NO_ARMOR = { hat: null, chest: null, shoulders: null, arms: null, belt: null, legs: null, back: null };
export const VILLAGER = { top: 'top.vest', bottom: 'bottom.patched', shoes: 'shoes.leather', gloves: null, chest: 'chest.apron', hat: null, shoulders: null, arms: null, belt: null, legs: null, back: null };
export const VILLAGER_TINTS = { outfitPrimary: '#5e4e33', outfitSecondary: '#b3aa92', straps: '#806757', pants: '#6b5346', shoes: '#54402f' };
/** Swimwear, and what goes over it. It is left out of Randomize, so nobody turns up in armor and flip-flops. */
const BEACH = { tags: ['beach'], random: false };
const SWIM = ['#e2557f', '#2a9fb0', '#8fce3a', '#f2b63c', '#d9402f', '#2b5fb8', '#22242c', '#f4f1e8'];
const TRUNKS = ['#2f8f5b', '#c8452f', '#2b6fc2', '#d9b98a', '#f2b63c', '#22242c', '#e2557f', '#f4f1e8'];
const DENIM = ['#4f7196', '#7f9fbf', '#2f4563', '#22242c', '#e8e4d8', '#8b5a4a'];
/** Dresses are a top and a skirt cut from one piece: in the same color they read as one. */
const DRESS = ['#7a6bb0', '#8b1e2d', '#1f6f78', '#22242c', '#d98aa0', '#2d5a3d', '#c9a227', '#f4f1e8'];
const dressy = (channel: string) => ({ palettes: { [channel]: DRESS } });
const dress = (top: string, bottom: string, color: string, shoes: string) => ({ parts: clothes(top, bottom), tints: { outfitPrimary: color, pants: color, outfitSecondary: '#f4f1e8', shoes } });
const swimTop = { palettes: { outfitPrimary: SWIM } };
const swimBottom = { palettes: { pants: TRUNKS } };
const beachSet = (id: string, label: string, parts: { top: string; bottom: string; shoes: string; hat?: string; glasses?: string }, tints: Record<string, string>) => ({
  id: `beach-${id}`, label, category: 'outfit', parts: { ...NO_ARMOR, gloves: null, glasses: null, ...parts }, tints,
});

/** One piece for each side of the body, the character's own left and right. */
const leftRight = (id: string, group?: string): PieceDef[] =>
  (['Left', 'Right'] as const).map((label) => ({ id: `${id}.${label.toLowerCase()}`, label, ...(group ? { group } : {}) }));

const soldierTints = (plates: string, cloth: string, straps: string) => ({
  armor: plates,
  outfitPrimary: cloth,
  outfitSecondary: straps,
  pants: cloth,
  gloves: straps,
  shoes: straps,
  straps,
});

/**
 * Placeholder registry: the slot list, the option list and the color
 * channels. Swap the art later without touching this file, as long as the
 * new art pack uses the same part ids.
 */
export const placeholderRegistry: RegistryDef = {
  id: 'placeholder',
  version: 8,
  categories: [
    { id: 'race', label: 'Race' },
    { id: 'hair', label: 'Hair' },
    { id: 'face', label: 'Face' },
    { id: 'outfit', label: 'Clothes', wardrobe: true },
    { id: 'armor', label: 'Armor', wardrobe: true },
    { id: 'body', label: 'Body Type' },
    { id: 'extras', label: 'Accessories', wardrobe: true },
  ],
  slots: [
    // Size, ears, face shape and skin tones; see races.ts. Any race goes with any body type.
    { id: 'race', label: 'Race', category: 'race', defaultPart: 'race.human', tintChannels: ['skin'] },
    { id: 'heritage', label: 'Human heritage', category: 'race', optional: true, hideable: false, emptyChance: 0.2, tintChannels: ['skin', 'hair', 'eyes'] },
    { id: 'hair', label: 'Hairstyle', category: 'hair', defaultPart: 'hair.crop', hideable: true, tintChannels: ['hair'] },
    { id: 'eyes', label: 'Eyes', category: 'face', defaultPart: 'eyes.round', tintChannels: ['eyes'] },
    { id: 'brows', label: 'Brows', category: 'face', defaultPart: 'brows.soft', tintChannels: ['hair'] },
    { id: 'mouth', label: 'Mouth', category: 'face', defaultPart: 'mouth.smile' },
    { id: 'beard', label: 'Facial hair', category: 'hair', optional: true, tintChannels: ['hair'] },
    // Clothes: painted onto the body in 3D, in this order.
    { id: 'bottom', label: 'Bottom', category: 'outfit', defaultPart: 'bottom.pants', tintChannels: ['pants'] },
    { id: 'top', label: 'Top', category: 'outfit', defaultPart: 'top.jacket', tintChannels: ['outfitPrimary', 'outfitSecondary', 'accent'] },
    { id: 'shoes', label: 'Shoes', category: 'outfit', defaultPart: 'shoes.basic', tintChannels: ['shoes'] },
    { id: 'gloves', label: 'Gloves', category: 'outfit', optional: true, emptyChance: 0.7, tintChannels: ['gloves'] },
    // Armor: meshes worn over the clothes. Helmets are hats, so it is one or the other.
    { id: 'chest', label: 'Chest', category: 'armor', optional: true, emptyChance: 0.8, tintChannels: ['armor', 'straps'] },
    { id: 'shoulders', label: 'Shoulders', category: 'armor', optional: true, emptyChance: 0.8, tintChannels: ['armor'] },
    { id: 'arms', label: 'Arms', category: 'armor', optional: true, emptyChance: 0.8, tintChannels: ['armor', 'straps'] },
    { id: 'belt', label: 'Belt', category: 'armor', optional: true, emptyChance: 0.8, tintChannels: ['straps', 'armor', 'accent'] },
    { id: 'legs', label: 'Legs', category: 'armor', optional: true, emptyChance: 0.8, tintChannels: ['armor', 'straps'] },
    { id: 'back', label: 'Back', category: 'armor', optional: true, emptyChance: 0.8, tintChannels: ['straps', 'armor', 'accent'] },
    { id: 'body', label: 'Body type', category: 'body', groups: BODY_GROUPS, defaultPart: DEFAULT_BODY, tintChannels: ['skin'] },
    // One accessory per area. Each slot hangs off an attach point in the 3D pack.
    { id: 'hat', label: 'Hat or helmet', category: 'extras', optional: true, tintChannels: ['accent', 'armor', 'straps'] },
    { id: 'glasses', label: 'Glasses', category: 'extras', optional: true, tintChannels: ['accent', 'straps'] },
    { id: 'mask', label: 'Mask', category: 'extras', optional: true, emptyChance: 0.85, tintChannels: ['accent', 'armor', 'straps'] },
    { id: 'earrings', label: 'Earrings', category: 'extras', optional: true, tintChannels: ['accent'] },
    { id: 'neck', label: 'Necklace', category: 'extras', optional: true, tintChannels: ['accent'] },
  ],
  parts: [
    { id: 'race.human', slot: 'race', label: 'Human' },
    { id: 'race.elf', slot: 'race', label: 'Elf', palettes: { skin: ['#f4d8c6', '#fbe3d1', '#e0b08f', '#a9744f', '#b9b4cc', '#6f6690'] } },
    { id: 'race.dwarf', slot: 'race', label: 'Dwarf', palettes: { skin: ['#e3a987', '#f2d0b5', '#c68d6b', '#9a6447', '#6e4430', '#a39a94'] } },
    { id: 'race.halfling', slot: 'race', label: 'Halfling' },
    { id: 'race.orc', slot: 'race', label: 'Orc', palettes: { skin: ['#70855f', '#5a7049', '#94a878', '#7c8478', '#8a6a4c', '#4d5a4a'] } },
    { id: 'race.goblin', slot: 'race', label: 'Goblin', palettes: { skin: ['#8d9258', '#74855a', '#b3a557', '#c98a4a', '#6d8f5c', '#7fa39a'] } },
    { id: 'race.fiendkin', slot: 'race', label: 'Fiendkin', palettes: { skin: ['#a8483f', '#7d2f38', '#d9806a', '#8a5a9e', '#5a62a0', '#cdb3bd'] } },
    { id: 'race.catfolk', slot: 'race', label: 'Catfolk', palettes: { skin: ['#edc39c', '#fbe3d1', '#d79a62', '#a56b43', '#8d8a8c', '#54464a'] } },

    // Human heritages, A to Z: colors to start from, and small nudges on the face sliders (races.ts).
    { id: 'heritage.african', slot: 'heritage', label: 'African', palettes: { skin: ['#6e4430', '#8d5a3c', '#523123', '#3a231b', '#a9744f', '#c08a62'], hair: ['#1f1a1c', '#2e2220', '#4a2f22', '#c0392b', '#d9d9d9', '#4a6fa5', '#7d4fa0'], eyes: ['#3b2a2a', '#241a1a', '#6b4423'] } },
    { id: 'heritage.eastAsian', slot: 'heritage', label: 'East Asian', palettes: { skin: ['#efcdb3', '#f7e0cf', '#dfb695', '#cb9c79', '#b08263'], hair: ['#1f1a1c', '#2e2220', '#4a2f22', '#c0392b', '#d9d9d9', '#4a6fa5', '#7d4fa0'], eyes: ['#3b2a2a', '#241a1a', '#6b4423'] } },
    { id: 'heritage.european', slot: 'heritage', label: 'European', palettes: { skin: ['#f2d0b5', '#fbe3d1', '#f6d9c8', '#e3b793', '#cc9a75'], hair: ['#3b2a2a', '#1f1a1c', '#6b4423', '#a5652f', '#c0562b', '#e8c86a', '#d9d9d9', '#c0392b', '#d9d9d9', '#4a6fa5', '#7d4fa0'], eyes: ['#5a7fb0', '#3f8f6b', '#7a8a99', '#6b4423', '#3b2a2a', '#8a7440'] } },
    { id: 'heritage.indigenousAmerican', slot: 'heritage', label: 'Indigenous American', palettes: { skin: ['#b97c55', '#d09a72', '#9c6242', '#7e4c33', '#e0b48e'], hair: ['#1f1a1c', '#2e2220', '#4a2f22', '#c0392b', '#d9d9d9', '#4a6fa5', '#7d4fa0'], eyes: ['#3b2a2a', '#241a1a', '#6b4423'] } },
    { id: 'heritage.latinAmerican', slot: 'heritage', label: 'Latin American', palettes: { skin: ['#d2a07f', '#e9c4a6', '#b9825e', '#966143', '#6e4430', '#f3d6c0'], hair: ['#1f1a1c', '#3b2a2a', '#6b4423', '#a5652f', '#c0392b', '#d9d9d9', '#4a6fa5', '#7d4fa0'], eyes: ['#3b2a2a', '#6b4423', '#8a7440', '#3f8f6b'] } },
    { id: 'heritage.middleEastern', slot: 'heritage', label: 'Middle Eastern, North African', palettes: { skin: ['#d9ab8a', '#edcbb0', '#c4906e', '#a5714d', '#7f5238'], hair: ['#1f1a1c', '#3b2a2a', '#6b4423', '#c0392b', '#d9d9d9', '#4a6fa5', '#7d4fa0'], eyes: ['#3b2a2a', '#6b4423', '#8a7440', '#3f8f6b', '#7a8a99'] } },
    { id: 'heritage.pacificIslander', slot: 'heritage', label: 'Pacific Islander', palettes: { skin: ['#a56c48', '#c08a62', '#87543a', '#66402d', '#d2a07a'], hair: ['#1f1a1c', '#2e2220', '#4a2f22', '#c0392b', '#d9d9d9', '#4a6fa5', '#7d4fa0'], eyes: ['#3b2a2a', '#241a1a', '#6b4423'] } },
    { id: 'heritage.southAsian', slot: 'heritage', label: 'South Asian', palettes: { skin: ['#b98058', '#d2a37c', '#96603f', '#73462f', '#543326', '#e6c09c'], hair: ['#1f1a1c', '#2e2220', '#4a2f22', '#c0392b', '#d9d9d9', '#4a6fa5', '#7d4fa0'], eyes: ['#3b2a2a', '#241a1a', '#6b4423', '#8a7440'] } },
    { id: 'heritage.southeastAsian', slot: 'heritage', label: 'Southeast Asian', palettes: { skin: ['#c89874', '#e2ba99', '#b07e5b', '#8d5c40', '#f0d1b8'], hair: ['#1f1a1c', '#2e2220', '#4a2f22', '#c0392b', '#d9d9d9', '#4a6fa5', '#7d4fa0'], eyes: ['#3b2a2a', '#241a1a', '#6b4423'] } },

    { id: 'hair.crop', slot: 'hair', label: 'Crop' },
    { id: 'hair.spiky', slot: 'hair', label: 'Spiky' },
    { id: 'hair.bob', slot: 'hair', label: 'Bob' },
    { id: 'hair.long', slot: 'hair', label: 'Long' },
    { id: 'hair.twintails', slot: 'hair', label: 'Twin tails' },
    { id: 'hair.swept', slot: 'hair', label: 'Swept' },
    { id: 'hair.halfup', slot: 'hair', label: 'Half up, graying' },
    { id: 'hair.updo', slot: 'hair', label: 'Low bun, center part' },
    { id: 'hair.tousled', slot: 'hair', label: 'Tousled', standIn: 'hair.spiky' },
    { id: 'hair.layered', slot: 'hair', label: 'Layered' },
    { id: 'hair.mane', slot: 'hair', label: 'Wild mane', standIn: 'hair.long' },
    { id: 'hair.afro', slot: 'hair', label: 'Afro' },
    { id: 'hair.buzz', slot: 'hair', label: 'Close-cut' },

    { id: 'beard.stubble', slot: 'beard', label: 'Stubble' },
    { id: 'beard.short', slot: 'beard', label: 'Short beard' },
    { id: 'beard.full', slot: 'beard', label: 'Full beard' },

    { id: 'eyes.round', slot: 'eyes', label: 'Round' },
    { id: 'eyes.sharp', slot: 'eyes', label: 'Sharp' },
    { id: 'eyes.sleepy', slot: 'eyes', label: 'Sleepy' },
    { id: 'eyes.wide', slot: 'eyes', label: 'Wide' },
    { id: 'eyes.narrow', slot: 'eyes', label: 'Narrow' },

    { id: 'brows.soft', slot: 'brows', label: 'Soft' },
    { id: 'brows.straight', slot: 'brows', label: 'Straight' },
    { id: 'brows.stern', slot: 'brows', label: 'Stern' },
    { id: 'brows.worried', slot: 'brows', label: 'Worried' },

    { id: 'mouth.smile', slot: 'mouth', label: 'Smile' },
    { id: 'mouth.neutral', slot: 'mouth', label: 'Neutral' },
    { id: 'mouth.open', slot: 'mouth', label: 'Open' },
    { id: 'mouth.smirk', slot: 'mouth', label: 'Smirk' },

    { id: 'bottom.pants', slot: 'bottom', label: 'Pants' },
    { id: 'bottom.fitted', slot: 'bottom', label: 'Fitted pants' },
    { id: 'bottom.cargo', slot: 'bottom', label: 'Cargo pants' },
    { id: 'bottom.shorts', slot: 'bottom', label: 'Shorts' },
    { id: 'bottom.robe', slot: 'bottom', label: 'Robe skirt' },
    { id: 'bottom.skirt', slot: 'bottom', label: 'Skirt' },
    { id: 'bottom.dress', slot: 'bottom', label: 'Dress trousers' },
    { id: 'bottom.fullSkirt', slot: 'bottom', label: 'Full skirt', ...dressy('pants') },
    { id: 'bottom.midi', slot: 'bottom', label: 'Pleated midi skirt' },
    { id: 'bottom.pencil', slot: 'bottom', label: 'Pencil skirt', ...dressy('pants') },
    { id: 'bottom.gown', slot: 'bottom', label: 'Gown skirt', ...dressy('pants') },
    { id: 'bottom.patched', slot: 'bottom', label: 'Patched trousers' },
    { id: 'bottom.trunks', slot: 'bottom', label: 'Swim trunks', ...swimBottom, ...BEACH },
    { id: 'bottom.briefs', slot: 'bottom', label: 'Swim briefs', ...swimBottom, ...BEACH },
    { id: 'bottom.denim', slot: 'bottom', label: 'Denim shorts', palettes: { pants: DENIM }, ...BEACH },
    { id: 'bottom.sarong', slot: 'bottom', label: 'Sarong', ...swimBottom, ...BEACH },

    { id: 'top.tee', slot: 'top', label: 'Tee' },
    { id: 'top.jacket', slot: 'top', label: 'Jacket' },
    { id: 'top.robe', slot: 'top', label: 'Robe' },
    { id: 'top.padded', slot: 'top', label: 'Padded' },
    { id: 'top.field', slot: 'top', label: 'Field jacket' },
    { id: 'top.shirt', slot: 'top', label: 'Short-sleeve shirt' },
    { id: 'top.sweater', slot: 'top', label: 'Turtleneck' },
    { id: 'top.hoodie', slot: 'top', label: 'Hoodie' },
    { id: 'top.camisole', slot: 'top', label: 'Camisole', ...dressy('outfitPrimary') },
    { id: 'top.halter', slot: 'top', label: 'Halter top', ...dressy('outfitPrimary') },
    { id: 'top.coat', slot: 'top', label: 'Long coat and turtleneck' },
    { id: 'top.suit', slot: 'top', label: 'Suit jacket and tie' },
    { id: 'top.tuxedo', slot: 'top', label: 'Dinner jacket' },
    { id: 'top.vest', slot: 'top', label: 'Vest over shirt' },
    { id: 'top.plates', slot: 'top', label: 'Plate suit', random: false },
    { id: 'top.laced', slot: 'top', label: 'Laced coat' },
    { id: 'top.tank', slot: 'top', label: 'Tank top', ...BEACH },
    { id: 'top.openShirt', slot: 'top', label: 'Open shirt', ...swimTop, ...BEACH },
    { id: 'top.tied', slot: 'top', label: 'Tied top', ...swimTop, ...BEACH },
    { id: 'top.bikini', slot: 'top', label: 'Bikini top', ...swimTop, ...BEACH },
    { id: 'top.swimsuit', slot: 'top', label: 'One-piece swimsuit', ...swimTop, ...BEACH },
    // On the female bodies this is a plain swim band.
    { id: 'top.none', slot: 'top', label: 'No shirt', ...swimTop, ...BEACH },

    { id: 'shoes.basic', slot: 'shoes', label: 'Shoes' },
    { id: 'shoes.penny', slot: 'shoes', label: 'Penny loafers' },
    { id: 'shoes.boots', slot: 'shoes', label: 'Combat boots' },
    { id: 'shoes.leather', slot: 'shoes', label: 'Leather boots' },
    { id: 'shoes.laced', slot: 'shoes', label: 'Tall laced boots' },
    { id: 'shoes.sandals', slot: 'shoes', label: 'Sandals', ...BEACH },
    { id: 'shoes.flipflops', slot: 'shoes', label: 'Flip-flops', ...BEACH },
    { id: 'shoes.barefoot', slot: 'shoes', label: 'Barefoot', ...BEACH },

    { id: 'gloves.fingerless', slot: 'gloves', label: 'Fingerless' },
    { id: 'gloves.full', slot: 'gloves', label: 'Full' },
    { id: 'gloves.long', slot: 'gloves', label: 'Long, fingerless' },

    { id: 'chest.soldier', slot: 'chest', label: 'Soldier plate', pieces: [
      { id: 'chest.vest', label: 'Vest', base: true },
      { id: 'chest.front', label: 'Front plate' },
      { id: 'chest.belly', label: 'Belly plates' },
      { id: 'chest.back', label: 'Back plate' },
    ] },
    { id: 'chest.plates', slot: 'chest', label: 'Cracked plates', standIn: 'chest.soldier', pieces: [
      { id: 'plates.front', label: 'Front plate' },
      { id: 'plates.back', label: 'Back plate' },
      ...leftRight('plates.collar', 'Collar guards'),
    ] },
    // Only the PSX look draws it.
    { id: 'chest.apron', slot: 'chest', label: 'Work apron', random: false },
    { id: 'shoulders.soldier', slot: 'shoulders', label: 'Soldier caps', pieces: leftRight('shoulders') },
    { id: 'shoulders.tiered', slot: 'shoulders', label: 'Tiered shoulders', standIn: 'shoulders.soldier', pieces: leftRight('tiers') },
    { id: 'arms.soldier', slot: 'arms', label: 'Soldier guards', pieces: [...leftRight('elbows', 'Elbows'), ...leftRight('forearms', 'Forearms')] },
    { id: 'arms.bracers', slot: 'arms', label: 'Bracers', standIn: 'arms.soldier', pieces: leftRight('bracers', 'Bracers') },
    { id: 'belt.soldier', slot: 'belt', label: 'Pouch belt', pieces: [
      { id: 'belt.belt', label: 'Belt', base: true },
      { id: 'belt.pouches.left', label: 'Left pouches' },
      { id: 'belt.pouches.right', label: 'Right pouches' },
    ] },
    { id: 'belt.tools', slot: 'belt', label: 'Tool belt', pieces: [
      { id: 'tools.belt', label: 'Tool belt', base: true },
      { id: 'tools.flashlight', label: 'Flashlight' },
      { id: 'tools.rope', label: 'Rope coil' },
      { id: 'tools.thigh', label: 'Thigh pouch' },
    ] },
    { id: 'legs.soldier', slot: 'legs', label: 'Soldier knees', pieces: leftRight('knees', 'Knees') },
    { id: 'legs.tassets', slot: 'legs', label: 'Hip guards', standIn: null, pieces: leftRight('tassets', 'Hip guards') },
    { id: 'back.pack', slot: 'back', label: 'Backpack', pieces: [{ id: 'back.pack', label: 'Backpack', base: true }] },
    { id: 'back.salvager', slot: 'back', label: 'Salvager backpack', pieces: [
      { id: 'salvager.pack', label: 'Salvager backpack', base: true },
      { id: 'salvager.roll', label: 'Blanket roll' },
      { id: 'salvager.radio', label: 'Antenna radio' },
      { id: 'salvager.canteen', label: 'Canteen' },
      { id: 'salvager.canister', label: 'Gas canister' },
      { id: 'salvager.charm', label: 'Charm' },
    ] },

    ...ALICE_PARTS,
    ...BODY_PARTS,

    // Ids from v1's single accessory slot are kept so old files still load.
    { id: 'acc.headband', slot: 'hat', label: 'Headband' },
    { id: 'hat.cap', slot: 'hat', label: 'Cap' },
    { id: 'hat.capBack', slot: 'hat', label: 'Backwards cap' },
    { id: 'hat.sun', slot: 'hat', label: 'Sun hat', ...BEACH },
    { id: 'hat.beanie', slot: 'hat', label: 'Beanie' },
    { id: 'hat.wizard', slot: 'hat', label: 'Pointed hat' },
    { id: 'hat.helmet', slot: 'hat', label: 'Soldier helmet' },
    { id: 'hat.flaps', slot: 'hat', label: 'Ear-flap cap' },
    { id: 'hat.boonie', slot: 'hat', label: 'Boonie hat' },

    { id: 'acc.glasses', slot: 'glasses', label: 'Round' },
    { id: 'glasses.shades', slot: 'glasses', label: 'Shades' },
    { id: 'glasses.goggles', slot: 'glasses', label: 'Goggles' },

    { id: 'mask.respirator', slot: 'mask', label: 'Respirator' },
    { id: 'mask.gaiter', slot: 'mask', label: 'Neck gaiter' },
    { id: 'mask.bandana', slot: 'mask', label: 'Bandana' },

    { id: 'earrings.studs', slot: 'earrings', label: 'Studs' },
    { id: 'earrings.hoops', slot: 'earrings', label: 'Hoops' },

    { id: 'acc.scarf', slot: 'neck', label: 'Scarf' },
    { id: 'neck.pendant', slot: 'neck', label: 'Pendant' },
    { id: 'neck.choker', slot: 'neck', label: 'Choker' },
  ],
  tintChannels: [
    {
      id: 'skin',
      label: 'Skin',
      default: '#f2d0b5',
      palette: ['#fbe3d1', '#f2d0b5', '#e0b08f', '#c68d6b', '#9a6447', '#6e4430'],
    },
    {
      id: 'hair',
      label: 'Hair',
      default: '#3b2a2a',
      palette: [
        '#1f1a1c', '#3b2a2a', '#6b4423', '#c0392b', '#e08a3c',
        '#e8c86a', '#d9d9d9', '#4a6fa5', '#7d4fa0', '#3f8f6b',
      ],
    },
    {
      id: 'eyes',
      label: 'Eyes',
      default: '#5a7fb0',
      palette: ['#3b2a2a', '#6b4423', '#5a7fb0', '#3f8f6b', '#b03a48', '#8a5cc2', '#d4a017', '#7a8a99'],
    },
    {
      id: 'outfitPrimary',
      label: 'Main color',
      default: '#2f3542',
      palette: ['#2f3542', '#1e272e', '#57606f', '#8b1e2d', '#1f4e79', '#2d5a3d', '#6d4c41', '#e6e1d3'],
    },
    {
      id: 'outfitSecondary',
      label: 'Trim color',
      default: '#dfe4ea',
      palette: ['#dfe4ea', '#ffffff', '#c9a227', '#c0392b', '#70a1d7', '#a4b494', '#2f3542'],
    },
    {
      id: 'pants',
      label: 'Pants',
      default: '#5b4a3a',
      palette: ['#5b4a3a', '#3a4150', '#1e272e', '#4b3a2a', '#6d6a5f', '#2d4a6b', '#5a2d2d', '#d8d2c0'],
    },
    {
      id: 'shoes',
      label: 'Shoes',
      default: '#2b2220',
      palette: ['#2b2220', '#1a1a1a', '#6b4423', '#8b1e2d', '#e6e1d3', '#2f3542'],
    },
    {
      id: 'gloves',
      label: 'Gloves',
      default: '#2b2b2e',
      palette: ['#2b2b2e', '#1a1a1a', '#4a4a45', '#6b4423', '#8b1e2d', '#e6e1d3'],
    },
    {
      id: 'armor',
      label: 'Plates',
      default: '#8a9097',
      palette: ['#8a9097', '#4a4f57', '#b79f78', '#e8eaec', '#5f6b4e', '#8b1e2d', '#1f4e79', '#c9a227'],
    },
    {
      id: 'straps',
      label: 'Straps and packs',
      default: '#3c3d3a',
      palette: ['#3c3d3a', '#1e272e', '#6e5a3e', '#8d8f92', '#4a5340', '#4b3a2a'],
    },
    {
      id: 'accent',
      label: 'Accent',
      default: '#c0392b',
      palette: ['#c0392b', '#e67e22', '#f1c40f', '#27ae60', '#2980b9', '#8e44ad', '#ecf0f1', '#2c3e50'],
    },
  ],
  sets: [
    { id: 'casual', label: 'Casual', category: 'outfit', parts: clothes('top.tee') },
    { id: 'jacket', label: 'Jacket', category: 'outfit', parts: clothes('top.jacket') },
    { id: 'robe', label: 'Robe', category: 'outfit', parts: clothes('top.robe', 'bottom.robe') },
    { id: 'uniform', label: 'Uniform', category: 'outfit', parts: UNIFORM },
    { id: 'wayfarer', label: 'Wayfarer', category: 'outfit', parts: WAYFARER, tints: WAYFARER_TINTS },
    { id: 'villager', label: 'Villager', category: 'outfit', parts: VILLAGER, tints: VILLAGER_TINTS },
    { id: 'streetwear', label: 'Streetwear', category: 'outfit', parts: clothes('top.hoodie', 'bottom.cargo'), tints: { outfitPrimary: '#6d7a8c', outfitSecondary: '#ffffff', pants: '#3a4150', shoes: '#e6e1d3' } },
    { id: 'turtleneck', label: 'Turtleneck', category: 'outfit', parts: clothes('top.sweater', 'bottom.fitted'), tints: { outfitPrimary: '#e6e1d3', outfitSecondary: '#c9a227', pants: '#3a4150', shoes: '#6b4423' } },
    { id: 'knit', label: 'Sweater and midi skirt', category: 'outfit', parts: { ...clothes('top.sweater', 'bottom.midi'), shoes: 'shoes.penny' }, tints: { outfitPrimary: '#636c7c', outfitSecondary: '#4c5566', pants: '#c9745f', shoes: '#35323a' } },
    { id: 'summer', label: 'Shirt and skirt', category: 'outfit', parts: clothes('top.shirt', 'bottom.skirt'), tints: { outfitPrimary: '#dfe4ea', outfitSecondary: '#1f4e79', pants: '#2d4a6b', shoes: '#6b4423' } },
    { id: 'school', label: 'School uniform', category: 'outfit', parts: SCHOOL, tints: SCHOOL_TINTS },
    { id: 'dress-summer', label: 'Summer dress', category: 'outfit', ...dress('top.camisole', 'bottom.fullSkirt', '#7a6bb0', '#d8d2c0') },
    { id: 'dress-midi', label: 'Halter dress', category: 'outfit', ...dress('top.halter', 'bottom.pencil', '#1f6f78', '#2b2220') },
    { id: 'dress-gown', label: 'Evening gown', category: 'outfit', ...dress('top.halter', 'bottom.gown', '#8b1e2d', '#1a1a1a') },
    { id: 'suit', label: 'Suit and tie', category: 'outfit', parts: clothes('top.suit', 'bottom.dress'), tints: { outfitPrimary: '#2a3350', outfitSecondary: '#e9eef4', pants: '#2a3350', shoes: '#2b2220', accent: '#b5323a' } },
    { id: 'suit-skirt', label: 'Skirt suit', category: 'outfit', parts: clothes('top.suit', 'bottom.pencil'), tints: { outfitPrimary: '#4a4f57', outfitSecondary: '#ffffff', pants: '#4a4f57', shoes: '#1a1a1a', accent: '#7d4fa0' } },
    { id: 'tuxedo', label: 'Tuxedo', category: 'outfit', parts: clothes('top.tuxedo', 'bottom.dress'), tints: { outfitPrimary: '#f4f1e8', outfitSecondary: '#ffffff', pants: '#1e1f24', shoes: '#1a1a1a', accent: '#1e1f24' } },
    beachSet('trunks', 'Beach: trunks', { top: 'top.none', bottom: 'bottom.trunks', shoes: 'shoes.flipflops', glasses: 'glasses.shades' }, { outfitPrimary: '#2f8f5b', outfitSecondary: '#ffffff', pants: '#2f8f5b', shoes: '#d9b98a' }),
    beachSet('tank', 'Beach: tank top', { top: 'top.tank', bottom: 'bottom.trunks', shoes: 'shoes.sandals', hat: 'hat.capBack' }, { outfitPrimary: '#f4f1e8', outfitSecondary: '#2b5fb8', pants: '#c8452f', shoes: '#6b4423', accent: '#2980b9' }),
    beachSet('shirt', 'Beach: open shirt', { top: 'top.openShirt', bottom: 'bottom.trunks', shoes: 'shoes.flipflops' }, { outfitPrimary: '#2a9fb0', outfitSecondary: '#f4f1e8', pants: '#d9b98a', shoes: '#6b4423' }),
    beachSet('bikini', 'Beach: bikini', { top: 'top.bikini', bottom: 'bottom.briefs', shoes: 'shoes.flipflops' }, { outfitPrimary: '#e2557f', outfitSecondary: '#f4f1e8', pants: '#e2557f', shoes: '#f4f1e8' }),
    beachSet('swimsuit', 'Beach: one-piece', { top: 'top.swimsuit', bottom: 'bottom.briefs', shoes: 'shoes.barefoot', glasses: 'glasses.shades' }, { outfitPrimary: '#8fce3a', outfitSecondary: '#f4f1e8', pants: '#8fce3a' }),
    beachSet('denim', 'Beach: tied top', { top: 'top.tied', bottom: 'bottom.denim', shoes: 'shoes.sandals' }, { outfitPrimary: '#f4f1e8', outfitSecondary: '#2b5fb8', pants: '#4f7196', shoes: '#6b4423' }),
    beachSet('sarong', 'Beach: sarong', { top: 'top.bikini', bottom: 'bottom.sarong', shoes: 'shoes.sandals', hat: 'hat.sun' }, { outfitPrimary: '#22242c', outfitSecondary: '#f4f1e8', pants: '#2f8f5b', shoes: '#6b4423', accent: '#e8c86a' }),
    { id: 'soldier', label: 'Soldier', category: 'armor', parts: SOLDIER, tints: soldierTints('#8a9097', '#686b63', '#3f403d') },
    { id: 'soldier-desert', label: 'Desert soldier', category: 'armor', parts: SOLDIER, tints: soldierTints('#cdb88f', '#8f7f5c', '#4f4130') },
    { id: 'soldier-arctic', label: 'Arctic soldier', category: 'armor', parts: SOLDIER, tints: soldierTints('#e8eaec', '#aeb6be', '#5d646c') },
    { id: 'cracked', label: 'Cracked plate', category: 'armor', parts: CRACKED, tints: CRACKED_TINTS },
    { id: 'scavenger', label: 'Scavenger', category: 'armor', parts: SCAVENGER, tints: scavengerTints('#6f6a4f', '#54503f', '#4a3a2c', '#8c8468', '#d9692b') },
    { id: 'scavenger-dust', label: 'Dust scavenger', category: 'armor', parts: SCAVENGER, tints: scavengerTints('#a08a66', '#6b5b47', '#5a4030', '#b8a684', '#2f8f8a') },
    { id: 'scavenger-frost', label: 'Frost scavenger', category: 'armor', parts: SCAVENGER, tints: scavengerTints('#77838c', '#434b54', '#33363b', '#aab1b4', '#d8b02e') },
    { id: 'no-armor', label: 'No armor', category: 'armor', parts: NO_ARMOR },
  ],
  // Up to version 4 one `outfit` slot dressed the whole body.
  retired: {
    'outfit.tee': clothes('top.tee'),
    'outfit.jacket': clothes('top.jacket'),
    'outfit.robe': clothes('top.robe', 'bottom.robe'),
    'outfit.armor': clothes('top.plates'),
  },
};
