/**
 * Backgrounds, and props and scenery to put around the character. The models
 * are Quaternius's (CC0), packed by `scripts/stage/build.mjs` into one GLB
 * per kit under `public/stage`. No Three.js in here, so a 2D-only page can
 * use the pictures of the scenes.
 */
import type { ElementDef, PlacedModel, SceneDef, StageSet } from '../../renderers/three/stage';

/** The same numbers every time. */
function dice(seed: number): (from: number, to: number) => number {
  return (from, to) => {
    seed = (seed * 16807) % 2147483647;
    return from + (seed / 2147483647) * (to - from);
  };
}

/** `count` models strewn over the ring from `near` to `far` meters around the character, not closer than `gap` to each other. */
function strewn(seed: number, models: string[], count: number, near: number, far: number, gap: number, scale: [number, number] = [0.85, 1.15]): PlacedModel[] {
  const roll = dice(seed);
  const placed: PlacedModel[] = [];
  for (let tries = 0; placed.length < count && tries < count * 30; tries++) {
    const angle = roll(0, Math.PI * 2);
    const r = Math.sqrt(roll(near * near, far * far));
    const [x, z] = [Math.sin(angle) * r, Math.cos(angle) * r];
    if (placed.some(({ at }) => Math.hypot(at[0] - x, at[1] - z) < gap)) continue;
    placed.push({ model: models[placed.length % models.length]!, at: [x, z], turn: roll(0, 360), scale: roll(...scale) });
  }
  return placed;
}

/** Turns a group of models around the vertical and moves it to `x`, `z`. */
function group(models: PlacedModel[], x: number, z: number, turn: number): PlacedModel[] {
  const [cos, sin] = [Math.cos((turn * Math.PI) / 180), Math.sin((turn * Math.PI) / 180)];
  return models.map((m) => ({
    ...m,
    at: [x + m.at[0] * cos + m.at[1] * sin, z - m.at[0] * sin + m.at[1] * cos, m.at[2] ?? 0],
    turn: (m.turn ?? 0) + turn,
  }));
}

const WINDOW = 'village/Window_Wide_Round1';

/** Two-floor house, 6 by 8 m, its door toward the front. */
function house(x: number, z: number, turn: number, brick = true): PlacedModel[] {
  const low = brick ? 'village/Wall_UnevenBrick' : 'village/Wall_Plaster';
  const all: PlacedModel[] = [];
  for (const side of [-1, 1]) {
    for (const [i, at] of [-3, -1, 1, 3].entries()) {
      all.push({ model: `${low}_Straight`, at: [side * 3, at, 0], turn: side * 90 });
      all.push({ model: i % 2 ? 'village/Wall_Plaster_Window_Wide_Round' : 'village/Wall_Plaster_Straight', at: [side * 3, at, 3], turn: side * 90 });
      if (i % 2) all.push({ model: WINDOW, at: [side * 3, at, 3], turn: side * 90 });
    }
    for (const at of [-2, 0, 2]) {
      const front = side > 0;
      const wall = front && at === 0 ? `${low}_Door_Round` : front ? `${low}_Window_Wide_Round` : `${low}_Straight`;
      all.push({ model: wall, at: [at, side * 4, 0], turn: front ? 0 : 180 });
      all.push({ model: front && at !== 0 ? 'village/Wall_Plaster_Window_Wide_Round' : 'village/Wall_Plaster_Straight', at: [at, side * 4, 3], turn: front ? 0 : 180 });
      if (front && at !== 0) all.push({ model: WINDOW, at: [at, 4, 0] }, { model: WINDOW, at: [at, 4, 3] });
    }
    all.push({ model: 'village/Roof_Front_Brick6', at: [0, side * 4, 6], turn: side > 0 ? 0 : 180 });
    for (const end of [-1, 1]) {
      all.push({ model: 'village/Corner_Exterior_Brick', at: [side * 3, end * 4, 0], turn: side * end > 0 ? (side > 0 ? 0 : 180) : side > 0 ? 90 : -90 });
      all.push({ model: 'village/Corner_Exterior_Wood', at: [side * 3, end * 4, 3], turn: side * end > 0 ? (side > 0 ? 0 : 180) : side > 0 ? 90 : -90 });
    }
  }
  all.push({ model: 'village/Door_1_Round', at: [-0.55, 4, 0] }, { model: 'village/DoorFrame_Round_Brick', at: [0, 4, 0] });
  all.push({ model: 'village/Roof_RoundTiles_6x8', at: [0, 0, 6] }, { model: 'village/Prop_Chimney', at: [1.6, -1.5, 7.4] });
  return group(all, x, z, turn);
}

