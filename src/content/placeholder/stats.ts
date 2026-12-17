import type { StatsDef } from '../../core/stats';

/**
 * Placeholder point-buy stats. Cosmetic only: games read them for flavor
 * (titles, dialogue lines, idle animations), never for damage, speed or odds.
 */
export const placeholderStats: StatsDef = {
  id: 'placeholder.stats',
  version: 1,
  base: 5,
  min: 1,
  max: 10,
  pool: 10,
  stats: [
    { id: 'str', abbr: 'STR', label: 'Strength', description: 'Looks like they could lift the cart.' },
    { id: 'dex', abbr: 'DEX', label: 'Dexterity', description: 'Quick hands, light feet.' },
    { id: 'con', abbr: 'CON', label: 'Constitution', description: 'Shrugs off the cold and the hangover.' },
    { id: 'int', abbr: 'INT', label: 'Intellect', description: 'Reads the manual. Quotes it.' },
    { id: 'wis', abbr: 'WIS', label: 'Wisdom', description: 'Knows when not to open the door.' },
    { id: 'cha', abbr: 'CHA', label: 'Charisma', description: 'People remember the name.' },
    { id: 'luck', abbr: 'LUCK', label: 'Luck', description: 'Things tend to work out. Somehow.' },
  ],
};
