/** What the body types have in common, for everything that is worn on them. */
import type { CharacterData } from '../../core/types';

/** Whether a character has one of the female bodies. */
export const isFemale = (parts: CharacterData['parts']): boolean => parts.body === 'body.female';