function fence(x: number, z: number, turn: number, count: number): PlacedModel[] {
  return group(Array.from({ length: count }, (_, i) => ({ model: 'village/Prop_WoodenFence_Single', at: [(i - (count - 1) / 2) * 2, 0] })), x, z, turn);
}

/** The inside of a room of `size` by `size` meters: `wall(side, index)` names what stands on each piece of its edge. */
function room(size: number, piece: number, floor: string, wall: (side: number, i: number) => PlacedModel[]): PlacedModel[] {
  const steps = Array.from({ length: size / piece }, (_, i) => (i + 0.5) * piece - size / 2);
  return [
    ...steps.flatMap((x) => steps.map((z): PlacedModel => ({ model: floor, at: [x, z] }))),
    // Sides: 0 behind the character, then around.
    ...[0, 1, 2, 3].flatMap((side) => steps.flatMap((x, i) => group(wall(side, i).map((m) => ({ ...m, at: [m.at[0] + x, m.at[1] - size / 2, m.at[2] ?? 0] })), 0, 0, -90 * side))),
  ];
}

const TREES = ['nature/CommonTree_1', 'nature/CommonTree_3', 'nature/CommonTree_5'];
const ROCKS = ['nature/Rock_Medium_1', 'nature/Rock_Medium_2', 'nature/Rock_Medium_3'];

