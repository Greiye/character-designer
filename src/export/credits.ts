/** Who made what an exported character is made of. */
import type { CharacterData, Credit, PartRegistry } from '../core';

/** Credits of the worn parts whose license asks for them, each once. */
export function partCredits(registry: PartRegistry, character: CharacterData): Credit[] {
  const found = new Map<string, Credit>();
  for (const id of Object.values(character.parts)) {
    const credit = id ? registry.part(id)?.credit : undefined;
    if (credit) found.set(credit.text, credit);
  }
  return [...found.values()];
}

const line = ({ text, license, licenseUrl, url }: Credit) => [`${text}${license ? `, ${license}` : ''}`, ...[licenseUrl, url].filter(Boolean)].join('\n  ');

/** One line for the file itself. Undefined when nobody has to be named. */
export const copyright = (credits: readonly Credit[]): string | undefined =>
  credits.map(({ text, license, licenseUrl }) => [text, license, licenseUrl].filter(Boolean).join(', ')).join('; ') || undefined;

export const shareAlike = ({ license = '', licenseUrl = '' }: Credit) => /BY(-NC)?-SA/i.test(license) || /by(-nc)?-sa/i.test(licenseUrl);

/** CREDITS.txt. `free` are sources that ask for nothing. */
export function creditsText(name: string, credits: readonly Credit[], free: readonly Credit[] = []): string {
  const out = [`${name}, exported from Character Designer`, ''];
  if (credits.length) {
    out.push('Name these in your game, with their license:', ...credits.map((c) => `- ${line(c)}`), '');
    if (credits.some(shareAlike)) out.push('Share-alike: a changed version of this character, such as this export, keeps that license.', '');
  } else out.push('Nothing here asks for credit.', '');
  if (free.length) out.push('Also made with, no credit needed:', ...free.map((c) => `- ${line(c)}`), '');
  return out.join('\n');
}
