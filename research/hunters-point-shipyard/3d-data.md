# Existing 3D / GIS data for Hunters Point Shipyard
Files here (all fetched live 2026-12-08):
- `sf_footprints_hps.geojson` - DataSF "Building Footprints" (dataset ynuv-fyni, https://data.sf.gov/d/ynuv-fyni), 1,688 polygons in lat 37.715-37.735 / lon -122.385..-122.350. Derived from Pictometry 2010 3D model + 2 ppsm LiDAR; per-footprint LiDAR heights (hgt_mediancm, hgt_maxcm, gnd_*, peak_1st_m). CC0/public-domain (Open Data Commons PDDL per SOS.city listing; SFGIS description PDF says CC0). 2010 vintage - excludes anything built/demolished since.
- OSM extract (not committed) - OpenStreetMap (ODbL) buildings, piers, historic=naval ways in bbox -122.380,37.716,-122.352,37.735 (717 features; many carry `height`).
## Building 101 (identified geometrically + via OSM geocode)
- OSM way 249623102, addr "101;102;103 Horne Avenue", building=industrial, height=9 (m, OSM). Polygon area 6,060 m2 (65,235 sf), oriented-bbox 49.5 x 181.4 m (162 x 595 ft), long axis bearing ~144 deg. DataSF footprint sf16_bldgid 201006.0000195: ~5,996 m2, LiDAR median height 8.5 m, max 20.5 m (max likely rooftop objects/trees). 2 floors x ~65k sf ~= 130k sf vs 119,865 sf in Public Works doc -> consistent.
## Building 115/116/117
- OSM way 679292684 "451 Galvez Avenue" (source=Mapbox), 505 m2 (5,439 sf), OBB 16.7 x 30.8 m, ~37.72851N -122.36684W. Which of 115/116 this polygon is is NOT confirmed (inference only). Other nearby footprints (OSM ways 679292688/691/696/697, DataSF ids) are candidate 103/104/116/117 - verify against the Shipyard Trust floor-plan schematic before use.
## Other 3D sources (not downloaded)
- Google Photorealistic 3D Tiles (Map Tiles API; needs API key, ToS bars bulk extraction/offline use) covers SF at mesh level; Cesium ion / Google Earth Studio can reference them.
- SF "3D building massing" = same DataSF footprint+LiDAR heights (extrude by hgt_mediancm). USGS 3DEP / NOAA 2010 SF LiDAR (via OpenTopography) is the raw point cloud source (not downloaded).
- OSM 3D (Simple 3D Buildings) tiles: OSMBuildings/F4Map; heights as above.


> The extracted GeoJSON/OSM files are not committed; this repo loads DataSF and OSM data live. Re-query `data.sf.gov` dataset `ynuv-fyni` (building footprints) for the shipyard bounds.
