import type { CharacterData } from '../../core';
import { placeholderRegistry } from '../placeholder/registry';
import { mix } from './brush';

const DEFAULTS: Record<string, string> = Object.fromEntries(placeholderRegistry.tintChannels.map((c) => [c.id, c.default]));
export const PSX_TINTS = ['skin', 'hair', 'eyes', 'outfitPrimary', 'outfitSecondary', 'pants', 'shoes', 'gloves', 'straps', 'accent'] as const;
export type PsxColors = Record<(typeof PSX_TINTS)[number], string>;
export const psxColors = (tints: CharacterData['tints']): PsxColors => Object.fromEntries(PSX_TINTS.map((id) => [id, tints[id] ?? DEFAULTS[id]!])) as PsxColors;

/** Skin with more blood in it. */
export const flush = (skin: string, k: number) => mix(skin, '#c8504a', k);
