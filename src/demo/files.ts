import { LipSync, type FaceAnimator } from '../core';
import { button } from '../ui/dom';

/** A button that asks for a file. `run` gets it; what goes wrong is shown by `report`. */
export function fileButton(label: string, accept: string, run: (file: File) => Promise<unknown>, report: (message: string) => void): HTMLButtonElement {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = accept;
  const b = button(label, () => input.click(), 'cd-btn cd-btn-small');
  input.addEventListener('change', () => {
    const file = input.files?.[0];
    input.value = ''; // so the same file can be picked again
    if (!file) return;
    report('');
    run(file).catch((error: unknown) => report(`Couldn't use ${file.name}: ${error instanceof Error ? error.message : String(error)}.`));
  });
  return b;
}

/** Adds a Mixamo download to every 3D view and the sprites. Gives the clip's name. */
export async function importMixamo(file: File): Promise<string> {
  const { addAnimation, readMixamo } = await import('../content/placeholder/three');
  const label = file.name.replace(/\.fbx$/i, '').slice(0, 40) || 'Animation';
  const name = `file:${label}`;
  const { clip, loop } = await readMixamo(await file.arrayBuffer(), name);
  addAnimation(name, clip, { label, group: 'Imported', loop });
  return name;
}

/** Plays a recording and moves the lips to it. */
export function soundTalk(animator: FaceAnimator, report: (message: string) => void): { element: HTMLButtonElement; stop(): void; dispose(): void } {
  const lips = new LipSync((viseme) => animator.mouth(viseme));
  const play = async (file: File) => {
    try {
      await lips.play(await file.arrayBuffer());
    } catch {
      throw new Error("this browser can't play it");
    }
  };
  const element = fileButton('Talk from sound', 'audio/*', play, report);
  element.title = 'Pick a recording (mp3, wav, ogg): the lips follow it';
  return { element, stop: () => lips.stop(), dispose: () => lips.dispose() };
}
