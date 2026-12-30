/**
 * An imported 3D model (e.g. a VRM avatar) that stands in for the maker's own
 * body, hair and clothes. The character only names it: the file is separate,
 * and views that can't show it draw the character's parts as usual.
 */
export interface ModelData {
  id: string;
  name: string;
}

/** Who made something the view shows, for work that asks for credit. */
export interface Credit {
  /** e.g. `Alice Chan by edisonlee55`. */
  text: string;
  url?: string;
  license?: string;
  licenseUrl?: string;
}

export function readModel(raw: unknown, warnings: string[]): ModelData | undefined {
  if (raw === undefined || raw === null) return undefined;
  const { id, name } = raw as Record<string, unknown>;
  if (typeof raw !== 'object' || typeof id !== 'string' || !id || id.length > 100) {
    warnings.push('Dropped a 3D model reference that was not readable');
    return undefined;
  }
  return { id, name: typeof name === 'string' && name ? name.slice(0, 60) : 'Model' };
}
