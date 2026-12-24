import type { RegistryDef } from '../../core/types';

/**
 * Placeholder registry: the slot list, the option list and the color
 * channels. Swap the art later without touching this file, as long as the
 * new art pack uses the same part ids.
 */
export const placeholderRegistry: RegistryDef = {
  id: 'placeholder',
  version: 4,
  categories: [
    { id: 'hair', label: 'Hair' },
    { id: 'face', label: 'Face' },
    { id: 'outfit', label: 'Outfit' },
    { id: 'body', label: 'Body Type' },
    { id: 'extras', label: 'Accessories' },
  ],
  slots: [
    { id: 'hair', label: 'Hairstyle', category: 'hair', defaultPart: 'hair.crop', hideable: true, tintChannels: ['hair'] },
    { id: 'eyes', label: 'Eyes', category: 'face', defaultPart: 'eyes.round', tintChannels: ['eyes'] },
    { id: 'brows', label: 'Brows', category: 'face', defaultPart: 'brows.soft', tintChannels: ['hair'] },
    { id: 'mouth', label: 'Mouth', category: 'face', defaultPart: 'mouth.smile' },
    { id: 'beard', label: 'Facial hair', category: 'hair', optional: true, tintChannels: ['hair'] },
    {
      id: 'outfit',
      label: 'Outfit',
      category: 'outfit',
      defaultPart: 'outfit.jacket',
      tintChannels: ['outfitPrimary', 'outfitSecondary', 'pants', 'shoes'],
    },
    { id: 'body', label: 'Body type', category: 'body', defaultPart: 'body.average', tintChannels: ['skin'] },
    // One accessory per area. Each slot hangs off an attach point in the 3D pack.
    { id: 'hat', label: 'Hat', category: 'extras', optional: true, tintChannels: ['accent'] },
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

    { id: 'outfit.tee', slot: 'outfit', label: 'Tee' },
    { id: 'outfit.jacket', slot: 'outfit', label: 'Jacket' },
    { id: 'outfit.robe', slot: 'outfit', label: 'Robe' },
    { id: 'outfit.armor', slot: 'outfit', label: 'Armor' },

    { id: 'body.slim', slot: 'body', label: 'Slim' },
    { id: 'body.average', slot: 'body', label: 'Average' },
    { id: 'body.broad', slot: 'body', label: 'Broad' },
    { id: 'body.female', slot: 'body', label: 'Female' },

    // Ids from v1's single accessory slot are kept so old files still load.
    { id: 'acc.headband', slot: 'hat', label: 'Headband' },
    { id: 'hat.cap', slot: 'hat', label: 'Cap' },
    { id: 'hat.beanie', slot: 'hat', label: 'Beanie' },
    { id: 'hat.wizard', slot: 'hat', label: 'Pointed hat' },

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
      id: 'accent',
      label: 'Accent',
      default: '#c0392b',
      palette: ['#c0392b', '#e67e22', '#f1c40f', '#27ae60', '#2980b9', '#8e44ad', '#ecf0f1', '#2c3e50'],
    },
  ],
};
