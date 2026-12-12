---
name: bayview-rising-tide
description: Run the Bayview rising-tide controller, inspect its Spec 2 channels and camera refs, and render the low, middle and high tide states.
---

# Run the Bayview rising-tide controller

From the repository root:

```sh
pnpm scene bayview-rising-tide
pnpm run view dist/bayview-rising-tide.vim3d
```

The standalone demo opens on `overview`. Play the timeline or seek to frames 0, 120 and 240 at 30 fps. The tide rises from 0 to 6 m over eight seconds and holds; seek back to 0 to replay.

To play through an animated callout, change the final `view camera overview` in the scene source to `view camera flynn-waterline-camera` or `view camera booster-waterline-camera`, then rebuild and reopen the viewer. Play or seek without moving the view manually. The viewer's **Look through camera** action copies the camera's current pose for navigation; it does not follow the animated camera.

| Frame | Tide above demo datum | Water | Warning beacons |
| --- | --- | --- | --- |
| 0 | 0 m | Blue | Both dark |
| 120 | 3 m | Turquoise | Flynn amber |
| 240 | 6 m | Violet | Flynn amber and Booster red |

DataSF [Building Footprints](https://data.sf.gov/d/ynuv-fyni) (PDDL) stream in the background. Pump locations are adapted from the repository's Bayview scene; station models, deck elevations and rising tide are illustrative, not measured flooding or a forecast. The animation does not use live water-level data.

To run without network data, add `--offline` to the first command. To compare callout stills (renders omit live tiles):

```sh
pnpm render dist/bayview-rising-tide.vim3d --camera flynn-waterline-camera --frames 0-240:120 --out dist/bayview-rising-tide-stills
```

Edit [the scene source](../../../packages/sf-scenes/scenes/bayview-rising-tide.vim3d), not the copy in `dist/`. `/ch/tide` is the single controller: water elevation and the two beacon thresholds read it with `ch()`, and three scalar `chramp()` lookups colour the water by depth above the zero-metre demo datum. Each gauge marker takes its height from the water object with `ref`. Each camera in turn reads its marker height with `ref` and aims at it with `lookat`, keeping a fixed offset as the water rises. See [Vim3D channel expressions](../vim3d-channel-expressions/SKILL.md) for syntax and evaluation.
