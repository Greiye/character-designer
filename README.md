# Character Designer

A "create your character" editor built as a module. One character profile shows as **stylized 3D**, **anime 3D**, **low-poly 3D**, **low-poly anime**, a **PSX** heroine, a moving anime **portrait** and **2D sprites facing eight directions**. Tabs (Face, Hairstyle, Body, Outfit, Armor, Accessories, Look) run along the top, a rail lists the parts of the open tab with their presets beside it, the character stands in the middle and the sliders are under **Parameters** on the right. It has swappable options, color tints, a textured face with a decal set per expression and a paint layer, point-buy stats, randomize, reset, and JSON import/export. The saved character is a portable profile that other games load. The core knows nothing about pixels or meshes, so the same file drives every look.

- **Core** (`src/core`): registry of slots, parts and tint channels; the character JSON format; store, randomize, import/export, migrations. No DOM, no three.js.
- **Sprites** (`src/renderers/sprites`, `src/sprites`): draws the character as eight-direction sprite sheets, and plays them in a game. See [2D sprites](#2d-sprites).
- **Layered 2D renderer** (`src/renderers/layered2d`): option thumbnails and flat portraits. Stacks full-canvas transparent images by z-order and tints grayscale layers with a multiply pass.
- **3D renderer** (`src/renderers/three`): one Object3D per equipped slot, keyed by the same part ids; tint channels live on materials. Draws the face texture, hangs accessories off attach points, and can switch expressions at runtime. Ships with low-poly placeholder parts and a glTF binding for real models.
- **Stylized look** (`src/content/stylized`, assets in `public/stylized`): hand-painted characters on Quaternius' base bodies, with face sliders, expressions, cloth, swaying hair and private face scans.
- **Anime look** (`src/content/anime`): the stylized bodies and clothes with an anime head, layered hair and soft two-tone shading. No asset files of its own.
- **Portrait look** (`src/renderers/portrait`, `src/content/portrait`): a visual-novel style bust drawn live on a canvas. It breathes, blinks, talks, and its hair sways. See [Portraits](#portraits).
- **PSX look** (`src/content/psx`): low-poly characters in the style of late-1990s games, at most 1,357 triangles in any outfit (an apron and horns add up to 140 more). A female and a male body share one 512 px texture layout, and the hair has a 256 px texture; everything is painted in code. Tops, bottoms, shoes, gloves, scarf, hair and beard can be swapped freely: `wear.ts` says how far each garment stands off the body and where it ends, `clothes.ts` paints it (swimwear is painted only), `hair.ts` holds the hairstyles. `gear.ts` holds the apron, sewn-on patches and horns. `worn.ts` adds armor, hats, glasses, jewelry, tusks, cat ears and tails: the low-poly shapes fitted to these bodies, in a mesh of their own on top of the budget, with a coarse grain and vertex colors. Hair that stands up is held down under a hat. The Wayfarer set is the original heroine's outfit; the built-in character Kazka uses them. Races change size and skin here, with pointed ears and curled horns where they have them.
- **The frame** (`src/content/frame`, files in `public/frame`): what the 3D Low Poly Anime section shows now. One standard body; heads and outfits are cut off finished characters along their paint and fitted over it (`assets-src/frame`), and the body's triangles under a garment are left out. Sliders for bust, glutes and thighs; the soft chest and hips move the garment, each as much as its cloth gives. The faces are painted with the hair, so a head and its hair are one piece, and hair and clothes keep their painted colors. Men's builds use the same body with a flat chest for now. `frame.json` and the GLB files are plain data in metres, for game engines too. Source characters by Vault Models, CC BY 4.0 (`public/frame/README.md`).
- **Low-poly anime look** (`src/content/lowanime`): the standard for ultra low poly characters. About 1,900 triangles, never over 2,000 in plain clothes or 2,500 with armor, a long coat or long hair (`tests/lowanime.test.ts` checks it); a little over eight heads tall, hands with fingers. Unlit, in hard pixels, no outline: clothes and skin are baked with their light into coarse pixels (`pixels.ts`), eyes, brows and mouth are finer (`face.ts`, ten expressions). It shares the PSX look's texture layout, rig, garments and export (`src/content/psx/pack.ts`), so a garment added there shows here too, repainted by the brush's `flatPaint` mode. `figures.ts` holds the two bodies and the skull, `shapes.ts` builds them, `wear.ts` holds what differs from the PSX garments, `hair.ts` the hairstyles. Armor, hats and glasses are the PSX pieces, simplified on load to the triangles that are left: wait for `slimReady` before the first render. The same recipe modeled in Blender is in `assets-src/ultra-low-poly`.
- **Imported models** (`src/content/vrm`): shows imported VRM avatars, such as the built-in Alice Chan. See [Imported models](#imported-models-vrm).
- **Backgrounds and props** (`src/content/stage`, assets in `public/stage`): ten places to stand in and things to put around the character, for every view.
- **UI** (`src/ui`): the designer panel. It only talks to the store and the `CharacterRenderer` interface, so switching 2D/3D is a button.
- **Placeholder content** (`src/content/placeholder`): original SVG shapes, low-poly three.js characters, canvas-drawn face decals and stats, so everything runs before real art exists.

**Play it:** https://greiye.github.io/character-designer/ (deployed from `main` by `.github/workflows/deploy.yml`; Pages source: GitHub Actions).

## Run it

```bash
npm install
npm run dev        # demo at http://localhost:5173
npm test           # unit + UI tests (Vitest)
npm run build      # typecheck + demo build to dist/demo
npm run build:lib  # ESM library to dist/lib + types to dist/types
```

While the frame of 3D Low Poly Anime is being built, the demo shows that section alone (`SECTIONS` in `src/demo/main.ts`; `null` brings the others back). With all of them, the demo opens in the stylized look; the list on the left (**3D Stylized**, **3D Anime/Vroid**, **3D Low Poly**, **3D Low Poly Anime**, **3D Pixel** for the PSX look, **Unstandardized Models** for finished models, **2D Vector Portrait Live2D** and **2D Pixel** for the sprites) switches the view of the same character (drag to orbit, right-drag to pan; in the portrait too, dragging sideways turns the figure all the way round, **Close-up** for the face). Your current character autosaves to `localStorage`, and **Undo** steps back through every change, Reset and Randomize included.

## Use it from another project

The package builds itself on install (`prepare`), so a private GitHub dependency works:

```bash
npm install github:Greiye/character-designer
```

Entry points:

| Import | What |
| --- | --- |
| `@greiye/character-designer` | core: types, `PartRegistry`, `CharacterStore`, `importCharacter`, `serializeCharacter`, `CharacterRenderer` |
| `@greiye/character-designer/renderer-2d` | `Layered2DRenderer`, `planLayers`, `Z` layer constants |
| `@greiye/character-designer/renderer-three` | `ThreeRenderer` and pack types (needs `three` installed) |
| `@greiye/character-designer/renderer-models` | `ModelRenderer`: any GLB as it is, see [Unstandardized models](#unstandardized-models) (needs `three`) |
| `@greiye/character-designer/sprites` | `SpritePlayer`, directions and sheet types for games (no three.js) |
| `@greiye/character-designer/renderer-sprites` | `SpriteBaker`, `SpriteRenderer`: draw the sheets (needs `three`) |
| `@greiye/character-designer/export` | Characters as GLB, portrait and sprite files for games, see [Export for games](#export-for-games) (needs `three`) |
| `@greiye/character-designer/renderer-portrait` | `PortraitRenderer`, `PortraitMotion` |
| `@greiye/character-designer/ui` | `Designer` (injects its own CSS) |
| `@greiye/character-designer/content/placeholder` | placeholder registry + 2D pack |
| `@greiye/character-designer/content/placeholder/three` | placeholder 3D pack |
| `@greiye/character-designer/content/portrait` | portrait art (`portraitArt`, `drawPortrait`) |
| `@greiye/character-designer/content/psx` | PSX 3D pack |
| `@greiye/character-designer/content/lowanime` | Low-poly anime 3D pack |
| `@greiye/character-designer/content/stylized` | stylized 3D pack, face scan reader and store |
| `@greiye/character-designer/stylized/*` | its asset files (about 19 MB), to serve from your own site |
| `@greiye/character-designer/content/vrm` | imported VRM avatars (`vrmPack`, `vrmFiles`, `loadVrm`) |
| `@greiye/character-designer/content/stage` | backgrounds, props and scenery |
| `@greiye/character-designer/stage/*` | their models and pictures (about 5 MB), to serve from your own site |

Embed the full editor:

```ts
import { PartRegistry } from '@greiye/character-designer';
import { Layered2DRenderer } from '@greiye/character-designer/renderer-2d';
import { Designer } from '@greiye/character-designer/ui';
import { placeholderRegistry, placeholderPack2D } from '@greiye/character-designer/content/placeholder';

const registry = new PartRegistry(placeholderRegistry);
const designer = new Designer(document.getElementById('app')!, {
  registry,
  thumbnails: new Layered2DRenderer(registry, placeholderPack2D),
  renderers: [{ id: '2d', label: '2D', create: () => new Layered2DRenderer(registry, placeholderPack2D) }],
  onChange: (character) => console.log(character), // e.g. sync to another tool
});
```

Or only read characters (TTRPG tool, text RPG, lore repo):

```ts
import { PartRegistry, importCharacter } from '@greiye/character-designer';

const { character, warnings } = importCharacter(jsonText, registry);
```

### Option icons

The designer pictures every option in the style of the open view. A renderer offers this with `icons()`:

- **Outfits and poses** are pictured whole, with `drawLook`.
- **3D looks** photograph their own models. `ThreePack.icons` says how each slot is framed (`IconShot`: what to look at, how close, from where, and what stays on). Both placeholder looks use `OPTION_SHOTS` in `src/content/placeholder/icons.ts`. Filters and texture styles show in the icons too.
- **2D sprites** draw the same shots as sprites. **Portraits** cut squares out of the drawing (`PortraitArt.icons`).
- Options a view has no picture of fall back to `thumbnails`: slots below a portrait's edge.

Icons are drawn one at a time and kept, so going back to a tab is instant.

## View options

**Options** over the preview has backgrounds, props and scenery, a filter, and switches and sliders for idle movement, T-pose, blinking, animation speed, hair and accessory physics, cloth physics, soft chest and hips, pulling with the mouse, wind, which extras show, detail, light, camera and quality. Each view lists what it supports. They describe how a character is shown, not the character, so they are kept in the browser (next to the autosave) and never go into the JSON.

Games set the same things on the renderer, or give the designer other starting values:

```ts
renderer.setOptions({ wind: true, windStrength: 0.8, windDirection: 90, clothLooseness: 1.3, quality: 'low' });
new Designer(container, { registry, renderers, viewOptions: { quality: 'medium' } });
designer.setViewOptions({ hidden: ['hat'] });
```

**Filters** redraw either 3D look: `flat` (plain colors, no light), `cel` (stepped shade and ink lines), `comic` (halftone dots, heavy lines), `sketch` (pencil hatching), `wash` (brushed ink darks, pale skin, screentone and loose lines) and `pixel` (big pixels). `outline` sets the line thickness, 0 for none:

```ts
renderer.setOptions({ filter: 'cel', outline: 1.5 });
```

**Wireframe** (`wireframe`, in every 3D look) shows the mesh: `over` (lines on the model), `clay` (lines on plain clay) or `lines` (see-through). **Rig bones** (`bones`) draws the skeleton over the character.

They work on whatever materials a pack uses (`src/renderers/three/filters.ts`), so new looks and parts get them for free; unlit materials keep their color. A game that draws `renderer.object` in its own scene can use the shading without the lines and pixels: `const f = new CharacterFilters(); f.set('cel', 1, 1);` then `f.prepare(renderer.object)` after each `render(character)`.

`ViewOptions` in `src/core/options.ts` documents every field, with defaults and ranges. Only optional slots and those marked `hideable` can be hidden, so a character is always dressed. A pack adds its own options with `viewOptions` and `setOptions`. `designer.stageFooter` is a bar under the preview for a page's own controls.

## Backgrounds, props and T-pose

```ts
import { createStage } from '@greiye/character-designer/content/stage';

const stage = createStage('/stage/'); // folder with the asset files
const renderer = new ThreeRenderer(registry, pack, { stage });
new Layered2DRenderer(registry, pack2D, { scenes: stage.scenes }); // the same places as pictures
renderer.setOptions({ scene: 'white', elements: ['chest', 'tree'], tPose: true });
```

- **Scenes:** `white` (plain white floor, unending sky), `studio`, `sunset`, `night`, `meadow`, `woods`, `village`, `tavern`, `station`. Each has a sky, a floor that fades into the horizon, its own light and, except for the first two, scenery all around. In a scene the camera stays above the floor and, indoors, inside the walls.
- **Elements:** chest, barrel, anvil, training dummy, market stall, tree, rock, sci-fi computer and more; they line up around the character without overlapping. The Portrait and 2D views have scenes only, as pictures (`scenes: stage.scenes` in their options).
- **T-pose** (`tPose`) replaces the idle clip: other clips still play and come back to it. `renderer.play('tPose')` and `play('aPose')` hold the pose once. A pack offers the option by naming a `tPoseAnimation`.
- **Adding one:** list its models in `scripts/stage/kits.json`, build the kits with `scripts/stage/build.mjs`, describe it in `src/content/stage/index.ts`, then take its picture with `scripts/stage/pictures.mjs`. Models load only when a scene or element needs them.
- **Source:** Quaternius' Fantasy Props, Medieval Village, Modular Sci-Fi and Stylized Nature MegaKits (Standard, CC0 1.0), see `public/stage/LICENSE.txt`.

## Pulling hair and clothes

In the 3D looks, people can drag hair, scarves, pendants, hoop earrings and clothes with the mouse or a finger. They follow the pointer and swing back when let go; dragging anything else still turns the camera. **Pull hair and clothes** in the options (`setOptions({ drag: false })`) switches it off, and so does `drag: false` in the renderer's constructor.

- **Spring joints** (`SpringBones.grab`): the held joint goes to the pointer and the joints above it in the chain give way. `userData.grab = false` on a bone or object keeps the pointer off it; the female body's soft bones have that.
- **Stylized cloth** (`ClothSheet.grab`): the held patch of the net gets extra slack until it is let go. Cloth held down by armor stays put.
- **Low-poly clothes and stylized hair** have no joints or net there, so a `Pinch` (`src/renderers/three/grab.ts`) bends the mesh around the held spot. Armor, shoes, gloves and hats don't give.

A game with its own pointer handling calls `renderer.grab(raycaster)`, moves the grip with `grip.pull(worldPoint)` and ends with `grip.release()`. A pack makes its own parts pullable with `grab(root, hit)`.

## Character JSON

Defined in `src/core/types.ts`, with a JSON Schema in `schema/character.v3.schema.json`.

```json
{
  "format": "greiye.character",
  "version": 3,
  "id": "6f1c…",
  "name": "Wren",
  "registry": "placeholder",
  "parts": { "race": "race.elf", "heritage": null, "hair": "hair.long", "eyes": "eyes.sharp", "brows": "brows.stern", "mouth": "mouth.smirk",
             "top": "top.field", "bottom": "bottom.cargo", "shoes": "shoes.boots", "gloves": null,
             "chest": "chest.soldier", "shoulders": null, "arms": null, "belt": "belt.soldier", "legs": null, "back": null,
             "body": "body.slim",
             "hat": null, "glasses": "acc.glasses", "mask": null, "earrings": "earrings.studs", "neck": null },
  "piecesOff": ["chest.back"],
  "tints": { "skin": "#e0b08f", "hair": "#c0392b", "eyes": "#3f8f6b",
             "outfitPrimary": "#1e272e", "outfitSecondary": "#c9a227", "accent": "#c0392b" },
  "meta": { "lore": { "file": "lore/wren.md" } },
  "personality": {
    "set": "placeholder.personality",
    "traits": {
      "demeanor": { "roll": 13, "entry": "curious", "text": "Curious, asks too many questions" },
      "drive": { "roll": 4, "entry": "mastery", "text": "Master their craft" }
    }
  },
  "stats": { "str": 4, "dex": 7, "con": 5, "int": 8, "wis": 6, "cha": 5, "luck": 5 },
  "face": { "expression": "smug" },
  "shape": { "jaw": 0.4, "eyeSpacing": -0.2 },
  "skin": {
    "details": [{ "design": "tattoo.rose", "area": "rightArm", "x": 0.14, "y": 0.57, "size": 11 }],
    "makeup": { "lipstick": { "color": "#b3202e", "strength": 0.7 } }
  },
  "created": "2026-12-02T09:00:00.000Z",
  "updated": "2026-12-02T09:05:00.000Z",
  "check": "1a2b3c4d5e6f70"
}
```

- `parts` maps slot id to part id (`null` = empty optional slot). `tints` maps tint channel to `#rrggbb`.
- `piecesOff` is optional: pieces of the worn parts that are left off, see [Clothes and armor](#clothes-and-armor). Builds from before it ignore it and show the whole part.
- `meta` belongs to other tools. The designer never touches it, so lore links or stats survive a round trip.
- Import is forgiving: a part or color the current registry doesn't know falls back to the default and comes back as a warning, so a character made with a bigger art pack still opens in a smaller one. Parts the registry has `retired` turn into what replaced them, so files with the old single `outfit` keep their clothes.
- `personality` is optional. Each trait keeps the die result, the entry id and the text, so a game can show or use the text without the roll tables.
- `stats` (v2) holds point-buy stats, e.g. `{ "str": 7, "int": 6, "luck": 4 }`. They are **cosmetic**: games show them as flavor (titles, dialogue, idle animations) and never use them for gameplay numbers.
- `face` (v2) holds the default expression and an optional painted layer: `{ "expression": "smug", "paint": "data:image/png;base64,…" }`.
- `shape` (v3) holds the face and [body](#body-types-and-proportions) sliders, `-1` to `1`; sliders at 0 are left out.
- `skin` is optional: tattoos, scars, freckles, moles and makeup, see [Skin details and makeup](#skin-details-and-makeup). Files without it load as before.
- `likeness` (v3) names the face scan the stylized look wears: `{ "id": "me", "name": "Me" }`. The scan itself is never in the file.
- `model` is optional and names an imported model: `{ "id": "alice-chan", "name": "Alice Chan" }`. The model file is never in the JSON.
- `check` (v2) is a checksum of everything else, written on export. `importCharacter` returns `integrity: 'ok' | 'modified' | 'unsealed'`. A `modified` file was hand-edited after export: it **still loads**, and the designer shows an "Edited outside the designer" tag. Anyone can recompute the checksum, so treat it as a tamper hint between friends, not security.
- v1 and v2 files load and upgrade. The old single `accessory` slot moves to its new area slot (a part saved under a slot the registry no longer has follows the part to its new slot).
- Changing the format: bump `CHARACTER_VERSION` and add a step to `migrations` in `src/core/schema.ts`. Old files then upgrade on import.

## Stats (point-buy, cosmetic)

```ts
import { CharacterStore, importCharacter } from '@greiye/character-designer';
import { placeholderStats } from '@greiye/character-designer/content/placeholder';

// Every stat starts at `base` (5); raising one costs a point from `pool` (10), lowering below base refunds one.
store.setStat('luck', 8);
const { character } = importCharacter(json, registry, { stats: placeholderStats });
```

Import clamps out-of-range values, drops unknown stats and reports an over-budget spread as a warning; it never refuses the file. Pass your own `StatsDef` for other stat lists.

## Face: expressions and paint

The eye, brow and mouth parts set the shapes; the expression picks the pose (`resolveFace` in `src/content/placeholder/face.ts`). Layered 2D draws them as decals, the low-poly look and the sprites as small shapes. Every expression (neutral, happy, laugh, angry, sad, surprised, smug, wink, shout, sleepy) has its own eyes, brows and mouth. The saved `face.expression` is the character's default; the Face tab also has a paint editor whose layer is drawn over the face.

In a game, show a reaction without touching the profile:

```ts
const view = new ThreeRenderer(registry, placeholderPackThree);
await view.render(character);
await view.setExpression('laugh'); // null goes back to the default
```

## Skin details and makeup

The Skin tab puts tattoos, scars, freckles and moles on the body, and eye shadow, eyeliner, blush and lipstick on the face. They are drawn into the skin's color, so they add no triangles, and they show in the 3D looks, the sprites and the portraits. "Place on the body" lets you tap or drag on bare skin in the preview.

```ts
import { PLACEHOLDER_SKIN, drawSkinDesign } from '@greiye/character-designer/content/placeholder';

const store = new CharacterStore(registry, undefined, { skin: PLACEHOLDER_SKIN });
const i = store.addSkinDetail('tattoo.rose');            // at the design's usual place
store.setSkinDetail(i, { area: 'leftLeg', x: 0, y: 0.7, size: 9, angle: 15, color: '#8a2331' });
store.setMakeup('lipstick', { color: '#b3202e', strength: 0.7 }); // null takes it off

new Designer(element, { registry, renderers, skin: { ...PLACEHOLDER_SKIN, draw: drawSkinDesign } }); // turns the tab on
```

- A place is saved on the body, not on a model, so it stays on the same spot in every look and body type. `area` is `face`, `neck`, `torso`, `leftArm`, `rightArm`, `leftLeg` or `rightLeg`. `x` is turns around it from the front (`0.5` is the back), `y` runs from its top (0) to its end (1), and `size` is in centimeters. On the face, `x` and `y` are the same square as the face paint. Up to 40 details, later ones on top.
- Order on the face: skin, makeup and details, then face paint. Clothes, armor and hair cover them.
- Import with `importCharacter(json, registry, { skin: PLACEHOLDER_SKIN })` drops designs that don't exist, with a warning. Without `skin` everything readable is kept.
- To add a design: draw it in `src/content/skin/designs.ts` and list it in `DESIGNS` with its usual places. All art there is original canvas drawing.
- For a new 3D look: give `SkinLayer` (`src/content/skin/layer.ts`) the bind pose joints, `prepare` the skin geometry, `patch` its material and call `update` on each render.

## Accessories and attach points

Accessories have one slot per area: `hat`, `glasses`, `mask`, `earrings`, `neck`. A mask covers the mouth, hides tusks, and a beard goes inside it. Each 3D accessory is built under an attach point from the pack's `anchors` (`crown`, `eyes`, `head`, `neck`; `earL`, `earR` and `back` are there too). Games can parent their own objects to the same points with `renderer.anchor('crown')`, or take the whole figure with `renderer.object`.

## Personality roll tables

Random characters also get a personality, rolled on tabletop-style tables. The placeholder set (`src/content/placeholder/personality.ts`) has seven tables:

| Table | Die |
| --- | --- |
| Demeanor | d20 (some results cover two faces) |
| Drive | d12 |
| Quirk | d20 |
| Flaw | d12 |
| Bond | d10 |
| Accent | d20 (1–3 is no accent) |
| Under pressure | d6 |

Randomize rolls appearance and personality together. The Personality tab rolls all tables, rerolls one table, or picks an entry by hand. Reset only resets looks.

Pass your own set to the designer, or roll one in a game without any UI:

```ts
import { createRng, rollPersonality, validatePersonality, type PersonalityDef } from '@greiye/character-designer';

const tables: PersonalityDef = { id: 'myworld.personality', version: 1, tables: [/* ... */] };
validatePersonality(tables); // throws on a gap, an overlap or a range off the die
const npc = rollPersonality(tables, createRng(seed)); // same seed, same personality
```

An entry covers `min` to `max` (inclusive), so weighting is just a wider range: `{ id: 'calm', min: 1, max: 3 }` on a d6 comes up half the time. Traits rolled on another set survive import, so a game's own tables and the designer's can share one character file.

## Adding parts

1. **Registry** (`src/content/placeholder/registry.ts`, or your own registry file): add a `PartDef` with a new id and its slot. New slots go in `slots` with a category (tab) and the tint channels the UI should offer next to them.
2. **2D asset**: add an entry to the 2D pack's `parts` under the same id, with one or more layers (`src`, `z`, optional `tint`).
3. **3D asset** (later): add an entry to the 3D pack under the same id.
4. `checkCoverage(registry, pack)` lists parts a pack is missing and entries the registry doesn't know. `tests/packs.test.ts` runs it on the placeholder packs; copy that test for your own packs.
5. A part only some looks draw needs a `standIn` in the registry: the part of the same slot the others show instead, or `null` for nothing. The character still stores the part you picked.

For clothes that need a different drawing per body type, use `variantsBy: 'body'` with `variants: { 'body.slim': [...], 'body.broad': [...] }`. The 3D binding takes the same option. A pack that builds a new object when something else changes gives a `variantKey(character)`.

A 2D part that is out of frame on the character (shoes on a bust) has empty `layers` and an `icon`: layers that picture it alone, for its thumbnail.

## Characters: built in and saved

**Characters**, next to the name, opens a window to load a character that ships with the maker, one saved in this browser, or a file. Loading replaces the character being edited; **Undo** brings it back.

- **Built in:** `PLACEHOLDER_CHARACTERS` in `src/content/placeholder/characters.ts`, now Alice (low poly), Kori, Marina, Red Armor, Kazka and others. Alice Chan is `aliceChan()` there, apart from the list because a page has to serve her model file. To add one, make it in the maker, press **Export JSON** and paste the file's contents as the `character` of a new entry, with an `id`, a `name` and a line of `description`. `view` opens it in the look that draws it best. `tests/characters.test.ts` checks that every part and color exists. Loading makes a copy with an id of its own, so edits never change the built-in one. A game does the same with `createFromPreset(registry, preset).character`.
- **Saved:** kept in `localStorage` under `<storageKey>:characters`, a list of the same JSON that Export writes. Saving again updates the entry with the character's id; **Save as new** makes a copy. They stay in that browser: to move one, export it. With `storageKey: null` only the built-in ones are offered.
- Pass your own list to the designer as `characters`.

## Imported models (VRM)

**Characters → Load from a file…** also takes `.vrm` files, VRM 0.x and 1.0, e.g. from VRoid Studio or VRoid Hub. The avatar becomes a character with a `model`, and opens under **3D Anime/Vroid**, where it takes the place of the maker's anime figure (`replaces` in the demo's renderer list). The maker's clips, poses, props, expressions, talking, blinking, filters and backgrounds work on it, and its hair and clothes swing as the file says and can be pulled. Files people add stay in their browser (IndexedDB).

- **Not from the maker:** the avatar has its own body, hair, clothes and colors. The tabs for those only change what the other views draw.
- **Credit:** the line under the preview names the author and license from the file. It shows for every avatar.
- **Built in:** Alice Chan by [edisonlee55](https://github.com/edisonlee55/AliceChan), [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), unchanged, in `public/models/alice-chan`. That folder has its own license: credit the author, and share changed versions of the model or pictures of it under the same license. It is not in the library build. To ship another avatar, give `vrmFiles` its address and add a preset with its `model` id.
- **How it works:** `file.ts` reads both VRM versions into one description. `model.ts` bakes the meshes onto a new skeleton: T-pose, facing +z, the maker's bone names, no rotation in any bone at rest. So `retarget.ts` fits every clip as it does for the maker's own bodies. `loadVrm(data)` returns that as a `VrmModel` with no renderer in it, for exporters and games.
- **Left out:** expressions that change colors or textures, eyes that follow a target, and swinging chest bones. The motorbike and horse are built for taller bodies, so a small avatar's hands stop short of the handlebars.

```ts
import { vrmFiles, vrmPack } from '@greiye/character-designer/content/vrm';

const files = vrmFiles({ 'alice-chan': '/models/alice-chan.vrm' });
const view = new ThreeRenderer(registry, vrmPack(files));
await view.render({ ...character, model: { id: 'alice-chan', name: 'Alice Chan' } });
```

## Unstandardized models

The **Unstandardized Models** section shows finished GLB models exactly as their artists made them: own size, skeleton, materials and animations. Nothing is fitted to the maker's bodies, so clothes, hair, poses and expressions don't work on them, and they don't change with the character. **Export for games** hands out the same file, with only your own changes written into it.

**Sliders and paint** opens the edit panel (`src/demo/modelEditor.ts`). It works on any model:

- **Sliders** (`src/renderers/models/parts.ts`): length, thickness and size for each body part, found by the names of the bones (Mixamo, Unreal, VRM, Rigify and plain names). Left and right move together unless you separate them. A skeleton with other names gets a part for every bone. Shapes that are no skin of a skeleton get size and position sliders. The changes go into the resting shape, the joints and the clips' positions, never into bone scales, so animations and other programs read them without shear.
- **Paint** (`paint.ts`): pencil, eraser (brings the file's own pixels back), straight line, rectangle (outline or filled), fill and color picker, with square brushes of 1 to 64 whole pixels (slider, number, or `[` and `]`), on the model or on its flat texture. **Mirror** paints both sides of an upright or level axis of the flat texture at once; **Place axis** or the number moves it, in half pixels, for eyes that lie anywhere on a texture. Nothing is blended. On the model a stroke stays on the texture patch it touches; mirrored parts that share pixels change together.
- Changes are kept in the browser per file, with undo and redo. **Save model (.glb)** and **Save texture (.png)** write them out; `patch.ts` leaves everything else in the GLB as it was.
- `renderer-models` exports `ModelParts`, `Paper` and the rest for other apps; `ModelRenderer` has `reshape`, `openPapers`, `pick` and `edited`.

- **Courier** (`public/models/courier`) is original and the first character of the ultra low poly standard: about 1,900 triangles (up to 2,500 with armor, a long coat or long hair), three 256 × 256 textures with hard pixels and no lighting, no outline, modeled fingers, about 8 heads tall, and eyes, brows, mouth and blush as flat pieces in front of the face, whose texture holds the other expressions. `assets-src/ultra-low-poly` builds her: `pip install bpy numpy pillow`, then `python build.py <work folder> courier.glb`.
- **Nagi** (`public/models/nagi`, 10 MB): an original anime girl made for this project in Blender, with idle, walk and wave.
- **By other artists:** [Little Red (version 2)](https://sketchfab.com/3d-models/little-red-version-2-07364e40b9824c65b5ddc2683cf7e82f) by fangzhangmnm (253 triangles, 12 animations) and [Detective Girl](https://sketchfab.com/3d-models/detective-girl-434581dbb7a84abf9cc86b5da4db6eec) by borobon (2,773 triangles, 2 animations), both [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), unchanged, in `public/models/little-red` and `public/models/detective-girl`. Credit the authors when you share them. [Navy Swimmer](https://sketchfab.com/3d-models/low-poly-navy-swimmer-rigged-3d-character-7fc033cdf2024cfab3d2db9b995af8de) by Vault Models (9,942 triangles, no animations, in `public/models/navy-swimmer`) is CC BY 4.0 too, unchanged. They are not in the library build. `look` in `src/demo/models.ts` shows them as on their pages: `flat` for painted colors without shade, `backward` for a model that faces away. It changes the view, never the file.
- **Your own:** **Add model (.glb)** keeps a file in the browser (IndexedDB). Author and license show under the preview when the file names them, as Sketchfab's downloads do. Files packed with Draco, Meshopt or KTX2 don't open.
- **To ship another one:** put the GLB with its license in `public/models/<id>/` and add it to `CREDITED` with `here: true` in `src/demo/models.ts`.

## Editor layout, sliders and presets

- **Tabs:** the `tabs` option of `Designer` groups pages: `{ id: 'tab.body', label: 'Body', pages: ['body', 'race'] }`. Pages are the registry's categories plus `shape`, `skin`, `outfits`, `poses`, `personality` and `stats`. A page no tab names gets its own tab, and without `tabs` every page is one.
- **Sliders by part:** `slot` on a `ShapeSliderDef` puts the slider with that slot's options (eye width with the eyes). `shapePresets` are named slider settings, shown above them.
- **Fine eye sliders** (eye width, height and position, inner and outer corner, droop, upper and lower lid, their flatness, iris size) are drawn one by one in the anime look. The other looks have simpler eyes, so `carryEyes` in `src/content/placeholder/eyes.ts` turns them into the width, height, slant, position and iris each can show. The stylized look has no eye position, and iris size shows only in the anime look and the portrait.
- **Same garment in every look:** a part should look like the same thing in all six sections. When you change one, check the others.

## Outfits, poses and the sidebar

- **Outfits:** a character can hold up to 24 saved looks. `outfits` lists them, `outfit` names the one that is on, and `parts`, `piecesOff` and `tints` always say what the character wears now, so tools that ignore outfits still draw it right. An outfit holds the slots of the categories marked `wardrobe` (clothes, armor, accessories) and the colors only those slots use. Changing clothes changes the outfit that is on; Randomize and Reset step out of it first. In a game: `wearOutfit(registry, character, 'beach')` returns the character in that outfit, ready to render.
- **Poses:** `pose` is the clip the character rests in, e.g. `sit`. 3D looks play it in place of the idle clip and bring its props along; other clips still play over it and come back to it. The 2D view shows it as its animation; sprite sheets draw whatever clips are asked for. Portraits ignore it. The designer offers `PLACEHOLDER_POSES`. To add a held pose, put it in `src/content/humanoid/poses.ts` and list it there.
- **Locks:** `store.randomize(seed, { locks: new Set(['slot:hair', 'tint:hair', 'shape']) })` leaves those alone. `shape` is the face; sliders on another tab have their own, such as `shape:body`, and `skin` keeps tattoos, scars and makeup. In the designer they are the padlocks next to each option and color.
- **Sidebar:** locks, favorites and whether the sidebar is closed belong to the person, so they are kept in the browser (`<storageKey>:sidebar`), not in the character. `designer.setSidebar(false)` closes it.
- Files stay on format v3: all three fields are optional.

## Races and heritage

The Race tab has two slots. `race` (required, default `race.human`): human, elf, dwarf, halfling, orc, goblin, fiendkin, catfolk. `heritage` (may be empty): nine human heritages. Any race goes with any body type, hair, clothes and armor. They are looks only, like stats; games can read `parts.race` for flavor.

- **What a race changes** is in `src/content/placeholder/races.ts`, shared by both 3D looks: overall size, head size, pointed ears, nudges on the face sliders, and pieces (horns, tusks, cat ears, tails on spring bones). The 2D drawings are `RACES_2D` in `art2d.ts`. Horns and cat ears tuck in under hats that cover the head.
- **Heritage** gives skin, hair and eye colors to start from and small face nudges. People differ more within a group than between groups, so every color and slider stays free.
- **Colors:** a part can bring its own `palettes` per tint channel. The designer then offers those swatches and Randomize picks from them. Putting the part on moves a color the old part offered to the new one's first; custom colors stay. `registry.paletteFor(channel, parts)` gives the swatches.
- **Sliders** in the file are the character's own; the race's nudges are added when drawing (`withRaceShape`).
- **Size:** `ThreePack.stature` scales the figure inside `renderer.object`, which stays at scale 1 for games to move. Weapons, seats and mounts scale along.
- **Files** stay on format v3. Older files open as human with no heritage.
- **New race:** add the part to the registry, a `RaceLook` in `RACES`, and its 2D layers.

## Body types and proportions

The Body Type tab starts with male or female. Each has five builds: slim, average, athletic, broad and heavy. Female has three more, with proportions measured on reference figures: Hourglass (long legs, narrow waist), Swimmer (wide hips, narrow waist, full arms) and Kori (slender, like the operator in Iron Sparrow). Switching keeps the build where both have it; from the untouched average man it goes to Swimmer, the default for new women (`preferred` on the group). The face preset **Swimmer (whole face)** under Head has the matching face. Below are eight sliders: height, shoulders, waist, hips, and the length and size of arms and legs. They work with every build, race and outfit, in both 3D looks, anime, PSX and the 2D sprites.

- **In the file** there is still one part, `parts.body`. The ids from before keep their shape: `body.slim`, `body.average` and `body.broad` are male, `body.female` is the average female. The female builds are `body.female-slim`, `-athletic`, `-broad`, `-heavy`, `-hourglass`, `-swimmer` and `-kori`. Sliders are in `shape` (`height`, `shoulders`, `waist`, `hips`, `armLength`, `legLength`, `armSize`, `legSize`).
- **Male or female?** Use `isFemale(character.parts)`, not the id.
- **Builds** are rows in `BUILDS` (`src/content/placeholder/bodies.ts`): a modeled body, sometimes mixed with a second one, and multipliers, with `height` for the whole figure. A new row is a new build in every 3D look; layered 2D also needs its outline in `BODY_SHAPES` (`kit2d.ts`).
- **How it works:** `Warp` (`src/content/humanoid/physique.ts`) moves every point by its bone weights. Limbs stretch along the bone and thicken across it, the torso widens by height. Clothes, armor, joints and the soft bodies go through the same numbers, and clips are fitted to the new joints. Longer legs lift the body so that it stands on the floor.
- **Groups for your own slots:** `groups` on a slot and `group` on its parts give any slot the same switch. A slider with a `category` shows on that tab instead of Face shape.

## Clothes and armor

| Tab | Slots |
| --- | --- |
| Clothes | `top`, `bottom`, `shoes`, `gloves` (may be empty) |
| Armor | `chest`, `shoulders`, `arms`, `belt`, `legs`, `back` (all may be empty); helmets are in the `hat` slot |

Any piece goes with any other. Armor is looks only, like stats.

- **Beachwear:** trunks, denim shorts, swim briefs, sarong, tank top, open shirt, tied top, bikini top, one-piece, sandals, flip-flops, barefoot, sun hat and a cap worn backwards, on every body. The seven `beach-…` sets are whole outfits: `store.applySet('beach-trunks')`. The parts have the tag `beach` (`part.tags`), so a game can offer them on a beach level only, and `random: false`, so Randomize never picks them.
- **Dresses and suits:** camisole, halter top, full, pencil and gown skirt, suit jacket with tie, dinner jacket and dress trousers, on every body. A dress is a top and a skirt in one color, so they also mix with other clothes. Sets: `dress-summer`, `dress-midi`, `dress-gown`, `suit`, `suit-skirt`, `tuxedo`. Tie, bow tie and satin lapels take the `accent` color.
- **Cracked plate:** chest and back slabs with collar guards, tiered shoulders, bracers and hip guards over a hoodie and cargo pants. `store.applySet('cracked')` puts it on; the whole character, with the `hair.mane` hair, is Red Armor. Low poly, Stylized and Anime draw the armor, and low poly and Anime the hair. The other looks show their stand-ins.
- **Villager:** a vest over a wide shirt, patched trousers rolled up over plain leather boots, a work apron (in the `chest` slot) and half-up graying hair. `store.applySet('villager')` puts on the clothes; the whole character is Kazka, under [Characters](#characters-built-in-and-saved). Every view draws them.
- **Laced coat and plate suit:** `top.laced` (open neck, puffed sleeves, a corset and tails) and `top.plates` (breastplate, gorget, layered shoulders, bracers, hip plates and greaves over dark cloth) show in every view. Skirts take the place of the tails and hip plates, and a piece of armor of its own takes the place of the suit's. In low poly they are in `src/content/lowpoly/craft.ts`, with the apron.
- **Sweater and midi skirt:** a ribbed sweater, a pleated midi skirt and penny loafers (`store.applySet('knit')`), worn by the built-in character Mira. Every look draws them; the portrait stops above the skirt. In Stylized and Anime the skirt is `PLEATED` in `stylized/cuts.ts`: a grid drawn taut around the hips, so its pleats fall straight on any body.
- **School uniform:** an open cardigan over a white shirt with a striped bow, a knee-length pleated plaid skirt with shorts under it, knee socks and loafers. `store.applySet('school')` puts it on; the whole character, with the `hair.sidetails` hair and `eyes.anime` eyes, is Alice (low poly). The PSX and low-poly looks draw these parts (the eyes only PSX); the other views show their stand-ins. They are in `src/content/alice`, adapted from [Alice Chan (Uniform ver)](https://hub.vroid.com/en/characters/8722809851642259362/models/3746498118724430196) by edisonlee55, and are **CC BY-SA 4.0**, not CC0: credit the author and keep them under the same license when you share them. They have the tag `cc-by-sa` and Randomize never picks them. See `src/content/alice/LICENSE.txt`.
- **Scavenger:** salvaged gear over the field jacket, cargo pants and boots: an ear-flap cap, goggles, a respirator, a tool belt and the salvager backpack. `store.applySet('scavenger')` puts it on, and `scavenger-dust` and `scavenger-frost` are the same in other colors, each muted with one `accent`. The boonie hat, neck gaiter and bandana go with it. The blanket roll, antenna radio, canteen, gas canister and charm on the backpack, and the flashlight, rope coil and thigh pouch on the belt, come off one by one. A long skirt leaves no room for the thigh pouch. Every look draws them. The models are in `src/content/scavenger`, built once for all 3D looks: smooth for Stylized and Anime, where `stylized/gear.ts` fits them to the body, and coarse for low poly, which the PSX and low-poly anime looks share. The portrait's drawings are in `portrait/scavenger.ts`.
- **Bare tops:** `top.none` is a bare chest. Female bodies always have at least a swim top, also under the open shirt and the tied top; `isFemale(parts)` in `src/content/placeholder/bodies.ts` decides that for every look.

- **Sets** (`sets` in the registry) put on several parts, and their colors, in one tap: `store.applySet('soldier')`. A character only stores its parts, so a set can change later without touching saves. A set can also empty slots, like `no-armor`.
- **Single pieces:** the Armor tab has a switch for every piece: left and right shoulder, elbow, forearm and knee, front, back and belly plates, left and right pouches, and everything that hangs on the salvager backpack and the tool belt. A part lists them as `pieces`, and the character stores only the ones left off, as `piecesOff`, so older files keep everything on. In code: `store.setPiece('shoulders.left', false)`. Left and right are the character's own. The vest, the belts and the backpack are a `base`: taking them off takes off what sits on them. Picking a part, a set or Randomize puts all pieces on.
- **Adding pieces to a part:** list them in the registry, then leave them out where each look draws the part: `on('…')` in `src/content/humanoid/armor.ts` (low poly), `SIDED` and `dress()` in `src/content/stylized/wear.ts`, and `piece` on a 2D layer.
- **Renaming or splitting parts:** list the old part id under `retired` with what replaces it. Old files then load without warnings. Slots the file already names win.
- **Colors:** armor plates use the `armor` channel, straps, pouches and packs use `straps`.
- **Low-poly 3D:** clothes and armor are shapes in the body's mesh, see [Low-poly 3D](#low-poly-3d).
- **2D sprites** show everything the low-poly look does. In layered 2D the canvas ends at the hips, so pants, shoes, gloves, arm and leg armor only show as thumbnails.
- **Stylized 3D:** cloth garments, plates shaped to the body and stiff bags, see [Stylized look](#stylized-look). Layers make room for each other: folds lie flat under armor and belts, cargo pants tuck into boots, tops tuck into the robe skirt.

## 2D sprites

The **2D Pixel** view draws the low-poly character as sprites facing eight ways, so every part, color, expression, face paint, weapon, mount and clip works in 2D without drawing anything by hand. Drag, or press the arrow keys, to turn it. **Save sprite sheet** downloads a .zip with a PNG and a JSON file.

- **Styles:** `pixel` (hard pixels, one-pixel outline) and `smooth` (soft edges, ink lines). `size` is the height of an average character in pixels. The camera looks from the side, three-quarter or top-down.
- **Sheet:** each clip is a block with a row per direction, `S SW W NW N NE E SE` (`S` faces the viewer, `W` the left of the screen), and a column per frame. Clips have their own frame size; `origin` is where the feet are.
- **JSON:** the TexturePacker "hash" layout that Phaser and PixiJS load. Frames are named `walk/SW/3`, animations `walk/SW`. Frame time, loops and what follows are in `meta.sprites.clips`.

Play a sheet on any canvas:

```ts
import { SpritePlayer } from '@greiye/character-designer/sprites';

const hero = new SpritePlayer(image, await (await fetch('wren.json')).json());
// each frame, dx and dy being the movement on the screen:
hero.play(dx || dy ? 'walk' : 'idle');
hero.face(dx, dy);
hero.update(dt); // seconds
hero.draw(ctx, x, y, 2); // feet at x, y, twice the size
```

Or draw the sheet in the game, straight from a character file:

```ts
import { SpriteBaker } from '@greiye/character-designer/renderer-sprites';

const baker = new SpriteBaker(registry, placeholderPackThree); // any 3D pack
const { canvas, data } = await baker.bake(character, ['idle', 'walk', 'death'], { style: 'pixel', size: 64, angle: 'top' });
const hero = new SpritePlayer(canvas, data);
```

How it works: `SpriteBaker` poses the 3D character, `ink.ts` turns each picture into flat colors with one shadow tone and draws the lines. Heads, eyes and hands are a little bigger than in 3D (`proportions`) so they read at sprite size.

## Art spec (your own 2D parts)

This is for the layered 2D renderer: option thumbnails and flat portraits.

Every layer is a full-canvas image, already in position. The renderer draws layers where they are, which is what keeps parts aligned. The only exception is face sliders: a pack's `adjust` can shift or scale the eyes, brows and mouth.

- **Format:** transparent PNG (RGBA). SVG also works.
- **Size:** one canvas size for every file. The placeholder uses **512 × 768** (portrait bust). Pick yours once and set `canvas` in the pack; 1024 × 1536 is a good higher-res choice.
- **Alignment:** draw everything over the same base body. `art-templates/` has the placeholder bodies and `guides.svg` (center line, head top, brow, eye, mouth, chin, neck and shoulder lines). Keep the head in the same spot on every body type so face parts fit all of them.
- **Split hair** into a back layer (behind the head) and a front layer (bangs over the forehead). Same for anything that wraps around the head.
- **Tintable layers are grayscale:** white becomes exactly the picked color, grays become shades of it, near-black stays line art. Draw hair, skin, iris and clothing this way. Anything with fixed colors (eye whites, highlights, mouths, glasses) goes in an untinted layer.
- **One tint per layer.** A part with two colors (outfit + trim) is two layers with different `tint` channels.
- **Layer order** (`Z` in `src/renderers/layered2d/types.ts`):

| z | Layer |
| --- | --- |
| 5 | backpack |
| 10 | hair back |
| 20 | body / skin |
| 25 | beard |
| 30–32 | top, its trim, its details |
| 34–36 | chest armor and belt, plates over them, shoulder armor and backpack straps |
| 40 | neck accessory (scarf) |
| 44 | mouth |
| 45–47 | eye whites, iris (tinted), lines + highlights |
| 48 | brows |
| 55 | face accessory (glasses) |
| 60–61 | hair front, hair details |
| 70 | head accessory (headband) |

- **Suggested folders:** `art/<slot>/<part-id>/<layer>.png`, e.g. `art/hair/hair.long/back.png` and `art/hair/hair.long/front.png`.
- **Check a folder:** `npm run check:art -- art/` (or `npm run check:art -- art/ 512 768`) reports any file with the wrong size or no transparency.

**AI-generated art:** generators don't keep parts aligned on their own. Generate on top of the base template at the canvas size, remove the background, split the result into layers, and convert tintable layers to grayscale. Run `check:art` before adding them to the pack.

## Export for games

In the maker, **Export for games** writes the character as the open view shows it, as one .zip with a `CREDITS.txt` and the character file, or as a `.vrm` avatar. In code it is `@greiye/character-designer/export`:

```ts
import { exportCharacter } from '@greiye/character-designer/export';

const { files } = await exportCharacter(registry, pack, character, { clips: ['idle', 'walk'], textureSize: 1024, detail: 'balanced', props: true, view: {} }, { expressions });
files['kori.glb']; // Uint8Array
```

**The 3D views: a GLB.** three.js, Godot, Unreal and Blender read it as it is, Unity with its glTFast package.

- **Skeleton:** the 17 VRM-named bones all looks share, unturned in the bind pose, 1 unit = 1 meter, facing +Z. So turning the bones of one character turns another the same way; only the height of the hips differs. Imported models keep all bones of their own.
- **Animations** are glTF animations with the maker's names. `extras` (in three.js `clip.userData`) says `loop`, `next`, `hold` and `props`. They stay in place; move the character yourself.
- **Soft chest and hips** of female bodies in 3D Low Poly have four bones of their own, `left/rightBust` and `left/rightGlute`. The maker's physics is written into every clip as their keyframes (`src/export/soft.ts`), as soft as **Options** says. Loops close, other clips end at rest. It follows the clip, not how the game moves the character.
- **Expressions** are morph targets: `happy`, `laugh`…, plus `blink`, `mouthClosed`, `mouthA`, `mouthE`, `mouthO` for talking. The resting face is the character's own. In 3D Low Poly, 3D Pixel and 3D Anime/Vroid faces are drawn, not bent, so an expression swaps triangles: switch it between 0 and 1, one at a time.
- **Swinging hair** has bones of its own in 3D Low Poly, 3D Pixel and imported models. Their `extras.spring`, and `springColliders` on the root, are what `SpringBones` of `renderer-three` reads. Without it the hair just follows the head.
- **Textures:** shaders are baked into ordinary textures. Clothes and armor share one, `textureSize` pixels at most.
- **Triangles:** `detail` moves surfaces by at most about 1 mm (`balanced`) or 4 mm (`light`), and leaves faces alone.
- **Weapons, seats and mounts** are files in `props/`. Parent one to the bone in its `extras.bone` with no offset, or to the character's root where that is `null`. The bow, lantern, horse and motorbike have clips of the same names; play both together.
- **Attach points** are empty nodes named `anchor_…`.
- **Not in the file:** toon light and ink lines (glTF only knows ordinary light), backgrounds, wind and cloth physics.

**The same views as a `.vrm` avatar**, for apps that open those: pick it under **File**, or pass `format: 'vrm0'` or `'vrm1'` with `author` and `sharing`. The two versions can't share a file. 0.x opens in the most apps (VSeeFace takes nothing else), 1.0 in newer ones. A VRM differs from the GLB in that it

- stands in a T-pose with straight legs (`src/export/tpose.ts`) and has no animations: apps bring their own;
- has VRM's expressions, made from the maker's: `happy`/`joy` is Laugh, `relaxed`/`fun` is Happy, `ih` and `ou` are `ee` and `oh` again, less open where faces bend. Smug, Wink, Shout and Sleepy come along under their own names. Each eye blinks by itself;
- has spring bones for long hair in every look, and bones for eyeballs in 3D Stylized (`src/export/strands.ts`);
- keeps the 3D Anime/Vroid look's two-tone light and ink lines, as MToon materials;
- says who may use it. `sharing: 'me'` (the default) allows nobody but the author, `'anyone'` everybody who names them. Parts under CC BY-SA decide this themselves, and their makers are named.

An imported model is handed out as the file it came from (`format: 'vrm'`), unchanged.

**The same views as SVG drawings**, for drawing programs and SVG animation: pick **SVG drawings, 8 directions** or **16 directions** under **File**, or pass `format: 'svg8'` or `'svg16'`. The zip holds

- `<name>-S.svg`, `<name>-SW.svg` and so on: the whole figure as it stands, pose and all, seen at eye level. `S` faces the viewer and the rest go clockwise on the screen, as the sprites do. Every worn part is a `<g>` with the slot's id (`hair`, `top`, `hat`, `glasses`, …; `head` is the face, `prop` what is held) and `data-part` naming what is worn, stacked from the furthest to the nearest, with an ink line of its own. A hidden `joints` group marks the 17 bones as circles (`joint-leftLowerArm`), to turn parts around.
- `parts/<direction>/<slot>.svg`: each part whole, with nothing in front of it, in the same frame as the figure so it drops into place.
- `<name>-sheet.svg` with all directions side by side and `<name>-turnaround.svg`, which shows them in turn (ids carry the direction there: `SW-hair`).
- `<name>.json` (`VectorSetData`): the size all drawings share, the ground point, pixels per meter, and per direction its files, layers and joint positions.

The drawings are 1024 px tall for an average character, but being vectors they scale. Parts are drawn from the 3D look one at a time (`VectorBaker` in `src/export/vector.ts`), in flat colors with one hard shadow, then traced with [vtracer](https://github.com/visioncortex/vtracer). In the figure, a part holds only what shows of it, so the groups fit together without overlap; the files under `parts/` are the ones to use where a part must be complete. 16 directions take a minute or two on a graphics card, longer without one. A pack whose clothes are meshes inside the body's group says which slot each belongs to with `slotOf`.

**2D Vector Portrait: PNGs**, every expression open, blinking and with four mouths, transparent and lined up; `portraits.json` lists them. **2D Pixel: a sprite sheet** with JSON, see [2D sprites](#2d-sprites).

**Credit:** parts and models whose license asks for it carry a `credit`. It ends up in `CREDITS.txt`, in the GLB's `asset.copyright` and in its root's `extras`. Both Alices are CC BY-SA 4.0: name edisonlee55, and changed versions keep the license.

A view gets the button with `gameExport` in its `RendererOption` (`gameExport3D`, `gameExportPortrait`, `gameExportSprites`; see `src/demo/main.ts`).

## Stylized look

```ts
import { loadStylizedPack, browserFaceScans } from '@greiye/character-designer/content/stylized';

const pack = await loadStylizedPack('/stylized/', { scans: browserFaceScans() }); // folder with the asset files
const view = new ThreeRenderer(registry, pack);
```

- **Hand-painted characters** built on [Quaternius'](https://quaternius.com) Universal Base Characters (CC0): heads, female body, eyes, brows, hair and beard. The male body below the head is [MakeHuman's](http://www.makehumancommunity.org) regular male (CC0).
- **Same ids as the other looks.** Every registry part has a stylized version, on the same 17 bones, clips and attach points as the low-poly body.
- **One hidden control mesh, the cage,** carries everything. Sliders, expressions, scans and clothes change the cage; the visible meshes follow the cage triangle each of their vertices sits on (`ride()` in `pack.ts`). So a new body or hairstyle needs binding to the cage once, and then has all sliders and expressions.
- **Clothes** carry simulated folds with painted shading. At runtime `ClothSheet` (`src/content/stylized/cloth.ts`) hangs them on a net of springs: hems, open jackets, wide sleeves and the robe lag, swing and settle, and can't sink into the body or legs. How loose each garment is where is set in `CLOTH` in `pack.ts`. It runs with the spring bones: `renderer.update(dt)` or `updateSprings(dt)` in a game, off with `springs: false` or `setOptions({ clothPhysics: false })`. Armor plates stay rigid. Hair leans with one spring bone in the head, long locks more than short ones, and follows the hair physics, bounce and wind options.
- **What goes with what** is in `src/content/stylized/wear.ts`: `WEAR` maps each part to its garments, `dress()` settles the layers (what is hidden, pressed flat, or moved out of the way). A new garment needs a line there, and either one in the builder or one in `cuts.ts`.
- **Cut garments** (`cuts.ts`) need no asset. The beach clothes, skirt, shirt, turtleneck and hoodie are cut in the browser from the skin-tight base or from a garment of the asset: `keep` draws the outline in body measures (meters, the same on both sexes), `lift` holds it off the body, `tint` and `mat` color it. They are made when first worn, once per sex, and move like every other garment. `top.padded` is the plate suit of old saves; soldier pieces take the place of the plates they cover. Armor plates have a few more settings: `thick` for the depth of the edge, `flat` to lay a plate on one smooth curve over whatever is under it, and `weave` for cracks that keep their size. `keep` also gets the place on the body as it is modeled, arms out sideways, so edges run straight along a sleeve. The collar guards are `GUARDS`: stiff bent slabs that follow one place on the shoulder.
- **Three asset files:** `body.bin` has the bodies, hair and shape changes, `gear.bin` clothes and armor, `wardrobe.bin` dresses and suits. About 21 MB with textures. Garments in `wardrobe.bin` are fitted to each sex: `g.<name>.m` and `g.<name>.f`.
- **Face sliders** are listed in `PLACEHOLDER_SHAPE`. A slider's `looks` says which views show it; the designer dims the others. Eye size and spacing, brow height, mouth width and height work in every look, face and jaw width in both 3D looks.
- **Face scans** (`*.face.json`) put a real person's face shape on a character. This look uses the shape only, not the photo skin or scanned hair. They are personal data: they load from a file, stay in the browser's IndexedDB, and exported characters only carry the name. `*.face.json` is git-ignored. The one exception is `public/faces/my-face.face.json`, the owner's own face, which ships with the demo. Without the file, the character shows the slider face.
- **Assets** are generated by `scripts/stylized` (see its README) from CC0 sources; licenses are in `public/stylized/LICENSE.txt`.

## Anime look

```ts
import { loadStylizedAssets, stylizedPack } from '@greiye/character-designer/content/stylized';

const assets = await loadStylizedAssets('/stylized/'); // same files as the stylized look
const view = new ThreeRenderer(registry, stylizedPack(assets, { anime: {} }));
```

- **Same bodies, clothes, armor, clips and bones** as the stylized look, in anime proportions: about seven heads tall, with long legs, narrow shoulders and slim limbs (`animePhysique` in `look.ts`). Builds and sliders work on top. `src/content/anime` adds the rest, all made in code: `head.ts` (head, ears, neck), `face.ts` (features), `hair.ts` (every hairstyle as layered, tapering locks) and `shading.ts` (flat ambient light and one soft step to shadow).
- **Light:** `shading.ts` draws where the shadow falls on the face instead of computing it from the shape, and lamps behind the character only catch its edges. **Options > Cinematic light** adds rim light, contact shade, glow and grading in a few passes over the picture (`src/renderers/three/cinematic.ts`; off on low quality). The **Stage lights** background is made for it.
- **Movement:** changed features fade over instead of jumping, the ends of the hair trail behind, and the eyes follow the mouse (**Look at the mouse**; games call `pack.look(root, point)`). All of it runs while the renderer draws frames; stills show the end state.
- **Drawn folds:** `folds.ts` paints a few tapered folds on soft clothes where cloth pulls: armpits, waist, elbows, crotch, knees, ankles. They are measured on the body, so a new garment gets them by adding its name to `CREASED`. They live in the shader, so game exports don't have them.
- **Drawn line:** the head and every lock of hair have a thin dark outline, a larger copy of the mesh seen from inside (`inkMaterial`). It follows the skin and hair colors.
- **Expressions come from a texture atlas.** `FACE_ATLAS` is a 4 x 9 sheet of 512 x 256 cells: six lid positions per eye, ten mouths, and a brow for each expression. An expression, a blink or a viseme only changes which cells the shader reads (`faceCells`), so nothing is redrawn while a character talks.
- **Your own sheet:** `stylizedPack(assets, { anime: { faceAtlas: 'my-face.png' } })` takes a transparent PNG in the same layout. `FACE_ATLAS.names` lists the cells row by row; `drawFaceAtlas(canvas, character)` draws the built-in sheet to start from. A sheet of your own keeps its own colors.
- **New expression:** add it to `EXPRESSIONS` in `src/content/placeholder/face.ts` and its brow to `BROWS` in `face.ts`; without a brow it uses the neutral one.
- **Races:** pointed ears are part of the head (`EarTip`); horns, cat ears and tusks are the stylized look's pieces, placed on this head.
- **Face sliders:** the broad ones work (width, length, jaw, chin, ears, eyes, brows, nose length and projection, mouth). Face scans don't: they are shapes for a lifelike head.

## Soft chest and hips

The female bodies carry soft weight on the chest and hips in both 3D looks. It lags behind jumps and turns, bulges when squashed, and settles in about a second.

- **Solver** (`src/renderers/three/softbody.ts`): each part is a cage of 26 point masses, a dome whose base is pinned to a bone. The rest is solved with XPBD in 1/480 s substeps: a pull back to its place, springs between neighbors, and constant volume. Drag works against the body, not the world, so running at a steady speed leaves no lag. All four parts take about 0.2 ms a frame.
- **Stylized:** the cage's movement goes to the control mesh (`src/content/stylized/soft.ts`), so skin and clothes move together, and loose cloth hangs on the moved body.
- **Low poly:** it drives the four soft bones.
- **Armor:** plates hold what is under them, and backpack straps hold half (`give` in `wear.ts`).
- **Tuning:** `FEMALE_SOFTNESS` in `src/content/humanoid/female.ts` has the frequency, damping and limit. `setOptions({ bodyPhysics: false })` turns it off, `bodySoftness` (0.25 to 1.5) scales it. It runs with the spring bones: `renderer.update(dt)` or `updateSprings(dt)` in a game.

## Portraits

A moving bust for dialogue boxes and profile cards, from the same character file:

```ts
import { FaceAnimator } from '@greiye/character-designer';
import { PortraitRenderer } from '@greiye/character-designer/renderer-portrait';
import { portraitArt } from '@greiye/character-designer/content/portrait';

const portrait = new PortraitRenderer(registry, portraitArt);
portrait.mount(dialogueBox);
await portrait.render(character);

const face = new FaceAnimator(portrait);
face.start();                       // blinks on its own
await face.talk('We made it!');     // moves the lips
void face.react('laugh', 1500);     // shows an expression, then goes back
```

- **Turns all the way round.** Drag sideways, use the arrow keys, or double-click to face front again; `setTurn(90)` does it from code (degrees to the viewer's right). Hair trails behind a quick turn. **Auto-rotate** in the options works here too.
- **Looks at the mouse** with eyes and head, or at a finger while it is down. **Look at the mouse** in the options (`setOptions({ lookAtPointer: false })`) switches it off; `lookAt({ clientX, clientY })` points it anywhere. `{ interactive: false }` leaves out dragging and mouse following, e.g. for a dialogue box.
- **One drawing for every side** (`space.ts`): clothes, armor and faces are drawn flat, once from ahead and once from behind, on a context from `onto(ctx, seen, side)` that wraps each line around a `Surface` (half width, front and back depth at every height). New clothes need a `front` and a `back` in `clothes.ts`; nothing else about turning.
- **A head with a profile.** `surfaceOf` in `face.ts` has the brow, bridge, nose, lips, chin, eye sockets, cheekbones and the corner of the jaw as depths, so they show in the outline from the side. `shadeHead` works out one hard shadow from that shape; it moves over cheek and jaw as the head turns.
- **Cel shaded, or painted.** Flat tones are the default. **Shading: Painted** in the options (`setOptions({ portraitFinish: 'painted' })`) lays soft, glossy color over the drawing (`paint.ts`) and takes longer per frame.
- **Things follow through.** After a blink the iris squashes and springs back, the lash ends overshoot and the lights on the eye wobble. The fringe settles before the long hair, tips bob when the head nods, and the shoulders turn a little after the head.
- **No image files.** Everything is canvas paths in 900 × 960 units, so it is sharp at any size and takes any color. The art is original.
- **Faces are numbers** (`FacePose` in `face.ts`): lids, brows, mouth width, opening and curve. Expressions and mouth shapes are lists of those numbers, so any face eases into any other. Unknown expressions show the neutral face.
- **Hair is a shell with tapered locks on it** (`STYLES` in `hair.ts`): `hem` says how far down it reaches at each angle around the head, a lock is points from root to tip (degrees around the head and height, or places in space for tails and spikes) and a width. `free` says how far a lock swings. Keep it to a few wide locks (about 60 across): each gets a thick outline, one hard shadow and flecks of light. `wisps` are single loose locks, `layer()` lays rings of curved locks over each other for short layered hair, and `backs()` fills the back of the head. Hair trails the head on two springs and follows the hair and wind options.
- **Skin details and makeup** (`skin.ts`): each tattoo or scar is drawn flat once, and its pixels are laid around the figure for the side in view. Forearms and legs are out of frame. Makeup is part of the face drawing, so eye shadow follows the lid and lipstick the lips.
- **Same parts and colors** as the other looks: race (ears, horns, tusks and face shape, not height), hair, eyes, brows, mouth, beard, tops, hats, glasses, earrings, neckwear, chest and shoulder armor, backpack. Parts below the chest are out of frame. Face paint and face scans don't show here.
- **In a game loop:** pass `{ animate: false, canvas }` and call `portrait.update(dt)`. For a texture or a single still, call `drawPortrait(ctx, character, frame)` yourself.
- **New art style:** implement `PortraitArt` (`facePose`, `mixPose`, `draw`) and give it to the renderer.

### Live2D models (on your own computer only)

With `npm run dev`, the portrait view has a **Load Live2D** button (`src/demo/live2d`). Pick the [Cubism SDK for Web](https://www.live2d.com/en/sdk/download/web/) .zip once for its Core, then .zip files of models exported for the SDK (`.model3.json`, `.moc3`), such as Live2D's [samples](https://www.live2d.com/en/learn/sample/). Models blink, look at the mouse, talk, react and play their own motions and expressions. The files stay in that browser.

Built pages leave this out: Live2D may ask for a contract before an app that opens other people's models is published. Its Core and sample models may not be redistributed, so keep them out of this repo, and pictures of the samples need Live2D's copyright notice.

## Low-poly 3D

Simple people with smooth shading, generated in code (`src/content/lowpoly`): no model files and no image files. A character is **one skinned mesh with one material, so one draw call** (props are extra, and so is the sheet that carries face paint, only while there is some).

- **Body** (`body.ts`): torso, arms, legs, neck and head are surfaces, functions from (around, along, distance off the skin) to a point, in centimeters on the average body. Skin, clothes, armor and beards all draw the same surfaces at different distances, so everything fits every body type. Hands have four fingers and a thumb.
- **Shading** (`sculpt.ts`): faces that meet softly share a normal, and `Paint.crease` says from which angle an edge stays sharp. `Sculpt.occlude` darkens what is hidden in folds and under clothes, once per change of outfit; `Paint.occlusion` says how much.
- **Head** (`skull.ts`): the skull, jaw, nose and lips as numbers, one set for men and one for women. Hair, beards and glasses are measured from it.
- **Clothes** (`clothes.ts`) are real shapes: tubes with hems (`wrap`) and raised strips for lapels, pockets, straps and belts (`strip`). Skin under them is left out. `THICKNESS` says how far each stands off, which armor and neckwear add to their own. The ribbed sweater, the pleated midi skirt and the penny loafers are in `knit.ts`. Tops and bottoms that bare skin are in `summer.ts`; `cut()` in `body.ts` clips the body's own surfaces along an outline for swimwear.
- **Armor** (`src/content/humanoid/armor.ts`) is built from *shells* (the body's own triangles inside some planes, pushed out) and *plates* (stiff beveled polygons on one bone, or shared between two at a joint).
- **Hair** (`hair.ts`) is a cap over the skull plus thick pointed locks. The bob is in `bob.ts`. Under a hat that covers the head hair lies flat. Hats (`src/content/placeholder/accessories.ts`) are shared with the stylized look; glasses, earrings and the headband (`gear.ts`) follow this head.
- **Faces** (`features.ts`): eyes, brows and mouth are small shapes at the end of the mesh. An expression, viseme or blink rewrites only that range.
- **Color atlas** (`atlas.ts`): all low-poly characters share one texture of swatches, each a dark-to-light ramp of one color. Recoloring moves texture coordinates; there is no new texture or material.
- **Trim atlas:** 16 gray tiles that multiply the color: stitching, belts, camo, plaid, denim, knit, leather, metal, quilting... A `Paint` names its `tile`.
- **Texture style** (`setOptions({ textureStyle })`, in the Options panel): `flat` (default), `gradient`, `patterned`, `painted`. It is a view option, so it is not saved in the character.
- **Proportions** slider (`shape.proportions`): -1 is lifelike, 0 the look's own slightly big head, hands and feet, 1 cartoonish.
- **Your own part:** draw it into the `Sculpt` in `Figure.sculpt` (`figure.ts`) and bind its id as `{ kind: 'merged' }`; or bind it as `gltf` or `procedural`, which keeps it a separate mesh.
- **Your own skinned armor:** put `userData.wornBones` (bone names in the order of the mesh's `skinIndex`) on a skinned mesh made in the body's bind pose, and the renderer hangs it on the body's skeleton.
- **Budgets** are in `tests/lowpoly.test.ts` and `tests/armor.test.ts`: under 3,500 triangles for a bare body, 3,600 for each full armor set, 10,000 for any random outfit. Mira, the showcase, has about 6,700.
- **Female body** (`src/content/humanoid/female.ts`): the same surfaces reshaped; the female builds start from it. `WIDTH`, `DEPTH`, `CHEST` and `GLUTE` set the shape.
- **Face animation:** `FaceAnimator` (core) drives any renderer with `setFaceState`/`setExpression`: `talk(text)` flaps the lips through visemes made from the text, it blinks on its own, and `react('angry', ms)` shows an expression for a moment (hit, attack...). `LipSync` plays a recording and gives the mouth shape for each moment: `new LipSync((v) => face.mouth(v)).play(arrayBuffer)`. The low-poly look rewrites a few dozen triangles for it, so this is cheap. The maker's 3D view has a test panel that plays every clip by group, with its weapon or seat and some face reactions.
- **Spring physics:** hair locks hang on chains of one or two spring joints, extra bones in the character's skeleton (`Sculpt.joint`, `SpringBones`), and hoop earrings, the pendant and the scarf tail on one each, so they sway and settle. Head and shoulder spheres (`pack.springColliders`) keep them out of the body. In the maker, orbiting the camera swings them as if the character turned (`springs: 'camera'`, the default). Games that put `renderer.object` in their own scene call `renderer.updateSprings(dt)` each frame. A glTF part can bring its own hair armature: `springs: { match: '^Hair' }` turns the matching bones into spring chains.
- **Soft bones:** female bodies add four bones after the 17 rig bones, `left/rightBust` under `chest` and `left/rightGlute` under `hips`. Each takes its matrix (shift, tilt, stretch and squash) from a [soft body](#soft-chest-and-hips). Clips never animate them.

- **Rig:** the body is a skinned mesh with a 17-bone skeleton (VRM names: `hips`, `spine`, `chest`, `neck`, `head`, `left/rightUpperArm`, `LowerArm`, `Hand`, `UpperLeg`, `LowerLeg`, `Foot`; `src/content/humanoid/rig.ts`). Skin weights come from vertex positions, so the flat-shaded mesh never cracks. Anchors (hats, glasses, earrings, hair, neckwear) and spring colliders follow the head and neck bones. Poses are written as limb directions and turned into clips: `idle` loops (relaxed arms, breathing), `renderer.play('jump' | 'attack' | 'hit' | 'cheer' | 'talk')` plays one and blends back. Games that render `object` themselves call `renderer.update(dt)` each frame.

### Animations

**Mixamo files:** **Import Mixamo .fbx** under the character plays an animation downloaded from Mixamo (FBX Binary, with or without skin) in every 3D section, on imported models and in the 2D sprites. In code, `readMixamo(data, name)` makes the clip and `addAnimation(name, clip, info)` adds it to all looks (both from `content/placeholder/three`). A clip that travels is kept on the spot, fingers stay as they are, and files last until the page closes. Mixamo's terms cover the animations, so none are in this repository.

The rig ships about 130 clips, for the low-poly and the stylized look: moving, pistol, rifle, bow, sword and shield, dagger, staff and spells, fighting, sitting and riding, work, and social gestures. `pack.animationInfo` (`src/content/humanoid/animations.ts`) lists them all with a label, a group, whether they loop, what follows, and the props they are made for.

```ts
renderer.setProps(['rifle']);        // a weapon in the hand, a seat, a mount; [] clears
renderer.play('rifleReload');        // plays once, then carries on with rifleAim
renderer.play('rifleRun');           // loops until something else plays
renderer.stop();                     // back to idle
renderer.update(dt);                 // each frame, when you render `object` yourself
```

- **Props:** `pistol`, `rifle`, `bow`, `sword`, `shield`, `axe`, `dagger`, `staff`, `torch`, `lantern`, `chair`, `carSeat`, `horse`, `motorbike` (`pack.props`). `play` never changes props. To use your own weapon model, parent it to the `rightHand` bone with the position and rotation in `src/content/humanoid/grips.ts`.
- **In place:** clips don't move the character; move `object` yourself. Riding clips put the hips at 1.2 m (horse) and 0.9 m (motorbike) above the ground (`SEAT`), swimming clips about a meter up.
- **Your own mixes:** `layerClips(name, legs, upperBody)` takes the legs from one clip and the rest from another, e.g. crouch walking with a rifle.
- **Body types:** clips are made on the average body. For two-handed weapons, reins and steering, the renderer moves the hands back to where the clip put them on wider or narrower shoulders.

Where they come from: 94 clips are retargeted from Quaternius' [Universal Animation Library](https://quaternius.com/packs/universalanimationlibrary.html), [Universal Animation Library 2](https://quaternius.com/packs/universalanimationlibrary2.html) (Standard), Ultimate Animated Character Pack and RPG Characters (all CC0 1.0, also on [his OpenGameArt page](https://opengameart.org/users/quaternius)). Rifle, bow, riding, gestures and all props are made in code (`actions.ts`, `props.ts`). To change the retargeted set, download both packs, edit the list in `scripts/ual-to-clips.mjs` and run:

```
node scripts/ual-to-clips.mjs UAL1_Standard.glb UAL2_Standard.glb
node scripts/ual-to-clips.mjs --more UAL1_Standard.glb UAL2_Standard.glb <RPG Characters FBX folder> <Animated Characters FBX folder>
```

The 3D path reuses everything except the asset pack:

- **Same registry and part ids.** A `ThreePack` maps each part id to a binding. Saved characters load unchanged.
- **Bindings:** `procedural` builds an object in code, `gltf` loads one, `merged` is drawn into the body's mesh by the pack's own `update`, `face` and `texture` are drawn into a face or character texture (`pack.face`, `pack.texture`).
- **Real models later:** use `{ kind: 'gltf', url, node, materials }`. One GLB can hold every hairstyle as named nodes (`node: 'Hair_Long'`). `materials` maps glTF material names to tint channels (`{ Hair: 'hair', Tie: 'accent' }`); give those materials white or grayscale base colors/textures in Blender so the tint multiplies cleanly, the same rule as the 2D art.
- **Body types:** either one clothing mesh per body type (`variantsBy: 'body'` + `variants`) or one mesh with shape keys/morph targets (not wired up yet).
- **Posing/animation:** for a rigged character, skin every part mesh to the same armature in Blender so swapped parts follow one skeleton. The renderer currently places parts statically; binding them to a shared skeleton is the next step once a rigged base exists.
- **Renderer contract:** anything that implements `CharacterRenderer` (`mount`, `render`, `dispose`, optional `exportImage`) plugs into the designer UI.

The glTF loading path is written but untested until there's a real model to load.

## Third-party code

The Mixamo import and the lip sync are adapted from [CharacterStudio](https://github.com/M3-org/CharacterStudio) (MIT, Atlas Foundation). The notice is in [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md); none of its art is used.

## Project layout

```
src/
  core/                 registry, character model, stats, face, checksum, personality tables, store, schema, renderer interface
  renderers/layered2d/  2D canvas renderer + pure layer planner
  renderers/portrait/   moving portrait renderer: springs, breathing, glances
  renderers/three/      Three.js renderer + pack types
  renderers/sprites/    draws eight-direction sprite sheets from a 3D pack, and the maker's 2D view
  sprites/              directions, sheet format and player for games
  ui/                   Designer panel + CSS
  content/humanoid/     the 17-bone rig, clips, props, armor and female body shape
  content/lowpoly/      low-poly characters: body, clothes, hair, faces, atlases, merged mesh
  content/anime/        anime characters: head, face atlas, hair, shading
  content/stylized/     stylized characters: pack, cage math, materials, skin painting, face scans
  content/skin/         tattoos, scars, freckles, moles and makeup: designs, body chart, shader layer
  content/scavenger/    scavenger gear for every 3D look: hats, goggles, masks, backpack, tool belt
  content/portrait/     portrait art: faces, hair, clothes, accessories
  content/placeholder/  placeholder registry, SVG art, low-poly 3D pack, face decals, stats, personality tables
  content/stage/        backgrounds, props and scenery
  demo/                 demo app wiring
tests/                  Vitest (core, packs, UI in jsdom)
schema/                 JSON Schema for the character format
art-templates/          base bodies + alignment guides for drawing parts
assets-src/humanoid/    the first low-poly body's sources (.blend, .fbx, UV layout textures), no longer used
scripts/check-art.mjs   art-spec checker
scripts/stylized/       builds public/stylized (Python)
public/stylized/        stylized look assets
scripts/stage/          packs public/stage: model kits and pictures of the backgrounds
public/stage/           models and pictures of the backgrounds and props
```
