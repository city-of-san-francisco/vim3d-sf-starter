# Hunters Point Shipyard textures

Seven seamless 512x512 JPG tiles in [`packages/sf-scenes/materials/hunters-point/`](../../packages/sf-scenes/materials/hunters-point/), derived from real photos of shipyard surfaces (crop a flat region, flatten lighting, remove seams). They are registered in [`catalog.json`](../../packages/sf-scenes/materials/catalog.json) as `hps-*` materials (with `license` and `source` fields so scene metadata does not label them CC0) and used by the Shipyard landmarks; see [existing-scene-review.md](existing-scene-review.md).

**License:** every source photo is CC BY-SA, so these derived tiles are shared under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) with the attribution below, separate from the starter code license.

**Scale:** not calibrated (no ruler in the photos). Catalog `tileSizeM` values are estimates: curtain wall aqua 5 m (four ~1.2 m bays), curtain wall blue 8 m (two ~4 m floors), corrugated metal 3 m, steel sash 4 m, painted concrete 4 m, plywood 2.4 m (8 ft sheets).

| Tile | Real surface | Source photo | Author / license | Notes |
|---|---|---|---|---|
| [`hps-glazing-curtainwall-aqua.jpg`](../../packages/sf-scenes/materials/hunters-point/hps-glazing-curtainwall-aqua.jpg) | Steel-mullion curtain wall, streaked aqua glass (likely Building 253/211, unconfirmed) | [source](https://commons.wikimedia.org/wiki/File:Hunters_Point_Naval_Shipyard_22.jpg) | Christopher Michel, CC BY-SA 4.0 | Exact 4-bay period crop; true seamless |
| [`hps-glazing-curtainwall-blue.jpg`](../../packages/sf-scenes/materials/hunters-point/hps-glazing-curtainwall-blue.jpg) | Same curtain wall family, blue glass with broken panes | [source](https://commons.wikimedia.org/wiki/File:Hunters_Point_Naval_Shipyard_21.jpg) | Christopher Michel, CC BY-SA 4.0 | 7 bays x 2 floor periods |
| [`hps-corrugated-metal-rust-streaks.jpg`](../../packages/sf-scenes/materials/hunters-point/hps-corrugated-metal-rust-streaks.jpg) | Vertical corrugated metal with rust streaks, sawtooth-roof shop building (likely 211/231, unconfirmed) | [source](https://commons.wikimedia.org/wiki/File:Hunters_Point_Naval_Shipyard_28.jpg) | Christopher Michel, CC BY-SA 4.0 | Mirror-stacked vertically; repeat visible |
| [`hps-steel-sash-windows.jpg`](../../packages/sf-scenes/materials/hunters-point/hps-steel-sash-windows.jpg) | Small-pane steel sash window band, same shop building | [source](https://commons.wikimedia.org/wiki/File:Hunters_Point_Naval_Shipyard_27.jpg) | Christopher Michel, CC BY-SA 4.0 | Mirror-stacked; openings dark/broken in source |
| [`hps-painted-concrete-peeling.jpg`](../../packages/sf-scenes/materials/hunters-point/hps-painted-concrete-peeling.jpg) | Cream painted concrete, peeling paint | [source](https://commons.wikimedia.org/wiki/File:Hunters_Point_Naval_Shipyard_28.jpg) | Christopher Michel, CC BY-SA 4.0 | Patch resynthesis of a small strip; soft |
| [`hps-painted-concrete-plain.jpg`](../../packages/sf-scenes/materials/hunters-point/hps-painted-concrete-plain.jpg) | Plain cream painted concrete | [source](https://commons.wikimedia.org/wiki/File:Hunters_Point_Naval_Shipyard_28.jpg) | Christopher Michel, CC BY-SA 4.0 | Patch resynthesis; very low contrast |
| [`hps-plywood-boarding.jpg`](../../packages/sf-scenes/materials/hunters-point/hps-plywood-boarding.jpg) | Plywood boarding on Building 125 wood frame | [source](https://commons.wikimedia.org/wiki/File:Abandoned_building_at_Hunters_Point_Shipyard,_San_Francisco.jpg) | Dllu, CC BY-SA 4.0 | Mirrored; panel seams duplicate |

## Not produced (no usable open-licensed photo)

- Building 101 and Buildings 115/116/117 surfaces: no openly licensed close-ups exist; needs an on-site photo shoot.
- Brick (pump houses 140/204/205): only small oblique public-domain photos; the LOC HAER CA-2273 hi-res photos were not fetched.
- Rusted crane steel, asphalt/rail-embedded pavement, weathered timber siding: no straight-on close-ups found.