const SCENES: SceneDef[] = [
  {
    id: 'white', label: 'White void',
    sky: { top: '#6fb4ee', horizon: '#ffffff' },
    floor: { color: '#ffffff', unlit: true, shadow: 0.22 },
    fade: [6, 26],
  },
  {
    id: 'studio', label: 'Studio',
    sky: { top: '#59616d', horizon: '#aab0b9' },
    floor: { color: '#aab0b9', unlit: true, shadow: 0.35 },
    fade: [5, 18],
  },
  {
    // Dark, with a warm and a cold light from behind: for portraits.
    id: 'spotlight', label: 'Stage lights',
    sky: { top: '#0a0c13', horizon: '#2a3144' },
    floor: { color: '#2a3144', unlit: true, shadow: 0.55 },
    fade: [4, 14],
    light: { color: '#fff4e8', key: 1.15, fill: 0.86 },
    lamps: [{ at: [-1.1, 1.8, -1.9], color: '#ff7a4a', strength: 7 }, { at: [1.1, 2, -1.9], color: '#4f9dff', strength: 8 }],
  },
  {
    id: 'sunset', label: 'Sunset',
    sky: { top: '#3d4f94', horizon: '#ffb27a', clouds: 0.35 },
    floor: { color: '#c98d5e', patches: '#a8683f' },
    fade: [10, 42],
    light: { color: '#ffd3a8', key: 1.05, fill: 0.8 },
    place: [
      ...strewn(11, ['nature/DeadTree_1', 'nature/DeadTree_3'], 7, 11, 26, 6, [0.6, 0.9]),
      ...strewn(12, ROCKS, 14, 8.8, 26, 3, [0.6, 1.4]),
      ...strewn(13, ['nature/Pebble_Round_1', 'nature/Pebble_Round_3'], 26, 1.4, 9, 0.7),
      ...strewn(14, ['nature/Grass_Wispy_Tall'], 14, 4, 16, 1.6, [0.4, 0.6]),
    ],
  },
  {
    id: 'night', label: 'Starry night',
    sky: { top: '#060a24', horizon: '#2c3a72', stars: 1 },
    floor: { color: '#41527a', patches: '#2f3d63' },
    fade: [8, 36],
    light: { color: '#a9bfff', key: 0.7, fill: 0.55 },
    place: [
      ...strewn(21, ['nature/Pine_1', 'nature/Pine_3'], 26, 10, 26, 2.8, [0.8, 1.4]),
      ...strewn(22, ROCKS, 7, 8.8, 18, 3, [0.4, 0.9]),
    ],
  },
  {
    id: 'meadow', label: 'Meadow',
    sky: { top: '#3f8fe0', horizon: '#d3ecfb', clouds: 0.95 },
    floor: { color: '#7fae4e', patches: '#5f9440' },
    fade: [14, 44],
    light: { color: '#fff6e2', key: 1.05 },
    place: [
      ...strewn(31, TREES, 15, 11, 26, 4.5),
      ...strewn(32, ['nature/Bush_Common_Flowers'], 14, 8.6, 20, 2.4),
      ...strewn(33, ['nature/Flower_3_Group', 'nature/Flower_4_Group'], 26, 2.4, 11, 1, [0.25, 0.42]),
      ...strewn(34, ['nature/Grass_Common_Short', 'nature/Grass_Common_Tall', 'nature/Clover_1'], 110, 1.3, 11, 0.45, [0.25, 0.45]),
      ...strewn(35, ROCKS, 5, 8.8, 16, 4, [0.4, 0.8]),
    ],
  },
  {
    id: 'woods', label: 'Dark woods',
    sky: { top: '#2b4a4c', horizon: '#6f9088' },
    floor: { color: '#4d5a3a', patches: '#37432c' },
    fade: [6, 26],
    light: { color: '#d4ecd8', key: 0.85, fill: 0.7 },
    place: [
      ...strewn(41, ['nature/TwistedTree_1', 'nature/Pine_1', 'nature/Pine_3'], 24, 9.5, 23, 3.4, [0.8, 1.2]),
      ...strewn(42, ['nature/Fern_1', 'nature/Plant_7_Big'], 34, 2.6, 13, 1.2, [0.5, 0.9]),
      ...strewn(43, ['nature/Mushroom_Common'], 16, 1.5, 8, 0.8, [0.6, 1.2]),
      ...strewn(44, ROCKS, 7, 8.8, 16, 3, [0.5, 0.9]),
      ...strewn(45, ['nature/Grass_Wispy_Tall'], 30, 2.6, 12, 1, [0.3, 0.5]),
    ],
  },
  {
    id: 'village', label: 'Village',
    sky: { top: '#4c97df', horizon: '#dcecf5', clouds: 0.8 },
    floor: { color: '#a89272', patches: '#8f9a5e' },
    fade: [18, 55],
    light: { color: '#fff1d8' },
    maxDistance: 6.4,
    place: [
      ...house(-7.5, -11, 22), ...house(4.5, -14, -8, false), ...house(14, -5, -72),
      ...house(-15, 2, 85, false), ...house(8, 16, 200), ...house(-7, 17, 165, false),
      { model: 'fantasy/Stall_Empty', at: [3.6, -7.2], turn: -14 },
      { model: 'fantasy/FarmCrate_Apple', at: [2.2, -6.6], turn: 12 },
      { model: 'fantasy/Barrel_Apples', at: [1.5, -7.1] },
      { model: 'fantasy/Barrel', at: [-3.2, -6.7] }, { model: 'fantasy/Barrel', at: [-2.5, -7.1] },
      { model: 'fantasy/Crate_Wooden', at: [-4.2, -6.4], turn: 25 },
      { model: 'village/Prop_Wagon', at: [-7.4, -2], turn: 40 },
      ...fence(9.5, 4.5, 65, 3), ...fence(-9.5, 8, -55, 3),
      ...strewn(51, TREES, 9, 21, 30, 6),
      ...strewn(52, ['nature/RockPath_Round_Small_1', 'nature/Pebble_Round_1'], 18, 1.6, 8, 1),
    ],
  },
  {
    id: 'tavern', label: 'Tavern',
    sky: { top: '#0d0806', horizon: '#1d120c' },
    floor: { color: '#3a2618' },
    fade: [12, 40],
    light: { color: '#ffd9ac', key: 0.75, fill: 0.62 },
    maxDistance: 5.4,
    lamps: [{ at: [-2.6, 2.4, -3.6], color: '#ff9a45', strength: 9 }, { at: [2.8, 2.4, -3.6], color: '#ff9a45', strength: 9 }],
    place: [
      ...room(12, 2, 'village/Floor_WoodDark', (side, i) => [
        { model: side === 0 && (i === 1 || i === 4) ? 'village/Wall_Plaster_Window_Wide_Round' : 'village/Wall_UnevenBrick_Straight', at: [0, 0] },
        ...(side === 0 && (i === 1 || i === 4) ? [{ model: WINDOW, at: [0, 0] } as PlacedModel] : []),
        { model: 'village/Wall_Plaster_Straight', at: [0, 0, 3] },
      ]),
      ...[1, 2, 3].flatMap((side) => group([
        { model: 'fantasy/Shield_Wooden', at: [-1, -5.88, 1.9] },
        { model: 'fantasy/Shield_Wooden', at: [1, -5.88, 1.9] },
        { model: 'fantasy/Banner_1_Cloth', at: [-3, -5.86, 2.9] },
        { model: 'fantasy/Banner_1_Cloth', at: [3, -5.86, 2.9] },
      ], 0, 0, -90 * side)),
      { model: 'fantasy/Workbench', at: [0, 5.4], turn: 180 },
      { model: 'fantasy/WeaponStand', at: [-5.3, 0], turn: 90 },
      { model: 'fantasy/Barrel', at: [-5.2, 5.2] }, { model: 'fantasy/Barrel', at: [-4.4, 5.3] },
      { model: 'fantasy/Bookcase_2', at: [0, -5.5] },
      { model: 'fantasy/Barrel', at: [-5.2, -5.1] }, { model: 'fantasy/Barrel', at: [-4.4, -5.3] }, { model: 'fantasy/Barrel', at: [-5.2, -4.3] },
      { model: 'fantasy/Table_Large', at: [-3, -3.4] },
      { model: 'fantasy/Bench', at: [-3, -2.6] }, { model: 'fantasy/Bench', at: [-3, -4.2] },
      { model: 'fantasy/Mug', at: [-3.6, -3.3, 0.86] }, { model: 'fantasy/Bottle_1', at: [-2.4, -3.5, 0.86] },
      { model: 'fantasy/Table_Large', at: [3.2, -3.4] },
      { model: 'fantasy/Stool', at: [2.5, -2.5] }, { model: 'fantasy/Stool', at: [3.9, -2.5] },
      { model: 'fantasy/CandleStick_Triple', at: [3.2, -3.4, 0.86] },
      { model: 'fantasy/Cabinet', at: [5.3, 0], turn: -90 },
      { model: 'fantasy/Crate_Wooden', at: [5, 4.9], turn: 10 },
      { model: 'fantasy/Chandelier', at: [0, -1.8, 5] },
    ],
  },
  {
    id: 'station', label: 'Space station',
    sky: { top: '#04060f', horizon: '#0b1226', stars: 1 },
    floor: { color: '#1b212e' },
    fade: [16, 50],
    light: { color: '#dbe8ff', key: 0.85, fill: 1.15 },
    maxDistance: 5.4,
    lamps: [{ at: [-3.5, 2.6, -3.5], color: '#4fb4ff', strength: 8 }, { at: [3.5, 2.6, -3.5], color: '#ff7a4a', strength: 5 }],
    place: [
      // These pieces have the wall on the -x edge of a 4 m tile.
      ...room(12, 4, 'scifi/Platform_DarkPlates', (side, i) => [
        { model: side === 0 && i === 1 ? 'scifi/WallAstra_Straight_Window' : i === 1 ? 'scifi/WallAstra_Straight_Divided' : 'scifi/WallAstra_Straight', at: [0, 2], turn: -90 },
        { model: 'scifi/TopAstra_Straight', at: [0, 2], turn: -90 },
        ...(i === 1 ? [] : [{ model: 'scifi/TopCables_Straight', at: [0, 2], turn: -90 } as PlacedModel]),
      ]),
      { model: 'scifi/Prop_Computer', at: [-2.9, -3.6], turn: 20 },
      { model: 'scifi/Prop_Barrel_Large', at: [3.4, -3.7] },
      { model: 'scifi/Prop_Crate3', at: [2.3, -3.8, 0.5], turn: 12 },
      { model: 'scifi/Prop_Chest', at: [-3.6, 1.8], turn: 90 },
    ],
  },
];

