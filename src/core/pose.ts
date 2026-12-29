/**
 * The pose a character rests in. A pose is the name of a clip: 3D packs play
 * it in place of their idle clip, and the 2D sprites draw it. Views and packs
 * without that clip show the character standing as usual.
 */
export type PoseId = string;

export interface PoseDef {
  id: PoseId;
  label: string;
  /** Heading the UI shows it under. */
  group: string;
}

/** Reads a saved pose. One the pack doesn't have is dropped. */
export function readPose(raw: unknown, defs: PoseDef[] | undefined, warnings: string[]): PoseId | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (typeof raw !== 'string' || !raw || raw.length > 60) {
    warnings.push('Dropped a pose that was not readable');
    return undefined;
  }
  if (defs && !defs.some((p) => p.id === raw)) {
    warnings.push(`Pose "${raw}" isn't available, standing instead`);
    return undefined;
  }
  return raw;
}
