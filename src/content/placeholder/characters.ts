import { SWIMMER_FACE } from './shape';
import type { PresetDef } from '../../core/presets';
import { ALICE } from '../alice/character';
import { CRACKED, CRACKED_TINTS, NO_ARMOR, VILLAGER, VILLAGER_TINTS } from './registry';

/**
 * Characters that ship with the maker. To add one: make it in the maker,
 * press Export JSON, and paste the file's contents as `character` here.
 */
export const PLACEHOLDER_CHARACTERS: PresetDef[] = [
  ALICE,
  {
    // The operator of Iron Sparrow, rebuilt from the maker's own parts.
    id: 'kori',
    name: 'Kori',
    description: 'Iron Sparrow operator',
    character: {
      parts: {
        ...NO_ARMOR, race: 'race.human', heritage: null, body: 'body.female-kori',
        hair: 'hair.swept', beard: null, eyes: 'eyes.narrow', brows: 'brows.straight', mouth: 'mouth.neutral',
        top: 'top.jacket', bottom: 'bottom.fitted', shoes: 'shoes.boots', gloves: null, belt: 'belt.soldier',
        glasses: null, mask: null, earrings: null, neck: null,
      },
      tints: {
        skin: '#efd3c8', hair: '#b4bcc4', eyes: '#4a5058', outfitPrimary: '#8a7654', outfitSecondary: '#77767c',
        pants: '#26262c', shoes: '#232327', straps: '#5c3a26', accent: '#484b42',
      },
    },
  },
  {
    // Shows off the Swimmer build and face.
    id: 'marina',
    name: 'Marina',
    description: 'Swimmer in a navy one-piece',
    character: {
      parts: {
        ...NO_ARMOR, race: 'race.human', heritage: null, body: 'body.female-swimmer',
        hair: 'hair.updo', beard: null, eyes: 'eyes.sharp', brows: 'brows.soft', mouth: 'mouth.neutral',
        top: 'top.swimsuit', bottom: 'bottom.briefs', shoes: 'shoes.sandals', gloves: null, belt: null,
        glasses: null, mask: null, earrings: null, neck: null,
      },
      tints: {
        skin: '#f0cbb8', hair: '#2b2628', eyes: '#77726e', outfitPrimary: '#272d58', outfitSecondary: '#f2f2f0',
        pants: '#272d58', shoes: '#272d58',
      },
      shape: SWIMMER_FACE,
    },
  },
  {
    // From Mike's concept sheet and the turnaround made from it.
    id: 'red-armor',
    name: 'Red Armor',
    description: 'Wanderer in cracked red plate',
    view: 'anime',
    character: {
      parts: {
        ...CRACKED, race: 'race.human', heritage: null, body: 'body.average',
        hair: 'hair.mane', beard: null, eyes: 'eyes.sharp', brows: 'brows.stern', mouth: 'mouth.neutral',
        glasses: null, mask: null, earrings: null, neck: null,
      },
      tints: { ...CRACKED_TINTS, skin: '#e6bd9c', hair: '#1f1a1c', eyes: '#4a4340' },
      skin: { details: [{ design: 'scar.slash', area: 'face', x: 0.17, y: 0.52, size: 4.5, angle: 35 }] },
    },
  },
  {
    // The showcase of the anime look, drawn in every other one too.
    id: 'ren',
    name: 'Ren',
    description: 'Traveler in a long coat',
    view: 'anime',
    character: {
      parts: {
        ...NO_ARMOR, race: 'race.human', heritage: null, body: 'body.average',
        hair: 'hair.layered', beard: null, eyes: 'eyes.sharp', brows: 'brows.stern', mouth: 'mouth.neutral',
        top: 'top.coat', bottom: 'bottom.fitted', shoes: 'shoes.boots', gloves: null, belt: null,
        glasses: null, mask: null, earrings: null, neck: null,
      },
      tints: { skin: '#f2d3c2', hair: '#2b2b30', eyes: '#6b7690', outfitPrimary: '#3b4152', outfitSecondary: '#1c1d24', accent: '#8c2f35', pants: '#1d1e25', shoes: '#17171b', straps: '#2a2a31', armor: '#4a4d57' },
    },
  },
  {
    // The showcase of the low-poly look: soft shading, ribbed knit, pleats.
    id: 'mira',
    name: 'Mira',
    description: 'Student in a sweater and pleated skirt',
    view: 'three',
    character: {
      parts: {
        ...NO_ARMOR, race: 'race.human', heritage: null, body: 'body.female',
        hair: 'hair.bob', beard: null, eyes: 'eyes.round', brows: 'brows.soft', mouth: 'mouth.smile',
        top: 'top.sweater', bottom: 'bottom.midi', shoes: 'shoes.penny', gloves: null, belt: null,
        glasses: null, mask: null, earrings: null, neck: null,
      },
      tints: { skin: '#f6b78f', hair: '#3a3032', eyes: '#6e3b24', outfitPrimary: '#636c7c', outfitSecondary: '#4c5566', accent: '#984a3f', pants: '#c9745f', shoes: '#35323a', straps: '#35323a' },
      shape: { height: -0.8 },
    },
  },
  {
    // From Mike's character sheet.
    id: 'kazka',
    name: 'Kazka',
    description: 'Horned villager',
    view: 'psx', // the only look that draws the half-up hair
    character: {
      parts: {
        ...VILLAGER, race: 'race.fiendkin', heritage: null, body: 'body.average',
        hair: 'hair.halfup', beard: 'beard.full', eyes: 'eyes.sleepy', brows: 'brows.straight', mouth: 'mouth.neutral',
        glasses: null, mask: null, earrings: null, neck: null,
      },
      tints: { ...VILLAGER_TINTS, skin: '#9d8bae', hair: '#35323d', eyes: '#f3f0fa' },
    },
  },
];

/**
 * Alice Chan by edisonlee55, CC BY-SA 4.0: an imported VRM model, for pages
 * that serve her file (`vrmFiles({ 'alice-chan': url })`). The parts are only
 * what the views of the maker's own characters show in her place.
 */
export const aliceChan = (picture?: string): PresetDef => ({
  id: 'alice-chan',
  name: 'Alice Chan',
  description: 'Imported anime model by edisonlee55, CC BY-SA 4.0',
  view: 'model',
  ...(picture ? { picture } : {}),
  character: {
    model: { id: 'alice-chan', name: 'Alice Chan' },
    parts: {
      ...NO_ARMOR, race: 'race.human', heritage: null, body: 'body.female-slim',
      hair: 'hair.twintails', beard: null, eyes: 'eyes.round', brows: 'brows.straight', mouth: 'mouth.smile',
      top: 'top.suit', bottom: 'bottom.skirt', shoes: 'shoes.basic', gloves: null, belt: null,
      glasses: null, mask: null, earrings: null, neck: null,
    },
    tints: {
      skin: '#f8e3d4', hair: '#e0a873', eyes: '#3f63b8', outfitPrimary: '#c9cace', outfitSecondary: '#f7f8fc',
      pants: '#3a4150', shoes: '#5a3a2c', accent: '#b5323a',
    },
  },
});
