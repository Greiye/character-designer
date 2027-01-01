/**
 * Alice: her parts, clothes and colors, after "Alice Chan (Uniform ver)" by
 * edisonlee55. CC BY-SA 4.0, see LICENSE.txt in this folder.
 */
import type { PartDef, PresetDef } from '../../core';

/** Left out of Randomize, so nobody gets share-alike parts without choosing them. */
const BY_SA = {
  tags: ['cc-by-sa'],
  random: false,
  credit: {
    text: 'Adapted from Alice Chan (Uniform ver) by edisonlee55',
    url: 'https://hub.vroid.com/en/characters/8722809851642259362/models/3746498118724430196',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
  },
};

/** The low-poly and the PSX look draw these (the eyes only PSX); the others show the stand-ins. */
export const ALICE_PARTS: PartDef[] = [
  { id: 'hair.sidetails', slot: 'hair', label: 'Long with side tails', standIn: 'hair.long', ...BY_SA },
  { id: 'eyes.anime', slot: 'eyes', label: 'Large anime', standIn: 'eyes.wide', ...BY_SA },
  { id: 'bottom.pleated', slot: 'bottom', label: 'Pleated plaid skirt', standIn: 'bottom.skirt', ...BY_SA },
  { id: 'top.cardigan', slot: 'top', label: 'Cardigan and bow', standIn: 'top.sweater', ...BY_SA },
  { id: 'shoes.loafers', slot: 'shoes', label: 'Loafers and knee socks', standIn: 'shoes.basic', ...BY_SA },
];

export const SCHOOL = { top: 'top.cardigan', bottom: 'bottom.pleated', shoes: 'shoes.loafers', gloves: null };
export const SCHOOL_TINTS = { outfitPrimary: '#d3d4da', outfitSecondary: '#ffffff', pants: '#a3937f', shoes: '#85604b', accent: '#a83f6c' };

export const ALICE: PresetDef = {
  id: 'alice-lowpoly',
  name: 'Alice (low poly)',
  description: 'For 3D Pixel and 3D Low Poly. After Alice Chan by edisonlee55, CC BY-SA',
  view: 'psx',
  character: {
    parts: {
      ...SCHOOL, race: 'race.human', heritage: null, body: 'body.female-slim',
      hair: 'hair.sidetails', beard: null, eyes: 'eyes.anime', brows: 'brows.soft', mouth: 'mouth.smile',
      hat: null, chest: null, shoulders: null, arms: null, belt: null, legs: null, back: null,
      glasses: null, mask: null, earrings: null, neck: null,
    },
    tints: { ...SCHOOL_TINTS, skin: '#fde3d2', hair: '#e8a262', eyes: '#3f6fd0' },
    shape: { height: -0.6, shoulders: -0.5, eyeSize: 1, faceWidth: 0.3, jaw: -0.6, proportions: 0.3 },
  },
};
