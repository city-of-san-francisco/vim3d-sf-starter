---
name: sf-seismic-liquefaction
description: Build or inspect the San Francisco Marina and Cow Hollow seismic planning map with live CGS liquefaction zones and DataSF soft-story retrofit status.
---

# Seismic liquefaction and soft-story retrofits

- Run `pnpm run view sf-seismic-liquefaction` to fetch the district data and open the viewer. `pnpm scene sf-seismic-liquefaction` generates the same scene for local rendering; the offline build generates only a schematic. Pass `dist/sf-seismic-liquefaction.vim3d` to the viewer to open a saved build without regenerating it. Nothing fetched is committed.
- Use `pnpm render dist/sf-seismic-liquefaction.vim3d --frames 0-0 --camera Marina-Plan --out dist/seismic-plan` for a north-up still. The other cameras are `Marina-Overview` and `Marina-Detail`.
- The recipe in `packages/sf-scenes/src/seismic/scene.mjs` scopes all requests to the Marina and Cow Hollow extent in WGS84. `data.mjs` requests Polygon/MultiPolygon GeoJSON from the [CGS ArcGIS layer](https://services2.arcgis.com/zr3KAIbsRSUyARHG/arcgis/rest/services/CGS_Liquefaction_Zones/FeatureServer/0), using a spatial envelope and `OBJECTID`. Returned polygons can extend outside the envelope; clip before draping on the DEM. The query rejects a truncated or invalid response.
- [Soft-Story Properties](https://data.sf.gov/resource/beah-shgi.geojson) and [building footprints](https://data.sf.gov/resource/ynuv-fyni.geojson) use paged spatial Socrata queries with feature budgets. `layers.mjs` joins `parcel_number` to footprint `mblr` (strip its SF prefix, retain zero padding and suffixes), not to a nearest point. Missing point locations, missing or changed parcel keys, and properties outside the loaded bounds can leave buildings gray. More than one footprint can share a parcel; the joined colour is a parcel-level indication rather than a separate certification for each structure.
- Amber ground is a CGS zone; teal indicates work complete/CFC issued, red non-compliant, lavender newly added, pale yellow other or missing status, and gray no match. No colour certifies safety, and the CGS zone does not predict shaking, damage or exact site conditions. Use the attribution in `ATTRIBUTION.md` in any published view.
