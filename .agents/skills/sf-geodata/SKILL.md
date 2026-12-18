---
name: sf-geodata
description: Fetch and render live San Francisco public layers, including DataSF building footprints, streets, trees, parks and neighborhoods, and Terrarium elevation. Use for SF source selection, spatial queries, layer attribution and geospatial debugging.
---

# Use live SF data

Use [Public Data](../constructive-3d-public-data/SKILL.md) for readers and request budgets, [City GIS](../constructive-3d-city-gis/SKILL.md) for projection and rendering, and [SF Scenes](../sf-scenes/SKILL.md) for starter commands.

## Choose a source

Use `https://data.sf.gov/resource/<id>.geojson` for geometry columns, or `.json` for scalar point rows; check `https://data.sf.gov/api/views/<id>.json` for field names and license metadata.

| ID | Layer | Fields to request |
| --- | --- | --- |
| `ynuv-fyni` | Buildings | `shape,sf16_bldgid,hgt_median_m`; height in metres; use a positive fallback if missing |
| `3psu-pn9h` | Streets | `line,cnn,streetname,classcode`; `active=true` |
| `gtr9-ntp6` | Parks | `shape,objectid,property_name` |
| `tkzw-k3nq` | Street trees | `longitude,latitude,treeid,species,dbhrange`; use scalar bbox filters and normalize to GeoJSON Point |
| `j2bu-swwd` | Analysis Neighborhoods | `the_geom,:id as source_id,nhood` |
| `acdm-wktn` | Parcels | `shape,mapblklot,street_name,street_type`; `active=true` |
| `txuc-3kzm` / `ni2e-vpbg` / `xgse-mjer` | Shoreline / canopy / water | `the_geom` with `objectid`, `:id as canopy_id`, or `objectid`, respectively |
| `3i4a-hu95` / `h9wh-cg3m` | Zoning districts / height and bulk districts | `the_geom,:id as source_id` with `zoning_sim,gen,districtna` or `height,gen_hght`; `gen_hght` is feet except the repeated-digit codes 1111 to 9999 (9999 open space, 8888 Mission Bay redevelopment, 4444 special height district). See [SF zoning envelopes](../sf-zoning-envelope/SKILL.md) |
| `jzu3-4yxp` / `esku-ejgv` / `6ann-usi8` / `92e4-7ptg` / `jyce-e25k` | Flood & SLR maps | `the_geom` with `:id as source_id` (or `objectid` for `92e4-7ptg`): 100-year storm, +24"/+66" SLR, 108" vulnerability line, FEMA coastal zones |

## SF query defaults and quirks

- Start with the Alamo Square test bbox `[-122.434, 37.777, -122.433, 37.778]` (WGS84, west/south/east/north). Broader extents live in the [district configs](../../../packages/sf-scenes/districts/).
- For DataSF geometry columns, [`sources.mjs`](../../../packages/sf-scenes/src/sources.mjs) uses `socrataGeoJSON`. The SoQL `intersects` predicate takes a closed longitude/latitude WKT ring and returns whole features, not clipped shapes. Queries use `$order=<id>,:id` with 1,000-row pages and an increasing `$offset`. For street trees, filter scalar longitude and latitude ranges instead, then normalize numeric strings to GeoJSON coordinates.
- Generated scenes bind DataSF through `geo:tileSource` using `src/tile-scenes.mjs` and the shared source catalog. Open them with `pnpm run view` to query visible cells only. Use `nhood` for neighborhood style rules and shared border extraction rather than drawing each polygon's perimeter separately.

## SF elevation and attribution

- [`dem.mjs`](../../../packages/sf-scenes/src/dem.mjs) uses `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png`. Twin Peaks starts at zoom 14 and 10 m spacing. Treasure Island seats its land against the DataSF shoreline while keeping the bay surface flat. Use `--flat` to isolate vector layers.
- Preserve City and County of San Francisco/DataSF PDDL attribution (height and bulk districts are published as Public Domain U.S. Government) and Mapzen/Tilezen/USGS credits. See [ATTRIBUTION.md](../../../ATTRIBUTION.md) for terms and other sources. Do not check in fetched features or tiles.
