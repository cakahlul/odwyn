# Character workshop

Run from the repository root with Bun and locked dependencies installed.

- `bun run build:characters --master` exports high resolution study meshes into ignored `artifacts/master/`.
- `bun run build:characters` resamples the same analytic surfaces into two runtime resolutions and rebuilds the client bundle. Add `--force` to bypass the per-file input timestamp check. Both commands generate vertex colors, UVs, materials, transform rigs and animation clips, validate indices, finite attributes, tracks and binary lengths, and export binary glTF.
- `bun scripts/render-characters.js` rebuilds transparent portraits using the production renderer in Chromium. Use `--serve` for interactive review and `--review` for multi-angle captures. For a bounded software-rendered geometry check, `CHARACTER=rabbit bun scripts/render-characters.js --geometry-review` captures six diagnostic angles and two key state frames without recording video. Inspect again after changing geometry, materials or lights.
- `bun test test/characters.test.js` checks runtime asset contracts and exercises browser behavior.

The masters are the editable control sections and surface equations in `scripts/characters/`. Horizontal Catmull–Rom sections define head, trunk and limb profiles. Gaussian deformations carve eye sockets and raise the muzzle. Moro adds swept cheek ruffs, crown locks, cupped ears and a two-tone tail. Nori has folded blades on elliptical meridians, branching veins, a sprout and a double helix belt. Tavi uses superelliptic panel profiles with different bevel, inset and reveal sections for the enamel housing, seals, hinges and display. Classic nests a luminous seed inside a thin reflective shell.

The sculptor samples indexed grids, averages seam and pole normals, packs color and UV attributes and batches parts by joint and material. Surface variation comes from vertex colors, geometry and one procedural normal map per full-detail model. The low variants omit the normal maps. Lower resolution uses fewer samples and omits the finest veins and wisps. Five named clips drive independent head, arm, eyelid and body transforms. The rig uses rigid parts and timed offsets, with no skinned tissue simulation or inverse kinematics.

Original project artwork, authored entirely here without imported models or textures. Three.js and its exporter are MIT licensed under `public/characters/THREE-LICENSE.txt`.

## Build measurements

Observed on the 2 CPU VPS with Bun 1.4.5. Mesh counts come from the GLB index accessors and exclude extra rendering passes. Full-detail models load their normal map as a separate static PNG. Environment and shadow maps are allocated by the renderer.

| Model | Full triangles | Low triangles | Full GLB bytes | Low GLB bytes |
|---|---:|---:|---:|---:|
| Moro | 62460 | 13820 | 1616348 | 450944 |
| Nori | 92740 | 15688 | 2441016 | 517892 |
| Tavi | 34808 | 15860 | 1083776 | 577344 |
| Classic | 30150 | 7038 | 787292 | 250244 |
| Lumi | 42864 | 10222 | 1101324 | 342764 |
| Kiko | 58106 | 13000 | 1471816 | 410408 |

Lumi's ears have a continuous recessed canal, rolled margin and separate transform roots at the anatomical base. Inner ear surfaces project onto the sampled ear canal at each LOD, preventing the liner from clipping through the shell. Rounded shoulder sections replace pointed arm caps. Independent delayed ear rotations respond to all five states. Kiko's body has shallow carved feather contours, five overlapping vanes on each wing and a five-feather rear fan with its own tail pivot. These are additional geometry and articulation rather than color variants. `test/characters.test.js` checks both LODs for independent attached geometry, finite motion tracks and complete state timing.


## Custom creation on the local server

The Appearance editor accepts short descriptions of a rabbit, owl, robot, fox, cat, bear or botanical spirit. The local recipe selects anatomy and modifies proportions, ears, tails, surfaces and color within the supported family. The generator reuses the original sculpt sources and motion clips. It exports a GLB and a matching software-rendered PNG in the authenticated workspace. It requires Bun, Three, Playwright and installed headless Chromium on the server. Each workspace can hold 64 creations. The process runs one generation at a time with three outstanding requests. Canceling the editor discards the draft, but completed assets remain cached.

Appearance selections and camera settings are device-local. A saved WebGL snapshot supplies a matching static portrait via Cache Storage. Eviction or unavailable secure storage can lose that snapshot. For generated models the original generated portrait remains available. Unsupported anatomy prompts return a validation message.

Run `CREATION_PROMPT='a tall blue robot' bun scripts/characters/review-fallback.js` for an isolated browser review of generation, authorization, workspace isolation, saving and WebGL-disabled fallback.

### Inspecting motion

Run `bun scripts/render-characters.js --motion-sheet` for all six built-in GLBs or prefix with `CHARACTER=moro` for one. Each sheet in `artifacts/characters` samples idle, acknowledge, working, waiting and completion in order from top to bottom. Columns show 0%, 20%, 40%, 60% and 80% of each clip. Seeking isolates each action. Use the interactive studio for crossfades. The console reports geometry and draw counts at 156px. Frame timing requires real playback.

Run `bun scripts/render-characters.js --transitions` for a midpoint matrix per character. Rows are the outgoing action and columns are the incoming action, in the same order as the motion sheets. Each off-diagonal cell samples 110 ms into a 220 ms blend. The diagonal interrupts a transition after 80 ms and returns to the original action. These samples cover every direction but cannot establish real-time frame pacing.
