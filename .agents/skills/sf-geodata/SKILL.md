---
name: sf-geodata
description: Fetch and render live San Francisco public layers in Vim3D, including DataSF building footprints, streets, trees, parks and neighborhoods, and Terrarium elevation. Use for SF source selection, spatial queries, layer attribution and geospatial debugging.
---

# Use live SF data

Use the [SF scenes skill](../sf-scenes/SKILL.md) for repository commands and the [installed Vim3D skill](../vim3d-scenes/SKILL.md) for scene syntax. Reuse [sources.mjs](../../../packages/sf-scenes/src/sources.mjs) and [dem.mjs](../../../packages/sf-scenes/src/dem.mjs). Do not check in fetched features or tiles.

## Choose a source

Use `https://data.sf.gov/resource/<id>.geojson` for geometry columns, or `.json` for scalar point rows; check `https://data.sf.gov/api/views/<id>.json` for field names and license metadata.

| ID | Layer | Fields to request |
| --- | --- | --- |
| `ynuv-fyni` | Buildings | `shape,sf16_bldgid,hgt_median_m`; height in metres; use a positive fallback if missing |
| `3psu-pn9h` | Streets | `line,cnn,streetname,classcode`; `active=true` |
| `gtr9-ntp6` | Parks | `shape,objectid,property_name` |
| `tkzw-k3nq` | Street trees | `longitude,latitude,treeid,species,dbhrange`; use scalar bbox filters and normalize to GeoJSON Point |
| `j2bu-swwd` | Analysis Neighborhoods | `the_geom,:id as source_id,nhood`; the starter uses the citywide GeoJSON endpoint |
| `acdm-wktn` | Parcels | `shape,mapblklot,street_name,street_type`; `active=true` |
| `txuc-3kzm` / `ni2e-vpbg` / `xgse-mjer` | Shoreline / canopy / water | `the_geom` with `objectid`, `:id as canopy_id`, or `objectid`, respectively |

## Bound and project the data

1. Bound WGS84 requests as `[west,south,east,north]`. Use a closed lon/lat WKT polygon in SoQL `intersects(shape,'POLYGON ((…))')` for polygons and lines, with the correct geometry field. The query returns whole intersecting features, not clipped features. Use `URLSearchParams` for encoding.
2. Select only needed columns. Use stable `$order=<id>,:id`, `$limit=1000`, increasing `$offset` and a maximum feature budget. `@vim3d/tiles` does this for geometry columns with `socrataGeoJSON`; the tree adapter applies numeric range filters and converts rows. Deduplicate stable IDs across overlapping requests before clipping.
3. GeoJSON uses longitude before latitude; a Vim3D `world origin` command uses latitude before longitude, then elevation. Render in metres around one origin: +X east, +Y up, −Z north. Preserve polygon holes and multipolygon parts. Simplify neighborhood shapes together with `resampleGeoJSON({topology:true,maxPositions:…})`, then use `borders` before clipping to avoid drawing shared edges twice. Topology joins exact shared positions; simplification tolerances are in input degrees.

## Add terrain and validate the preview

- Load [Terrarium XYZ](https://s3.amazonaws.com/elevation-tiles-prod/terrarium/) via `readTerrarium` with URL template `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png`, bounded tiles, zoom and spacing. A pixel encodes metres as `R*256 + G + B/256 - 32768`. The upstream loader bilinearly samples across tile seams and returns heights relative to the source DEM sample at the origin; don't subtract that datum twice. This is not a vertical datum conversion.
- Keep sea-level water independent of the shoreline heightfield. Drape lines and vegetation; seat building foundations instead of bending building meshes. For a flat fallback, use `--flat`.
- In browsers, test CORS from the deployment origin; if needed, use an approved same-origin proxy, never public credential-bearing URLs. Use timeout/cancellation, bounded concurrency and caching for repeated queries. If adding retries, honor `Retry-After` for HTTP 429 and use bounded exponential backoff; do not assume a service quota. Handle unavailable layers explicitly.
- Preserve City/DataSF PDDL attribution and Mapzen/Tilezen/USGS credits. See [ATTRIBUTION.md](../../../ATTRIBUTION.md) for terms and other sources.
