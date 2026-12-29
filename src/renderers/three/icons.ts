import * as THREE from 'three';
import { IconQueue, iconCharacter, type IconShot, type OptionIcons } from '../../core/icons';
import { DEFAULT_VIEW_OPTIONS, type ViewOptionKey, type ViewOptions } from '../../core/options';
import type { CharacterData, PartId, SlotId } from '../../core/types';
import type { ThreeRenderer } from './ThreeRenderer';

/** View options that change how a character is drawn, not where or how it moves. */
const STYLE = ['textureStyle', 'fabricDetail', 'skinDetail'] as const satisfies readonly ViewOptionKey[];
/** Degrees, narrow so that close-ups don't bulge. */
const FOV = 16;

export interface IconCamera {
  camera: THREE.PerspectiveCamera;
  /** Height of the picture at the character, in meters. */
  size: number;
}

/**
 * Icons of a 3D look, photographed from the look's own models. `studio` is a
 * renderer of its own that shows one option after another, off the page.
 */
export class ThreeIcons implements OptionIcons {
  private readonly queue = new IconQueue();
  private readonly camera = new THREE.PerspectiveCamera(FOV, 1, 0.05, 50);
  private view: ViewOptions = { ...DEFAULT_VIEW_OPTIONS };

  constructor(
    private readonly studio: ThreeRenderer,
    private readonly shots: Record<SlotId, IconShot>,
    /** Takes the picture of the studio's character; by default the studio does. */
    private readonly shoot: (view: IconCamera, width: number, height: number) => CanvasImageSource | Promise<CanvasImageSource> =
      ({ camera }, width, height) => studio.photograph(camera, width, height),
    private readonly onDispose?: () => void,
  ) {}

  setOptions(options: ViewOptions): void {
    this.view = options;
  }

  draw(target: HTMLCanvasElement, character: CharacterData, slot: SlotId, part: PartId, signal?: AbortSignal): Promise<boolean> {
    const { registry, pack } = this.studio;
    const shot = this.shots[slot];
    if (!shot || !pack.parts[part]) return Promise.resolve(false);
    const shown = iconCharacter(registry, character, slot, part, shot);
    const style = Object.fromEntries(STYLE.map((k) => [k, this.view[k]]));
    return this.queue.draw(target, shown, slot, JSON.stringify(style), signal, async () => {
      this.studio.setOptions(style);
      await this.studio.render(shown);
      this.studio.settle();
      return this.shoot(this.aim(shot, target.width / target.height), target.width, target.height);
    });
  }

  dispose(): void {
    void this.queue.stop().then(() => {
      this.studio.dispose();
      this.onDispose?.();
    });
  }

  private aim(shot: IconShot, aspect: number): IconCamera {
    const { camera, studio } = this;
    const { object } = studio;
    object.updateMatrixWorld(true);
    const point = (name: string) => (studio.anchor(name) ?? object.getObjectByName(name) ?? object).getWorldPosition(new THREE.Vector3());
    const eyes = point('eyes').y;
    const unit = shot.unit === 'head' ? 2 * (point('crown').y - eyes) : eyes;
    const size = shot.size * unit;
    const turn = THREE.MathUtils.degToRad(shot.turn ?? 0);
    const above = THREE.MathUtils.degToRad(shot.above ?? 0);
    const target = point(shot.at);
    target.x += Math.cos(turn) * (shot.right ?? 0) * unit;
    target.z -= Math.sin(turn) * (shot.right ?? 0) * unit;
    target.y += (shot.up ?? 0) * unit;
    const distance = size / 2 / Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    camera.aspect = aspect;
    camera.position
      .set(Math.sin(turn) * Math.cos(above), Math.sin(above), Math.cos(turn) * Math.cos(above))
      .multiplyScalar(distance)
      .add(target);
    camera.lookAt(target);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    return { camera, size };
  }
}
