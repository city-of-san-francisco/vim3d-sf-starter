# Hunters Point Shipyard research

Pre-modeling research for realistic Hunters Point Naval Shipyard scenes (the `bayview-hunters-point-shipyard*` scene group): real plans, room layouts, cranes, Navy buildings and textures, gathered **before** modeling anything. Confirmed facts are kept separate from inferences in every file.

- [Building 101](building-101.md): layout evidence, studio numbering, 2021-23 renovation, GIS geometry, and studio counts (no individual artist names).
- [Building 115 / 116](building-115.md): Navy use, leases, compound layout (partly inferred).
- [Building 115 floor plan](building-115-floor-plan.md): first/second-floor layout and street sides from a printed tenant floor plan, and how the model uses it.
- [Cranes](cranes.md): the 1947 gantry (Regunning) crane and drydock portal cranes, with reference photo links.
- [Navy buildings](navy-buildings.md): table of shipyard buildings and drydocks, with photo and drawing links.
- [Existing 3D data](3d-data.md): DataSF footprints with LiDAR heights and OSM buildings.
- [Existing scene review](existing-scene-review.md): what was wrong in the original Shipyard scene, what this PR fixed, and what is still estimated.
- [Textures](textures.md): seven lightweight seamless tiles derived from real surface photos (CC BY-SA 4.0).

## Key findings

- **No public dimensioned architectural plans** (floor plans, elevations, sections) were found for Building 101 or 115. For 115 there is an unscaled printed tenant plan, described in [building-115-floor-plan.md](building-115-floor-plan.md).
- **Building 101** (101 Horne Ave, Parcel A): two-story wood frame, 119,865 sf, about 162 x 595 ft (OSM) and about 8.5-9 m tall (LiDAR/OSM). A long central corridor with five cross-wings and four lawns between them; studios 1101-1522 (first floor) and 2101-2522 (second floor), numbered floor / wing / room. Construction date conflicts in sources (1941 vs 1947).
- **Building 115** (451 Galvez Ave, Parcel B): Navy Submarine Training School. Only a schematic exists, showing it attached to Building 116 with at least two levels; which block is 115 is inferred.
- **Gantry crane**: built 1947 by American Bridge, 730 ft runway on a 405 ft pier, about 630 long tons. **Published heights conflict (160 / 182 / 207 / 360 / 450-500 ft)**; measure from LiDAR or photos before modeling. The name "Crane 79" was not found in any source.
- **Drydock 4**: 1,096 x 171 x 53 ft, completed June 1943, with 40 ft gauge portal-crane tracks.

## Large source documents (not committed)

- Candlestick Point-Hunters Point Shipyard Phase 2 *Design for Development* (2018), OCII.
- National Register nomination, Hunters Point Commercial Drydock Historic District (2012): https://npgallery.nps.gov/GetAsset/66a2253f-db22-4e40-8301-cc28ecdcdf80
- Hunters Point Shipyard community history (1996).
- HAER CA-2273 (Commercial Drydock), Library of Congress.

## Gaps and how to fill them

- **SF Public Works / OCII:** public records request for the design and bid drawings of the 2021-23 Building 101 Upgrades (contract 11000015270). Best chance at current Building 101 floor plans.
- **SF Department of Building Inspection:** permit and plan records for 101 Horne Ave and 451 Galvez Ave.
- **Navy BRAC PMO West** (1455 Frazee Rd, Suite 900, San Diego): original NAVFAC drawings. The Navy FOIA office and the National Archives at San Bruno are other likely sources (not yet researched).
- **Textures for 101/115 and missing materials:** on-site photos (artist buildings are open by appointment and during open studios).
