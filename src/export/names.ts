export const fileName = (name: string): string => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'character';

export const megabytes = (bytes: number): string => `${(bytes / 1024 / 1024).toFixed(1)} MB`;

/** Lets the page draw the progress. */
export const breathe = (): Promise<void> => new Promise((resolve) => setTimeout(resolve));

/** Talking and blinking, over whatever expression is on. */
export const FACE_STATES: Record<string, { mouth?: 'closed' | 'a' | 'e' | 'o'; blink?: number }> = {
  blink: { blink: 1 },
  mouthClosed: { mouth: 'closed' },
  mouthA: { mouth: 'a' },
  mouthE: { mouth: 'e' },
  mouthO: { mouth: 'o' },
};
