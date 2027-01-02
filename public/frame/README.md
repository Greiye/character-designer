# The frame

One standard body, and heads and outfits that go on over it, for the 3D Low Poly Anime section (`src/content/frame`).
`assets-src/frame/build.py` makes these files from finished characters.

| File | What it is |
| --- | --- |
| `frame.json` | The bones and their joints (metres), the soft parts, and every piece: its slot, file, mesh, and the triangles of the body it covers |
| `standard.glb` | The body and the head it came with (`hair.updo`) |
| `07f11b69.glb` | Tank top, cargo trousers, boots and a head with tousled hair |
| `*.skin.png` | Where each picture is skin, for skin colors |

Every mesh is skinned to the same 21 bones: the 17 of the maker's humanoid rig and one for each soft part
(`leftBust`, `rightBust`, `leftGlute`, `rightGlute`). A game engine reads the GLB files as they are; `frame.json`
says which body triangles to leave out under each piece (`hides`: one bit per triangle, lowest bit first, base64)
and how much each garment lets the soft parts move (`soft`).

## Credit

The body, heads and outfits are cut from characters by **Vault Models** (https://sketchfab.com/Vault_Models),
licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The characters were generated with Tripo from
concept images. Changes here: cut into pieces, fitted to one body, the body's swimsuit repainted as skin and underwear.
