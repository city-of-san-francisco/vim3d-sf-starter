---
name: bay-bridge-cable-wave
description: Run, render, or verify the standalone Bay Bridge Cable-Light Wave demo and its Spec 2 channel expressions and object refs.
---

# Bay Bridge Cable-Light Wave

From the workspace root, use Node 22 and the pinned pnpm:

```sh
pnpm install --frozen-lockfile
pnpm scene bay-bridge-cable-wave --offline
pnpm run view dist/bay-bridge-cable-wave.vim3d
```

To compare the crest at the west end, midpoint, and east end, capture frames 0, 70, and 140 with Chrome or Chromium:

```sh
pnpm render dist/bay-bridge-cable-wave.vim3d --fps 30 --frames 0-140:70 --out dist/bay-bridge-cable-wave-render
```

The [demo scene](../../../packages/sf-scenes/scenes/bay-bridge-cable-wave.vim3d) uses no geodata or external assets. `/ch/Cable-Pulse/value` peaks every 192 frames (6.4 seconds at 30 fps). Each `Pulse-i/ty` samples it at `$F - 2 * i` with `chf()`; three `ref` bindings copy that control value into the corresponding hanger's emissive RGB with a faint idle level. The analytic oscillator supports negative sample frames without requiring playback history.

Run the focused Spec 2 evaluation test, or the full workspace checks:

```sh
pnpm --filter @sf-starter/scenes exec node --test test/bay-bridge-cable-wave.test.mjs
pnpm build && pnpm check && pnpm test
```
