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
const NO_ARMOR = { hat: null, chest: null, shoulders: null, arms: null, belt: null, legs: null, back: null };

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
  version: 6,
  categories: [
    { id: 'hair', label: 'Hair' },
    { id: 'face', label: 'Face' },
    { id: 'outfit', label: 'Clothes' },
    { id: 'armor', label: 'Armor' },
    { id: 'body', label: 'Body Type' },
    { id: 'extras', label: 'Accessories' },
  ],
  slots: [
    { id: 'hair', label: 'Hairstyle', category: 'hair', defaultPart: 'hair.crop', hideable: true, tintChannels: ['hair'] },
    { id: 'eyes', label: 'Eyes', category: 'face', defaultPart: 'eyes.round', tintChannels: ['eyes'] },
    { id: 'brows', label: 'Brows', category: 'face', defaultPart: 'brows.soft', tintChannels: ['hair'] },
    { id: 'mouth', label: 'Mouth', category: 'face', defaultPart: 'mouth.smile' },
    { id: 'beard', label: 'Facial hair', category: 'hair', optional: true, tintChannels: ['hair'] },
    // Clothes: painted onto the body in 3D, in this order.
    { id: 'bottom', label: 'Bottom', category: 'outfit', defaultPart: 'bottom.pants', tintChannels: ['pants'] },
    { id: 'top', label: 'Top', category: 'outfit', defaultPart: 'top.jacket', tintChannels: ['outfitPrimary', 'outfitSecondary'] },
    { id: 'shoes', label: 'Shoes', category: 'outfit', defaultPart: 'shoes.basic', tintChannels: ['shoes'] },
    { id: 'gloves', label: 'Gloves', category: 'outfit', optional: true, emptyChance: 0.7, tintChannels: ['gloves'] },
    // Armor: meshes worn over the clothes. Helmets are hats, so it is one or the other.
    { id: 'chest', label: 'Chest', category: 'armor', optional: true, emptyChance: 0.8, tintChannels: ['armor', 'straps'] },
    { id: 'shoulders', label: 'Shoulders', category: 'armor', optional: true, emptyChance: 0.8, tintChannels: ['armor'] },
    { id: 'arms', label: 'Arms', category: 'armor', optional: true, emptyChance: 0.8, tintChannels: ['armor', 'straps'] },
    { id: 'belt', label: 'Belt', category: 'armor', optional: true, emptyChance: 0.8, tintChannels: ['straps', 'armor'] },
    { id: 'legs', label: 'Legs', category: 'armor', optional: true, emptyChance: 0.8, tintChannels: ['armor', 'straps'] },
    { id: 'back', label: 'Back', category: 'armor', optional: true, emptyChance: 0.8, tintChannels: ['straps'] },
    { id: 'body', label: 'Body type', category: 'body', defaultPart: 'body.average', tintChannels: ['skin'] },
    // One accessory per area. Each slot hangs off an attach point in the 3D pack.
    { id: 'hat', label: 'Hat or helmet', category: 'extras', optional: true, tintChannels: ['accent', 'armor'] },
    { id: 'glasses', label: 'Glasses', category: 'extras', optional: true, tintChannels: ['accent'] },
    { id: 'earrings', label: 'Earrings', category: 'extras', optional: true, tintChannels: ['accent'] },
    { id: 'neck', label: 'Necklace', category: 'extras', optional: true, tintChannels: ['accent'] },
  ],
  parts: [
    { id: 'hair.crop', slot: 'hair', label: 'Crop' },
    { id: 'hair.spiky', slot: 'hair', label: 'Spiky' },
    { id: 'hair.bob', slot: 'hair', label: 'Bob' },
    { id: 'hair.long', slot: 'hair', label: 'Long' },
    { id: 'hair.twintails', slot: 'hair', label: 'Twin tails' },
    { id: 'hair.swept', slot: 'hair', label: 'Swept' },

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
    { id: 'bottom.cargo', slot: 'bottom', label: 'Cargo pants' },
    { id: 'bottom.robe', slot: 'bottom', label: 'Robe skirt' },

    { id: 'top.tee', slot: 'top', label: 'Tee' },
    { id: 'top.jacket', slot: 'top', label: 'Jacket' },
    { id: 'top.robe', slot: 'top', label: 'Robe' },
    { id: 'top.padded', slot: 'top', label: 'Padded' },
    { id: 'top.field', slot: 'top', label: 'Field jacket' },

    { id: 'shoes.basic', slot: 'shoes', label: 'Shoes' },
    { id: 'shoes.boots', slot: 'shoes', label: 'Combat boots' },

    { id: 'gloves.fingerless', slot: 'gloves', label: 'Fingerless' },
    { id: 'gloves.full', slot: 'gloves', label: 'Full' },

    { id: 'chest.soldier', slot: 'chest', label: 'Soldier plate', pieces: [
      { id: 'chest.vest', label: 'Vest', base: true },
      { id: 'chest.front', label: 'Front plate' },
      { id: 'chest.belly', label: 'Belly plates' },
      { id: 'chest.back', label: 'Back plate' },
    ] },
    { id: 'shoulders.soldier', slot: 'shoulders', label: 'Soldier caps', pieces: leftRight('shoulders') },
    { id: 'arms.soldier', slot: 'arms', label: 'Soldier guards', pieces: [...leftRight('elbows', 'Elbows'), ...leftRight('forearms', 'Forearms')] },
    { id: 'belt.soldier', slot: 'belt', label: 'Pouch belt', pieces: [
      { id: 'belt.belt', label: 'Belt', base: true },
      { id: 'belt.pouches.left', label: 'Left pouches' },
      { id: 'belt.pouches.right', label: 'Right pouches' },
    ] },
    { id: 'legs.soldier', slot: 'legs', label: 'Soldier knees', pieces: leftRight('knees', 'Knees') },
    { id: 'back.pack', slot: 'back', label: 'Backpack', pieces: [{ id: 'back.pack', label: 'Backpack', base: true }] },

    { id: 'body.slim', slot: 'body', label: 'Slim' },
    { id: 'body.average', slot: 'body', label: 'Average' },
    { id: 'body.broad', slot: 'body', label: 'Broad' },
    { id: 'body.female', slot: 'body', label: 'Female' },

    // Ids from v1's single accessory slot are kept so old files still load.
    { id: 'acc.headband', slot: 'hat', label: 'Headband' },
    { id: 'hat.cap', slot: 'hat', label: 'Cap' },
    { id: 'hat.beanie', slot: 'hat', label: 'Beanie' },
    { id: 'hat.wizard', slot: 'hat', label: 'Pointed hat' },
    { id: 'hat.helmet', slot: 'hat', label: 'Soldier helmet' },

    { id: 'acc.glasses', slot: 'glasses', label: 'Round' },
    { id: 'glasses.shades', slot: 'glasses', label: 'Shades' },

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
    { id: 'soldier', label: 'Soldier', category: 'armor', parts: SOLDIER, tints: soldierTints('#8a9097', '#686b63', '#3f403d') },
    { id: 'soldier-desert', label: 'Desert soldier', category: 'armor', parts: SOLDIER, tints: soldierTints('#cdb88f', '#8f7f5c', '#4f4130') },
    { id: 'soldier-arctic', label: 'Arctic soldier', category: 'armor', parts: SOLDIER, tints: soldierTints('#e8eaec', '#aeb6be', '#5d646c') },
    { id: 'no-armor', label: 'No armor', category: 'armor', parts: NO_ARMOR },
  ],
  // Up to version 4 one `outfit` slot dressed the whole body.
  retired: {
    'outfit.tee': clothes('top.tee'),
    'outfit.jacket': clothes('top.jacket'),
    'outfit.robe': clothes('top.robe', 'bottom.robe'),
    'outfit.armor': clothes('top.padded'),
  },
};
