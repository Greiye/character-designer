/** Hats, glasses and earrings for the stylized look: the shared solid ones, and its own finer helmet. */
import type { ThreeBinding } from '../../renderers/three/types';
import { EARRINGS, GLASSES, HATS } from '../placeholder/accessories';
import { ANCHORS, fitted, type Fit } from '../placeholder/design';
import { scavengerHead, type Eyes } from '../scavenger/head';
import { HELMETS } from './helmet';

/** All of them, fitted onto a head. */
export function headAccessories(head: Fit, eyes?: Eyes): Record<string, ThreeBinding> {
  const parts: Record<string, ThreeBinding> = {};
  for (const [id, binding] of Object.entries({ ...HATS, ...HELMETS, ...GLASSES, ...EARRINGS, ...scavengerHead(true, eyes) })) {
    const anchor = (binding.kind === 'procedural' && binding.anchor) as keyof typeof ANCHORS;
    parts[id] = fitted(binding, head, ANCHORS[anchor]);
  }
  return parts;
}
