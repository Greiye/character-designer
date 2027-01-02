# The frame

One standard body, and heads and outfits that go on over it, for the 3D Low Poly Anime section (`src/content/frame`).
`assets-src/frame/build.py` makes these files from finished characters.

| File | What it is |
| --- | --- |
| `frame.json` | The bones and their joints (metres), the soft parts, and every piece: its slot, file, mesh, and the triangles of the body it covers |
| `standard.glb` | The body and the head it came with (`hair.updo`) |
| `underwear.glb` | A band and briefs, worn where no top or bottom is (`under` in `frame.json`) |
| `07f11b69.glb` | Tank top, cargo trousers, boots, head with tousled hair |
| `14fc84d3.glb` | Crop sweater, shorts, sneakers, head with a spiky ponytail |
| `5a3891fa.glb` | Polo shirt, trousers, head with a bob under a cap |
| `9604f604.glb` | Off-shoulder crop top, track trousers, head with curls |
| `069dd379.glb` | Uniform jacket, skirt, stockings with laced boots, head with layered hair |
| `sweater-girl.glb` | Long striped sweater, ankle boots, head with a fringe and ponytail |
| `*.skin.png` | Where each picture is skin, for skin colors |

Every mesh is skinned to the same 21 bones: the 17 of the maker's humanoid rig and one for each soft part
(`leftBust`, `rightBust`, `leftGlute`, `rightGlute`). A game engine reads the GLB files as they are; `frame.json`
says which body triangles to leave out under each piece (`hides`: one bit per triangle, lowest bit first, base64)
and how much each garment lets the soft parts move (`soft`).

## Credit

The body, heads and outfits are cut from characters by **Vault Models** (https://sketchfab.com/Vault_Models),
licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The characters were generated with Tripo from
concept images. Changes here: cut into pieces, fitted to one body, the body's swimsuit repainted as skin.

The pieces take the nearest name the maker already has (`top.hoodie` is the striped sweater, `hair.bob` comes with a cap).
