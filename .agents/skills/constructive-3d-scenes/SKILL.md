---
name: constructive-3d-scenes
description: Author, edit, and check Constructive3D scenes (.c3d) with the JavaScript toolchain. Use for scene objects, cameras, materials, channels, timed animation, and preview or rendering.
---

# Use Constructive3D

Follow the [Constructive3D specification](https://github.com/constructive-io/constructive-3d/blob/main/docs/SPEC.md).
Use [`constructive-3d`](https://github.com/constructive-io/constructive-3d/blob/main/packages/cli/README.md)
to check, evaluate, preview, or render a scene. Installing this skill does
not install the CLI.

## Write a scene

1. **Create, name, and set.** Name nodes before referring to them. Use
   `s NAME` to select an existing node; use an absolute path such as
   `/obj/hero` when a bare name is ambiguous.
2. **Set a view and light it.** Select `Cam0` or add a camera and choose it
   with `view camera NAME`. Position the camera before using `camera lookat`;
   add lights to show the geometry.
3. **Use the scene's coordinate frame.** +Y is up and one unit is one meter.
   `position` sets the translation; `translate` (or `m`) moves by a delta.
4. **Reuse setup.** Use `include FILE` for shared text, `repeat N` … `end`
   for repeated lines, and `define NAME PARAM …` … `end` for macros.
   Use `import FILE as NAME` to keep a separate scene's nodes in a namespace.
5. **Animate with drivers or events.** Load a `.chan` file with
   `load channel FILE` and name it, then use `register` or an `expr` driver
   to connect it to an object property. For a discrete edit, use
   `at FRAME s OBJECT` followed by `at FRAME COMMAND`. Frame numbers
   start at zero, and edits persist until changed. Events cannot create
   or reparent objects.

Example, `scene.c3d`:

```text
s Cam0
position 4 3 9
camera lookat 0 1 0
fovy 40

add sphere 1
name hero
position 0 1 0
diffuse 0.2 0.5 1 1

add light
light directional
light intensity 3
rotate -35 1 0 0

at 24 s hero
at 24 position 2 1 0
```

For textures, use `texture ASSET` with a built-in map such as
`builtin:brick` or a host-resolved asset. For camera-scoped terrain and
live GIS data, use the companion
[`constructive-3d-city-gis`](https://github.com/constructive-io/constructive-3d/blob/main/.agents/skills/constructive-3d-city-gis/SKILL.md)
skill.

## Run and check it

- Run `constructive-3d check scene.c3d` and fix the reported diagnostics.
- Use `constructive-3d eval scene.c3d --frames 0:24` to inspect snapshots and
  catch frame-time errors. Use `constructive-3d view scene.c3d` to preview.
- Render numbered PNGs with `constructive-3d render scene.c3d --frames 0-24 --out out`,
  or use [`constructive-3d-blender`](https://github.com/constructive-io/constructive-3d/blob/main/packages/blender/README.md)
  for a Cycles render.
- Inspect the resulting frames for framing, light, and motion. Report the
  output paths and anything you could not check.
