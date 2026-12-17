/**
 * Face state: which expression the character wears by default, and an
 * optional painted layer on top of the face decals.
 *
 * Expressions are content (the art pack draws a set of decals for each);
 * the core only stores the id. Games can show another expression at
 * runtime without touching the saved character.
 */

export type ExpressionId = string;

export interface ExpressionDef {
  id: ExpressionId;
  label: string;
}

export interface FaceData {
  /** Default expression. */
  expression: ExpressionId;
  /**
   * Painted layer as a PNG data URL, drawn over the face decals in face
   * texture space. Omitted when nothing is painted.
   */
  paint?: string;
}

/** Largest paint data URL accepted, in characters (~150 KB of PNG). */
export const MAX_PAINT_LENGTH = 200_000;
const PAINT_PREFIX = 'data:image/png;base64,';

export const DEFAULT_EXPRESSION: ExpressionId = 'neutral';

export function isPaint(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.startsWith(PAINT_PREFIX) &&
    value.length <= MAX_PAINT_LENGTH &&
    /^[A-Za-z0-9+/]*={0,2}$/.test(value.slice(PAINT_PREFIX.length))
  );
}

export function defaultFace(expressions?: ExpressionDef[]): FaceData {
  return { expression: expressions?.[0]?.id ?? DEFAULT_EXPRESSION };
}

/** Reads a saved face. Unknown expressions fall back to the first one, bad paint is dropped. */
export function readFace(raw: unknown, expressions: ExpressionDef[] | undefined, warnings: string[]): FaceData {
  const face = defaultFace(expressions);
  if (raw === undefined || raw === null) return face;
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    warnings.push('Face was not an object, reset it');
    return face;
  }
  const obj = raw as Record<string, unknown>;
  if (typeof obj.expression === 'string' && obj.expression) {
    if (!expressions || expressions.some((e) => e.id === obj.expression)) face.expression = obj.expression;
    else warnings.push(`Expression "${obj.expression}" isn't available, using "${face.expression}"`);
  }
  if (obj.paint !== undefined && obj.paint !== null) {
    if (isPaint(obj.paint)) face.paint = obj.paint;
    else warnings.push('Dropped face paint: not a PNG data URL or too large');
  }
  return face;
}
