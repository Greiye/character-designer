/** Puts a PSX character together: a body, what it wears and its hair. */
import type { CharacterData } from '../../core';
import { COVERING_HATS } from '../placeholder/races';
import { FIGURES } from './figures';
import { apron, horns, patches } from './gear';
import { hair } from './hair';
import { PsxMesh, type Joint } from './mesh';
import { BODY_SIZE, HAIR_SIZE } from './regions';
import { arms, hands, head, legs, neck, torso } from './shapes';
import { dressArm, dressLeg, dressTorso, extras, outfitOf } from './wear';

export interface PsxModel {
  body: PsxMesh;
  hair: PsxMesh;
  joints: Joint[];
}

/** Slots that change the shapes. */
export const SHAPE_SLOTS = ['hair', 'top', 'bottom', 'shoes', 'gloves', 'neck', 'chest', 'race'] as const;

export function psxModel(parts: CharacterData['parts']): PsxModel {
  const outfit = outfitOf(parts);
  const f = FIGURES[outfit.figure];
  const model: PsxModel = { body: new PsxMesh(BODY_SIZE), hair: new PsxMesh(HAIR_SIZE), joints: [] };
  const { body } = model;
  const dressed = { torso: dressTorso(f, outfit), leg: dressLeg(f, outfit) };
  torso(body, dressed.torso, f.bust);
  neck(body, f.neck);
  arms(body, f.limb, dressArm(f, outfit));
  hands(body, f.limb, f.hand);
  legs(body, { leg: dressed.leg, foot: f.foot, footX: f.footX });
  head(body, f.head, outfit.ears);
  extras(body, model.joints, f, outfit);
  patches(body, f, dressed, outfit);
  if (outfit.apron) apron(body, f, dressed, outfit);
  if (outfit.horns) horns(body);
  hair(model.hair, model.joints, f, outfit.hair, COVERING_HATS.includes(parts.hat ?? ''));
  return model;
}
