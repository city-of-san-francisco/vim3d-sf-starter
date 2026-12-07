<p align="center">
  <img height="160" src="https://github.com/city-of-san-francisco/.github/blob/main/assets/logo.svg" alt="City of San Francisco" />
</p>

<p align="center">
  <a href="https://github.com/city-of-san-francisco/license"><img height="20" src="https://img.shields.io/badge/license-SF-blue.svg" alt="The San Francisco License" /></a>
</p>

# Vim3D San Francisco Starter

Build San Francisco scenes with [Vim3D](https://github.com/pyramation/vim3d) and live public data. This repository holds scene recipes, reusable geometry and agent skills, not downloaded city datasets.

## Getting started

Use Node.js 22 and pnpm (see `packageManager` in `package.json`).

```sh
pnpm install --frozen-lockfile
pnpm scene --list
pnpm scene alamo-square --flat
pnpm scene sf-neighborhoods --flat
pnpm scene twin-peaks
pnpm render dist/twin-peaks.vim3d --frames 0-0 --out dist/twin-peaks-render
```

Outputs are in `packages/sf-scenes/dist/` (ignored by Git). The render command runs relative to that workspace package and needs Chrome or Chromium. Copy `dist/materials/` alongside a generated scene if you move it. Live recipes fetch public endpoints; `--flat` skips elevation, `--offline` skips network sources entirely, and `--terraform` applies the illustrative terrain edits declared in recipes like Twin Peaks. Offline builds preserve authored geometry and camera/layout; downloaded layer geometry is absent.

| Scene or group | What it demonstrates |
| --- | --- |
| `alamo-square`, `alamo-square-street`, `alamo-square-hf0` | Footprints, Victorian façades, street trees, parcels, parks, and local cameras |
| `sf-neighborhoods` | Analysis Neighborhood fills, styled regions, and shared outlines |
| `twin-peaks`, `golden-gate-park` | Terrain and optional edits; park/trees/water/footprints overlays in the park |
| `treasure-island`, `treasure-island-close` | Shoreline-masked terrain, streets, buildings, and bridge approaches |
| `civic-center`, `ferry-building`, `telegraph-hill` | City Hall, Ferry Building and Coit Tower with local building footprints |
| `caltrain-140-pennsylvania` | Caltrain tracks, I-280 overpass, and the Pennsylvania Railroad Garden |
| `nob-hill-grace-cathedral` | Grace Cathedral and its rose window, Huntington Park, and the Fairmont |
| `bay-bridge`, `golden-gate-bridge` | Procedural bridge geometry with daytime views |
| `architecture-terrain`, `city-builder`, `city-builder-architectural` | Synthetic terrain, road projection and reusable architectural generators |
| `character-lineup`, `character-lineup-closeup`, `character-lineup-rear` | Reusable early-2000s PS2-style low-poly character templates, variations, and showcase lineup |

## Repository structure

- [District configs and FBP recipes](packages/sf-scenes/districts/) describe the data bounds, graph and views.
- [Scene inputs](packages/sf-scenes/scenes/) hold the citywide neighborhoods camera and style and the two landmark camera and lighting setups.
- [Reusable source modules](packages/sf-scenes/src/) cover data, terrain, landmark meshes, architecture, and scene generation.
- [Agent skills](.agents/skills/) include the three installed Vim3D skills plus bespoke [SF geodata](.agents/skills/sf-geodata/SKILL.md) and [SF scenes](.agents/skills/sf-scenes/SKILL.md).
- [Attribution](ATTRIBUTION.md) lists data and modeling sources and the terms that apply to them.

Run `pnpm build`, `pnpm check`, and `pnpm test` for the network-free build, scene compilation/evaluation and tests.

## Update the Vim3D skills

From the repository root, run `npx skills add pyramation/vim3d` and select all three Vim3D skills, or use the non-interactive equivalent:

```sh
npx skills add pyramation/vim3d --skill vim3d-scenes vim3d-public-data vim3d-city-gis --agent codex --yes
```

The installer puts the generic skills in `.agents/skills/` and records their source and hashes in [`skills-lock.json`](skills-lock.json). Commit both together; keep the generic skills unchanged and edit the SF skills separately. See [Vim3D's install guide](https://github.com/pyramation/vim3d/blob/master/.agents/skills/README.md).

This pnpm workspace and its main-branch CI/README structure are adapted from [sf-boilerplates](https://github.com/city-of-san-francisco/sf-boilerplates/tree/1f48a3ab174c0efc233801e706cb8a8b8f657db0/default/workspace). It needs no Postgres or Docker. Starter code uses [The San Francisco License](LICENSE); the installed Vim3D skills retain their [upstream license](.agents/VIM3D-LICENSE.txt). Separate terms apply to third-party data and materials.
