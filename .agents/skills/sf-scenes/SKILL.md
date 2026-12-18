---
name: sf-scenes
description: Build and extend the San Francisco starter's districts, citywide scenes and reusable architecture or landscape modules. Use for composing an SF scene, finding a starter recipe or verifying changes to this repository's scene graphs.
---

# Build an SF scene

Use [Scene authoring](../constructive-3d-scenes/SKILL.md) for syntax, [City GIS](../constructive-3d-city-gis/SKILL.md) for composing live city layers, [SF Geodata](../sf-geodata/SKILL.md) for local sources, and [Channel Expressions](../constructive-3d-channel-expressions/SKILL.md) for anything animated with `expr`, `ch()` or `/ch` channels.

1. Run `pnpm scene --list` and choose an existing recipe. For roads, trees and buildings use Alamo Square; for landscape start with Twin Peaks, Golden Gate Park or Treasure Island; for sunset light and fog start with `golden-hour`; for the whole city with the game renderer's sea, fog and night, add a place to `src/explore/scenes.mjs` (heights are above the ground) and check it with `pnpm shots --only <id>`. Start with `sf-neighborhoods` for a citywide map, or the city-builder recipes for synthetic façades and placement.
2. Edit the matching config and graph in [districts](../../../packages/sf-scenes/districts/). The config sets bounds, origin, camera and terrain. FBP edges connect datasets and modules into the `district` output; additional `scene:compose` nodes can define reusable camera/geometry variants. Keep referenced ports and layer IDs consistent.
3. Reuse modules in [src](../../../packages/sf-scenes/src/): `arch/` for terrain projection, placement and streetscape, `victorian/` for house styling, or `map-graph.mjs` to execute a graph and `scene.mjs` to produce scene text. Author inputs, not emitted meshes or world dumps. In scene text, declare libraries with `use @constructive-3d/<pkg>` and use camelCase operator names such as `projectionMap`. Use `ns::name` to qualify a custom operator.
4. Run `pnpm scene <name>` to generate a live scene, or use `--flat` to isolate a feature layer. Keep variants and scene output in `dist/`. Run `pnpm build && pnpm check && pnpm test` offline, then render the changed scene with `pnpm render dist/<name>.c3d --frames 0-0 --out dist/<name>-render`.
5. For ground the public layers do not describe (lawns inside a plaza, sand, brick paving, a playground), author `source:ground-cover` patches into `geo:ground-cover`, or into `geo:canopy` with `treeScatter` to sprout trees, as Civic Center does. Outline them from public-domain orthoimagery with media-engine's `media segment --bbox`, pick over what it gives, and record the imagery in `reference` and [Attribution](../../../ATTRIBUTION.md); commit outlines, never imagery.
