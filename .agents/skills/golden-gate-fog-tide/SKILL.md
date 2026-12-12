---
name: golden-gate-fog-tide
description: Run and inspect the standalone Golden Gate Fog & Tide demo of Vim3D Spec 2 channels and object refs.
---

# Golden Gate · Fog & Tide

From the repository root, with Node.js 22+:

```sh
pnpm install --frozen-lockfile
node packages/sf-scenes/scenes/golden-gate-fog-tide/serve.mjs
```

Open the printed localhost URL in a WebGL-capable browser. Drag **Weather clock**
from **Clear day** to **Karl the Fog**, or press **Play** for the 12-second sweep.
The arrow keys step the dial when it has focus; Home and End jump to the endpoints.

The [standalone scene](../../../packages/sf-scenes/scenes/golden-gate-fog-tide/golden-gate-fog-tide.vim3d)
uses no external assets or geodata. The viewer just seeks frames 0–360. Inside
the graph, `/ch/weather-clock` normalizes that frame range to 0–1. Channel
expressions drive the fog front's drift and opacity, the alternating beacon
pulses, and the sailboat's position and roll. Two object `ref` bindings copy
the sailboat's X and bob into `camera-target`; a `lookat` constraint keeps the
camera aimed at that target as it moves. Only the scene graph owns those relationships.

To render the clear, halfway, and foggy frames without the dial:

```sh
pnpm render scenes/golden-gate-fog-tide/golden-gate-fog-tide.vim3d \
  --frames 0-360:180 --out dist/golden-gate-fog-tide
```

To evaluate the graph without a browser:

```sh
node --test packages/sf-scenes/test/golden-gate-fog-tide.test.mjs
```