const ELEMENTS: ElementDef[] = [
  { id: 'chest', label: 'Treasure chest', model: 'fantasy/Chest_Wood' },
  { id: 'barrel', label: 'Barrel', model: 'fantasy/Barrel' },
  { id: 'crate', label: 'Crate', model: 'fantasy/Crate_Wooden' },
  { id: 'apples', label: 'Apple crate', model: 'fantasy/FarmCrate_Apple' },
  { id: 'anvil', label: 'Anvil', model: 'fantasy/Anvil_Log' },
  { id: 'cauldron', label: 'Cauldron', model: 'fantasy/Cauldron' },
  { id: 'workbench', label: 'Workbench', model: 'fantasy/Workbench' },
  { id: 'bookcase', label: 'Bookcase', model: 'fantasy/Bookcase_2' },
  { id: 'weapons', label: 'Weapon stand', model: 'fantasy/WeaponStand' },
  { id: 'dummy', label: 'Training dummy', model: 'fantasy/Dummy' },
  { id: 'candles', label: 'Candle stand', model: 'fantasy/CandleStick_Stand', glow: { color: '#ffa04d', strength: 2.5, height: 1.7 } },
  { id: 'stall', label: 'Market stall', model: 'fantasy/Stall_Empty' },
  { id: 'bench', label: 'Bench', model: 'fantasy/Bench' },
  { id: 'wagon', label: 'Wagon', model: 'village/Prop_Wagon', turn: 90 },
  { id: 'tree', label: 'Tree', model: 'nature/CommonTree_1', scale: 0.6, room: 0.7 },
  { id: 'pine', label: 'Pine', model: 'nature/Pine_1', scale: 0.6, room: 0.7 },
  { id: 'rock', label: 'Rock', model: 'nature/Rock_Medium_1', scale: 0.5 },
  { id: 'bush', label: 'Bush', model: 'nature/Bush_Common_Flowers', scale: 0.75 },
  { id: 'flowers', label: 'Flowers', model: 'nature/Flower_4_Group', scale: 0.4 },
  { id: 'mushrooms', label: 'Mushrooms', model: 'nature/Mushroom_Common', scale: 1.4 },
  { id: 'scifiChest', label: 'Sci-fi chest', model: 'scifi/Prop_Chest' },
  { id: 'scifiBarrel', label: 'Sci-fi barrel', model: 'scifi/Prop_Barrel_Large' },
  { id: 'computer', label: 'Computer', model: 'scifi/Prop_Computer', glow: { color: '#4fc3ff', strength: 1.5, height: 1.2 } },
  { id: 'floorLight', label: 'Floor light', model: 'scifi/Prop_Light_Floor', glow: { color: '#bfe4ff', strength: 2, height: 0.5 } },
];

/** `baseUrl`: where the files of `public/stage` are served, with a slash at the end. */
export function createStage(baseUrl: string): StageSet {
  return {
    kitUrl: (kit) => `${baseUrl}${kit}.glb`,
    scenes: SCENES.map((scene) => ({ ...scene, image: `${baseUrl}scenes/${scene.id}.webp` })),
    elements: ELEMENTS,
  };
}
