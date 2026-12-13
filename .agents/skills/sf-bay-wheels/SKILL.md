---
name: sf-bay-wheels
description: Build, view, render, and extend the Bay Wheels live bikeshare 3D pulse scenes over downtown San Francisco, SoMa, and the Embarcadero.
---

# Bay Wheels Bikeshare Pulse

Live San Francisco bikeshare availability from Bay Wheels' GBFS 2.3 feeds (`station_information.json` + `station_status.json`) stacked in 3D over real DataSF building footprints, street centerlines, SFMTA green bikeways, and Terrarium elevation.

## Build and view

<table>
  <tr>
    <td align="center" width="33%">
      <a href="https://raw.githubusercontent.com/city-of-san-francisco/assets/main/renders/bay-wheels.jpg"><img src="https://raw.githubusercontent.com/city-of-san-francisco/assets/main/renders/bay-wheels.jpg" alt="Bay Wheels bike and dock availability across downtown San Francisco" width="280" /></a><br />
      <sub>Downtown Overview</sub>
    </td>
    <td align="center" width="33%">
      <a href="https://raw.githubusercontent.com/city-of-san-francisco/assets/main/renders/bay-wheels-embarcadero.jpg"><img src="https://raw.githubusercontent.com/city-of-san-francisco/assets/main/renders/bay-wheels-embarcadero.jpg" alt="Bay Wheels stations and bikeways along the Embarcadero" width="280" /></a><br />
      <sub>Embarcadero</sub>
    </td>
    <td align="center" width="33%">
      <a href="https://raw.githubusercontent.com/city-of-san-francisco/assets/main/renders/bay-wheels-soma.jpg"><img src="https://raw.githubusercontent.com/city-of-san-francisco/assets/main/renders/bay-wheels-soma.jpg" alt="Bay Wheels stations around SoMa and the Caltrain hub" width="280" /></a><br />
      <sub>SoMa and Caltrain</sub>
    </td>
  </tr>
</table>

```sh
pnpm scene bay-wheels
pnpm run view dist/bay-wheels.vim3d
```

Camera variants share the same FBP graph (`packages/sf-scenes/districts/bay-wheels.fbp.json`):

- `bay-wheels` — aerial overview of Downtown, SoMa, Embarcadero, and Mission Bay
- `bay-wheels-embarcadero` — low oblique view from the Embarcadero / Ferry Building corridor looking down Market Street
- `bay-wheels-soma` — closer oblique view over SoMa, 4th & King Caltrain, and the Folsom/Howard bikeways

Render a still frame locally (Chrome/Chromium required):

```sh
pnpm render dist/bay-wheels.vim3d --frames 0-0 --out dist/bay-wheels-render
```

Build offline (ground only, no network requests):

```sh
pnpm scene bay-wheels --offline
```

## Visual encoding

Each dock station in the window (`[-122.422, 37.768, -122.386, 37.798]`) is rendered as a stacked multi-segment beacon seated on Terrarium terrain (or on top of an enclosing building roof if its coordinates fall inside a footprint):

- **Charcoal octagonal pad** (`#232a32`): dock base scaled by station capacity.
- **Electric cyan column** (`#00c4e6`): available classic bikes (`classicAvailable`).
- **Pulsing magenta stack** (`#ff2e93`): available e-bikes (`ebikesAvailable`), driven by Vim3D Spec 2 `expr` emissive channels.
- **Translucent silver crown** (`#d4dfec`, opacity `0.28`): remaining open docks (`docksAvailable`).
- **Pulsing violet cap** (`#a855f7`): dock full (0 open docks).
- **Pulsing coral-red diamond** (`#ff4d3d`): empty station (0 bikes available).
- **Muted slate stub** (`#6e7681`): station offline or not renting.
- **Emerald ribbons** (`#19d47b`): DataSF green bikeways (`ygmz-vaxd`).

## Packages and FBP nodes

- `@sf-starter/bikeshare` (`packages/sf-bikeshare/`): pure-ESM GBFS 2.3 loader, station joiner, bbox filter, availability classifier, and GeoJSON adapter.
- `source:gbfs` (`packages/sf-scenes/src/map-graph.mjs`): FBP source node fetching live GBFS station feeds at build time.
- `geo:bikeshare-stations` (`packages/sf-scenes/src/bikeshare/nodes.mjs`): FBP map-layer node turning station GeoJSON + optional buildings into terrain/roof-seated stacked beacons.
