/** Puts a low-poly anime character together: a body, what it wears and its hair. */
import type { CharacterData } from '../../core';
import { COVERING_HATS } from '../placeholder/races';
import type { Figure } from '../psx/figures';
import { PsxMesh } from '../psx/mesh';
import type { PsxModel } from '../psx/model';
import { BODY_SIZE, HAIR_SIZE } from '../psx/regions';
import { dressArm, dressLeg, dressTorso, outfitOf } from '../psx/wear';
import { DOLLS } from './figures';
import { EARS_OUT, hair } from './hair';
import { arms, hands, head, legs, neck, torso } from './shapes';
import { draped, extras } from './wear';

export function dollModel(parts: CharacterData['parts']): PsxModel {
  const outfit = draped(outfitOf(parts));
  const doll = DOLLS[outfit.figure];
  // Dressing only reads the tables both kinds of figure have.
  const figure = doll as unknown as Figure;
  const model: PsxModel = { body: new PsxMesh(BODY_SIZE), hair: new PsxMesh(HAIR_SIZE), joints: [] };
  const { body } = model;
  const dressed = { torso: dressTorso(figure, outfit), leg: dressLeg(figure, outfit) };
  torso(body, dressed.torso, doll.bust);
  neck(body, doll.neck);
  arms(body, doll, dressArm(figure, outfit));
  hands(body, doll);
  legs(body, dressed.leg, doll);
  head(body, doll.skull, outfit.ears, EARS_OUT.includes(outfit.hair));
  extras(body, model.joints, doll, dressed, outfit);
  hair(model.hair, model.joints, outfit.hair, COVERING_HATS.includes(parts.hat ?? ''));
  return model;
}
