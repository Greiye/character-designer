/** Puts a PSX character together: a body, what it wears and its hair. */
import type { CharacterData } from '../../core';
import { FIGURES } from './figures';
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
export const SHAPE_SLOTS = ['hair', 'top', 'bottom', 'shoes', 'gloves', 'neck'] as const;

export function psxModel(parts: CharacterData['parts']): PsxModel {
  const outfit = outfitOf(parts);
  const f = FIGURES[outfit.figure];
  const model: PsxModel = { body: new PsxMesh(BODY_SIZE), hair: new PsxMesh(HAIR_SIZE), joints: [] };
  const { body } = model;
  torso(body, dressTorso(f, outfit), f.bust);
  neck(body, f.neck);
  arms(body, f.limb, dressArm(f, outfit));
  hands(body, f.limb, f.hand);
  legs(body, { leg: dressLeg(f, outfit), foot: f.foot, footX: f.footX });
  head(body, f.head);
  extras(body, model.joints, f, outfit);
  hair(model.hair, model.joints, f, outfit.hair);
  return model;
}
