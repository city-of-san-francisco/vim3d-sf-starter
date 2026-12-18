---
name: render-goldengate-pixel-art
description: Render Julia's Golden Gate Bridge pixel art as four palette stills or a 12-second northbound reel. Use for reproducing the Day, Karl the Fog, Golden Hour, or Night look.
---

# Render Golden Gate Bridge pixel art

Julia created this [procedural scene and post-processing pipeline](../../../packages/sf-scenes/scenes/golden-gate-bridge-pixel-art/). It doesn't use the live GIS flyover (`pnpm scene golden-gate-bridge`) and needs no geodata, texture downloads, or fonts.

## Set up

Use Node.js 22+, the workspace's pnpm version, Python 3.12+ with venv support, and headless Chrome or Chromium. For video, install FFmpeg with the `libx264` encoder. From the repository root:

```sh
pnpm install --frozen-lockfile
python3 -m venv packages/sf-scenes/dist/golden-gate-venv
. packages/sf-scenes/dist/golden-gate-venv/bin/activate
cd packages/sf-scenes/scenes/golden-gate-bridge-pixel-art
python -m pip install -r requirements.txt
```

The renderer uses the CLI installed by pnpm. To use a [Constructive3D source checkout](https://github.com/constructive-io/constructive-3d) instead, build the CLI and its dependencies in that checkout (`pnpm install --frozen-lockfile && pnpm --filter 'constructive-3d...' -r build` from its root), then set `CONSTRUCTIVE_3D_CLI` to the absolute path to `packages/cli`, the directory containing `dist/render.js`. The executable defaults to `google-chrome`; set `CONSTRUCTIVE_3D_BROWSER` to an absolute Chrome/Chromium path if necessary.

## Render stills

```sh
python render.py build
python render.py frames 50,143,237,279
python post.py stills
```

The first command regenerates and flattens the two scene passes from `gen.py`. The second captures both passes for the four frames. The last writes the following 1080×1920 PNGs under `packages/sf-scenes/dist/golden-gate-bridge-pixel-art/stills/`:

| Palette | Still |
| --- | --- |
| Day | `day-f0050.png` |
| Karl the Fog | `karl-the-fog-f0143.png` |
| Golden Hour | `golden-hour-f0237.png` |
| Night | `night-f0279.png` |

To compare all four palettes on the same shot, render both passes for a frame with `python render.py frames 50`, then run `python post.py 50`. The frame range is 0–287.

## Render the full reel

```sh
python render.py build
python render.py all
python make_reel.py
```

Look for `packages/sf-scenes/dist/golden-gate-bridge-pixel-art/reel/goldengate_journey_north_short.mp4`. It is 1080×1920, 288 frames at 24 fps, with top-down dithered wipes between palettes. On the reference four-CPU Linux run, stills took about 14 seconds; the full reel took about four minutes (83 seconds for the two passes, 145 seconds to composite and encode). Expect timings to vary with the machine and browser.

All generated files stay under the ignored `dist/golden-gate-bridge-pixel-art/` directory in the scene package: `work/` for scene inputs and composed frames, `frames/` for the raw passes, and `stills/` and `reel/` for deliverables. Don't commit them.
