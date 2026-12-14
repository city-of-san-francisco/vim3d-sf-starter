---
name: mission-creek-marina-flood-sim
description: Run, render, or extend the Mission Creek and Marina District 3D flood and sea-level rise simulations driven by Vim3D Spec 2 channels (ch:ramp, ch:lag, ch:spring, expr, ref, lookat) over real SF Terrarium terrain and DataSF footprints.
---

# Run the Mission Creek and Marina 3D flood simulations

From the repository root:

```sh
pnpm scene mission-creek-flood-sim
pnpm run view dist/mission-creek-flood-sim.vim3d

pnpm scene marina-flood-sim
pnpm run view dist/marina-flood-sim.vim3d
```

Both scenes open on `overview` and sweep through four coastal surge milestones across 10 s (frames `0`, `100`, `200`, and `300` at 30 fps):

<table>
  <tr>
    <td align="center" width="33%">
      <a href="https://raw.githubusercontent.com/city-of-san-francisco/assets/main/renders/mission-creek-flood-baseline.jpg"><img src="https://raw.githubusercontent.com/city-of-san-francisco/assets/main/renders/mission-creek-flood-baseline.jpg" alt="Mission Creek and China Basin baseline tide" width="280" /></a><br />
      <sub>Mission Creek — Baseline (+0.95 m)</sub>
    </td>
    <td align="center" width="33%">
      <a href="https://raw.githubusercontent.com/city-of-san-francisco/assets/main/renders/mission-creek-flood-storm-surge.jpg"><img src="https://raw.githubusercontent.com/city-of-san-francisco/assets/main/renders/mission-creek-flood-storm-surge.jpg" alt="Mission Creek storm-surge inundation" width="280" /></a><br />
      <sub>Mission Creek — Storm Surge (+3.70 m)</sub>
    </td>
    <td align="center" width="33%">
      <a href="https://raw.githubusercontent.com/city-of-san-francisco/assets/main/renders/mission-creek-flood-extreme.jpg"><img src="https://raw.githubusercontent.com/city-of-san-francisco/assets/main/renders/mission-creek-flood-extreme.jpg" alt="Mission Creek extreme coastal surge" width="280" /></a><br />
      <sub>Mission Creek — Extreme Surge (+4.60 m)</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="33%">
      <a href="https://raw.githubusercontent.com/city-of-san-francisco/assets/main/renders/marina-flood-baseline.jpg"><img src="https://raw.githubusercontent.com/city-of-san-francisco/assets/main/renders/marina-flood-baseline.jpg" alt="Marina District and Yacht Harbor baseline tide" width="280" /></a><br />
      <sub>Marina — Baseline (+0.95 m)</sub>
    </td>
    <td align="center" width="33%">
      <a href="https://raw.githubusercontent.com/city-of-san-francisco/assets/main/renders/marina-flood-storm-surge.jpg"><img src="https://raw.githubusercontent.com/city-of-san-francisco/assets/main/renders/marina-flood-storm-surge.jpg" alt="Marina District storm-surge inundation" width="280" /></a><br />
      <sub>Marina — Storm Surge (+3.70 m)</sub>
    </td>
    <td align="center" width="33%">
      <a href="https://raw.githubusercontent.com/city-of-san-francisco/assets/main/renders/marina-flood-extreme.jpg"><img src="https://raw.githubusercontent.com/city-of-san-francisco/assets/main/renders/marina-flood-extreme.jpg" alt="Marina District extreme coastal surge" width="280" /></a><br />
      <sub>Marina — Extreme Surge (+4.60 m)</sub>
    </td>
  </tr>
</table>

| Frame | Time | Surge (MSL) | Scenario | Mission Creek | Marina |
| --- | --- | --- | --- | --- | --- |
| 0 | 0.0 s | +0.95 m | Baseline MHHW (NOAA 9414290) | Contained in China Basin & creek channel | Bay below seawall, Marina Green dry |
| 100 | 3.3 s | +2.60 m | King Tide + 24" SLR | Channel brim, 3rd & 4th St gauges active | West Harbor breakwater overtopped |
| 200 | 6.7 s | +3.70 m | 66" SLR + 100-Yr Storm | Mission Bay North & South flooded | Marina Green & Palace Lagoon submerged |
| 300 | 10.0 s | +4.60 m | Extreme Coastal Surge | Deep bay-fill inundation across Mission Bay | 1915 bay-fill flooded up to Cow Hollow slope |

## Spec 2 channel network

Edit [the Mission Creek scene](../../../packages/sf-scenes/scenes/mission-creek-flood-sim.vim3d) or [the Marina scene](../../../packages/sf-scenes/scenes/marina-flood-sim.vim3d), not the copies in `dist/`:

- `/ch/surge` sweeps elevation from `0.95 m` to `4.60 m` MSL over 10 s via `/ch/surge-curve` (`ch:ramp`).
- `/ch/wave` adds storm-swell harmonics (`sin`, `$TAU`, `smoothstep`, deterministic `noise()`) into `/ch/water-msl`.
- `/ch/surge-lag` (`ch:lag`) drives the lagged inland seepage sheet (`water-seepage`) across the bay-fill flats.
- `/ch/buoy-heave` (`ch:spring`) drives the damped vertical heave of `china-basin-buoy` (Mission Creek) and `harbor-buoy` (Marina).
- `/ch/depth-{red,green,blue}` and `/ch/seawall-{red,green,blue}` (`ch:ramp` + `chramp()`) color the rising water and shift bulkhead/seawall status bars from emerald to breach crimson.
- Tide-gauge waterline collars follow `water-surge` via `ref`, and `channel-chase` / `seawall-chase` sweep along the waterfront while tracking the central waterline collar via `ref` + `lookat`.

## Offline mode and showcase renders

Add `--offline` for schematic terrain without network calls. Before rendering stills, bake live Terrarium DEM, DataSF `building-footprints` (classified by real MSL ground elevation via `src/flood/inundation.mjs`), `rec-park-properties`, `slr-108-vulnerability-line`, `street-centerlines`, and `street-trees`:

```sh
pnpm scene mission-creek-flood-sim --bake-live
pnpm render dist/mission-creek-flood-sim.vim3d --camera overview --frames 0-300:100 --out dist/mission-creek-flood-overview

pnpm scene marina-flood-sim --bake-live
pnpm render dist/marina-flood-sim.vim3d --camera overview --frames 0-300:100 --out dist/marina-flood-overview
```
