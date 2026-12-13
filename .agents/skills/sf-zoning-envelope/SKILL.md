---
name: sf-zoning-envelope
description: Build, view and extend the downtown San Francisco zoning and height-limit scenes - live SF Planning zoning districts, height and bulk envelopes over terrain, and building roofs coloured by headroom under the mapped limit.
---

# Explore SF zoning and height envelopes

<table>
  <tr>
    <td align="center" width="33%">
      <a href="https://raw.githubusercontent.com/city-of-san-francisco/assets/main/renders/downtown-zoning.jpg"><img src="https://raw.githubusercontent.com/city-of-san-francisco/assets/main/renders/downtown-zoning.jpg" alt="Downtown zoning districts and translucent height envelopes" width="280" /></a><br />
      <sub>Downtown Zoning</sub>
    </td>
    <td align="center" width="33%">
      <a href="https://raw.githubusercontent.com/city-of-san-francisco/assets/main/renders/downtown-zoning-closeup.jpg"><img src="https://raw.githubusercontent.com/city-of-san-francisco/assets/main/renders/downtown-zoning-closeup.jpg" alt="Close-up of height envelopes and color-coded buildings" width="280" /></a><br />
      <sub>Height Envelope Close-Up</sub>
    </td>
    <td align="center" width="33%">
      <a href="https://raw.githubusercontent.com/city-of-san-francisco/assets/main/renders/downtown-zoning-live-before-after.jpg"><img src="https://raw.githubusercontent.com/city-of-san-francisco/assets/main/renders/downtown-zoning-live-before-after.jpg" alt="Live zoning layers before and during a camera pan" width="280" /></a><br />
      <sub>Live Layers While Panning</sub>
    </td>
  </tr>
</table>

From the repository root:

```sh
pnpm scene downtown-zoning
pnpm run view dist/downtown-zoning.vim3d
```

The scene covers downtown, SoMa, Civic Center and the Market and Van Ness Hub on Terrarium terrain. Three live SF Planning layers stream over it from DataSF as the camera moves:

| Layer | Dataset | What you see |
| --- | --- | --- |
| Zoning districts | [`3i4a-hu95`](https://data.sf.gov/d/3i4a-hu95) | Ground fills in [APA LBCS](https://www.planning.org/lbcs/) function colours: residential yellow, commercial red, industrial purple, public blue, and mixed use orange. Each zoning code (`C-3-O`, `RC-4`, `NCT-3`...) gets a stable shade of its category. |
| Height and bulk districts | [`h9wh-cg3m`](https://data.sf.gov/d/h9wh-cg3m) | Translucent envelopes raised to the mapped height limit (`gen_hght`, feet) above the ground under them, coloured on a log viridis ramp from 25 ft to 1,000 ft. Open space (`OS`, `gen_hght` 9999), redevelopment areas such as Mission Bay (`MB-RA`, 8888) and the other repeated-digit codes (1111 to 7777) have no numeric limit and are skipped. |
| Building footprints | [`ynuv-fyni`](https://data.sf.gov/d/ynuv-fyni) | Each footprint's LiDAR median roof (`hgt_median_m`) compared with the height district under its centroid: red above the limit (more than 1.5 m over), amber within 15% of it, blue with room to grow, grey where no numeric limit is mapped. |

| Scene | Layers | Camera |
| --- | --- | --- |
| `downtown-zoning` | Zoning, envelopes, headroom | From SoMa toward downtown |
| `downtown-zoning-limits` | Envelopes over plain buildings | Same |
| `downtown-zoning-districts` | Zoning under plain buildings | Top-down |
| `downtown-zoning-headroom` | Headroom only | From SoMa |
| `downtown-zoning-transbay` | All three | Transbay and Rincon Hill |
| `downtown-zoning-hub` | All three | Market and Van Ness |

Renders skip streamed tiles, so bake the layers in first (the full bbox takes about half a minute and writes a large scene):

```sh
pnpm scene downtown-zoning-transbay --bake-live
pnpm render dist/downtown-zoning-transbay.vim3d --frames 0-0 --out dist/zoning-transbay-render
```

`pnpm build` rebuilds every scene in `packages/sf-scenes/dist/` offline (terrain only), and an open viewer hot-reloads it. Run `pnpm scene <scene>` again after a build before testing in the viewer.

## How it is built

- The zoning model lives in its own workspace package, [`@sf-starter/zoning`](../../../packages/sf-zoning/src/index.mjs): height and bulk label parsing (`40-X`, `50/85/550-TB`, `65-TI/240 Flex Zone-TI`), the LBCS palette, the viridis ramp, the height-district lookup and the roof headroom classes. It has no renderer dependencies.
- [`src/zoning/nodes.mjs`](../../../packages/sf-scenes/src/zoning/nodes.mjs) adds three FBP map-layer nodes: `geo:zoning-districts`, `geo:height-envelopes` and `geo:height-headroom` (inputs `dataset` = footprints, `limits` = height districts). The recipe is [`downtown-zoning.fbp.json`](../../../packages/sf-scenes/districts/downtown-zoning.fbp.json); add a `scene:compose` node for a new variant and a camera in [`downtown-zoning.json`](../../../packages/sf-scenes/districts/downtown-zoning.json).
- Envelopes carry `terrainEnvelope`, so `placeTerrainLayers` drapes the cap the limit above the ground and drops the walls to grade. Height limits are measured from grade, so on a hill the cap slopes with the street instead of sitting flat.
- In the viewer, the headroom layer streams footprints as the primary source and height districts as the secondary source, with a 60 m margin so buildings on a cell's edge still find their district.

## Caveats

The headroom colours compare a LiDAR median roof with the mapped limit. They are not a code-compliance finding: the Planning Code measures height from a specific point, exempts rooftop features, and many buildings predate their current limits. Bulk letters are parsed and kept on each envelope mesh, but bulk controls (Planning Code Sec. 270) are not drawn.
