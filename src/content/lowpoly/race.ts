/** Horns, tusks, cat ears and tails of the low-poly look, drawn into the character's mesh. */
import type { CharacterData } from '../../core';
import { HEAD_CENTER, ON_HEAD, type Body } from './body';
import { racePieces, type RacePiece } from '../placeholder/races';
import type { Paint, Sculpt, Vec3, Weights } from './sculpt';

/** This head in the units of `RacePiece`: half width, eye height, eyes to top, half depth. */
const HEAD = { x: 8.7, eyes: 168.4, up: 12.2, z: 10.4 };
/** The hip joint. */
const HIPS: Vec3 = [0, 95.5, -2];
const ROUND = [[-1, 0], [-0.5, 0.87], [0.5, 0.87], [1, 0], [0.5, -0.87], [-0.5, -0.87]] as const;

/** `draws` leaves out pieces a look has its own shapes for. */
export function raceGear(s: Sculpt, body: Body, character: CharacterData, draws: (piece: RacePiece) => boolean = () => true): void {
  racePieces(character).filter(draws).forEach((piece, n) => {
    const paint: Paint = { ...(piece.tint ? { tint: piece.tint } : { color: piece.color }), shade: piece.shade, ...(piece.tint === 'hair' ? { tile: 'hair' as const } : {}) };
    const at = ([x, y, z]: readonly [number, number, number, ...number[]]): Vec3 =>
      piece.on === 'head'
        ? body.onHead([x * HEAD.x, HEAD.eyes + y * HEAD.up, HEAD_CENTER[2] + z * HEAD.z]).p
        : [HIPS[0] + x, HIPS[1] + y, HIPS[2] + z];
    const draw = () => {
      const points = piece.path.map((p) => at(p));
      const base: Weights = piece.on === 'head' ? ON_HEAD : [['hips', 1]];
      const held: Weights[] = points.map(() => base);
      if (piece.sway) {
        let parent: string = piece.on;
        for (let i = 1; i < points.length - 1; i++) {
          parent = s.joint(`race${n}_${i}`, parent, points[i]!, points[i + 1]!, { stiffness: 13, drag: 0.22, gravity: 0.1, collide: false, maxAngle: 0.5 });
          for (let k = i + 1; k < points.length; k++) held[k] = [[parent, 1]];
        }
      }
      s.tube(points.map((p, i) => ({ p, w: held[i]!, size: [piece.path[i]![3], piece.path[i]![4]] })), piece.out, ROUND, paint);
    };
    if (piece.both) s.both(draw);
    else draw();
  });
}
