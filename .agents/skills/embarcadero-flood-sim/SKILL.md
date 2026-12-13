---
name: embarcadero-flood-sim
description: Run, render, or extend the Embarcadero & Ferry Building 3D flood and sea-level rise simulation driven by Vim3D Spec 2 channels (ch:ramp, ch:lag, ch:spring, expr, ref, lookat) over real SF Terrarium terrain and DataSF footprints.
---

# Run the Embarcadero 3D flood and sea-level rise simulation

From the repository root:

```sh
pnpm scene embarcadero-flood-sim
pnpm run view dist/embarcadero-flood-sim.vim3d
```

The scene opens on `overview` looking southwest across San Francisco Bay toward the Ferry Building, Embarcadero promenade, and Financial District skyline. Play the timeline or seek to frames `0`, `100`, `200`, and `300` at 30 fps.

<table>
  <tr>
    <td align="center" width="50%">
      <a href="https://raw.githubusercontent.com/city-of-san-francisco/assets/main/renders/embarcadero-flood-baseline.jpg"><img src="https://raw.githubusercontent.com/city-of-san-francisco/assets/main/renders/embarcadero-flood-baseline.jpg" alt="Baseline tide at the Embarcadero and Ferry Building" width="280" /></a><br />
      <sub>Baseline (+0.95 m)</sub>
    </td>
    <td align="center" width="50%">
      <a href="https://raw.githubusercontent.com/city-of-san-francisco/assets/main/renders/embarcadero-flood-storm-surge.jpg"><img src="https://raw.githubusercontent.com/city-of-san-francisco/assets/main/renders/embarcadero-flood-storm-surge.jpg" alt="Storm-surge inundation along the Embarcadero" width="280" /></a><br />
      <sub>Storm Surge (+3.70 m)</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <a href="https://raw.githubusercontent.com/city-of-san-francisco/assets/main/renders/embarcadero-flood-extreme.jpg"><img src="https://raw.githubusercontent.com/city-of-san-francisco/assets/main/renders/embarcadero-flood-extreme.jpg" alt="Embarcadero inundation under an extreme coastal surge" width="280" /></a><br />
      <sub>Extreme Surge (+4.60 m)</sub>
    </td>
    <td align="center" width="50%">
      <a href="https://raw.githubusercontent.com/city-of-san-francisco/assets/main/renders/embarcadero-flood-ferry-plaza.jpg"><img src="https://raw.githubusercontent.com/city-of-san-francisco/assets/main/renders/embarcadero-flood-ferry-plaza.jpg" alt="Storm-surge inundation around Ferry Building plaza and Market Street" width="280" /></a><br />
      <sub>Ferry Plaza at +3.70 m</sub>
    </td>
  </tr>
</table>

| Frame | Time | Surge (MSL) | Scenario | Water | Seawall & Beacons |
| --- | --- | --- | --- | --- | --- |
| 0 | 0.0 s | +0.95 m | Baseline MHHW (NOAA 9414290) | Crisp bay blue | Seawall emerald, beacons dark |
| 100 | 3.3 s | +2.60 m | King Tide + 24" SLR | Luminous turquoise | Seawall caution amber, Pier 1 overtopped |
| 200 | 6.7 s | +3.70 m | 66" SLR + 100-Yr Storm | Deep storm teal-blue | Seawall breach orange, Embarcadero & Market flooded |
| 300 | 10.0 s | +4.60 m | Extreme Coastal Surge | Deep bay indigo | Seawall crimson, deep bay-fill inundation |

## Spec 2 channel network

Edit [the scene source](../../../packages/sf-scenes/scenes/embarcadero-flood-sim.vim3d), not the copy in `dist/`:

- `/ch/surge` sweeps elevation from `0.95 m` to `4.60 m` MSL over 10 s (`fit($T, 0, 10, 0.95, 4.60)`).
- `/ch/wave` adds storm-swell harmonics (`sin`, `$TAU`, `smoothstep`, and deterministic `noise()`) into `/ch/water-msl`.
- `/ch/surge-lag` (`ch:lag`) drives the lagged shallow turquoise inland seepage fringe (`water-seepage`).
- `/ch/buoy-heave` (`ch:spring`) drives the damped vertical heave of the harbor buoy (`ferry-buoy`) off Pier 1.
- `/ch/depth-{red,green,blue}` and `/ch/seawall-{red,green,blue}` (`ch:ramp` + `chramp()`) color the rising water by depth and shift the Embarcadero seawall bars from safe emerald to breach crimson.
- `pier1`, `ferry`, and `pier14` tide-gauge waterline collars follow `water-surge` via `ref`, and `seawall-chase` sweeps along the Embarcadero while tracking `ferry-waterline` via `ref` + `lookat`.

## Offline mode and showcase renders

Add `--offline` for schematic Embarcadero terrain without network calls. Before rendering stills, bake live Terrarium DEM and DataSF `building-footprints` (classified by real MSL ground elevation via `src/flood/inundation.mjs`), `street-centerlines`, `street-trees`, and the LOD 3 Ferry Building landmark:

```sh
pnpm scene embarcadero-flood-sim --bake-live
pnpm render dist/embarcadero-flood-sim.vim3d --camera overview --frames 0-300:100 --out dist/embarcadero-flood-overview
pnpm render dist/embarcadero-flood-sim.vim3d --camera ferry-plaza --frames 0-200:200 --out dist/embarcadero-flood-plaza
```
