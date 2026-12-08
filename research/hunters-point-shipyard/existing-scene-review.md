# Review of the existing Shipyard scene against this research

Verdict: **keep it, and it has now been corrected.** The flood-stage framework, parcels, terrain-only views and reusable landmark builders in `packages/sf-scenes/src/flood/` were solid; the landmark *dimensions and placements* were placeholders. This PR rebuilds the Shipyard landmarks from the research below. Close-up scenes for checking the work: `bayview-hunters-point-shipyard-crane`, `-drydock-4`, `-building-101` and `-wharf` (build them with `--bake-live` so the surrounding DataSF footprints are baked in).

## What was fixed

| Landmark | Before | Now | Source of each value |
|---|---|---|---|
| Building 101 | 20 x 20 x 16 m `pump-station` box at the wrong building (DataSF 201006.0000117, ~280 m north) | Real footprint with the five cross-wings (DataSF 201006.0000195 / OSM way 249623102, ~185 x 48 m), 8.5 m two-story walls, window bands per floor, painted-concrete texture | Footprint and height: DataSF LiDAR median 8.5 m, OSM `height=9`. **Estimated:** flat roof, window band heights, wall finish (wood frame; no close-up photos exist) |
| Building 101 parcel | "Parcel B (... Bldgs 101 & 115)" | Parcel A label now names Building 101; Parcel B names 103-117 & 125 | Public Works / OCII docs ([building-101.md](building-101.md)). The parcel polygons themselves are still approximate (see below) |
| Building 115 | 20 x 20 x 17 m box at the wrong spot | DataSF footprint 201006.0003904 at 451 Galvez Ave (same building as OSM way 679292684), two stories over the west ~58 % of the footprint, one story with a flat roof over the east, doors and windows placed from a printed tenant floor plan ([building-115-floor-plan.md](building-115-floor-plan.md)) | **Estimated:** which part of the 115/116 compound this is; storey heights (3.0 m + 2.6 m, ridge 6.1 m, chosen to fit 2010 LiDAR 4.1 m median / 5.9 m max); window and door sizes and exact positions |
| Regunning crane | "450-ton Regulating Gantry Crane", 122 x 34 m generic portal, 54 m tall | Two 222 m lattice runway girders 50 m apart on four tapered lattice legs (~96 m apart), end and leg cross-trusses, runway top at 56 m, the 1967 trapezoidal test frame to 115 m, trolley houses and cab | Length/width: OSM way 679321259 (222 x 52 m) and DataSF 201006.0000280 (222 x 60 m). Heights: DataSF LiDAR median 52.3 m and max 115.35 m; published runway-deck figures 182-207 ft. **Estimated from photos:** leg spacing, girder depth (9 m), leg and frame proportions, and the frame sitting toward the south-west end. The capacity conflict (450 vs ~630 long tons) is noted in the code |
| Crane location | Over a 210 m "Drydock 4" | Unchanged spot, which is correct: the crane stands on the Gun Mole Pier. The placeholder *Drydock 4* was what had been put in the wrong place | OSM / DataSF footprints |
| Drydock 4 | 210 x 42 m, ~500 m south of the real dock | 334 x 52 m basin at OSM way 1219271509, caisson at the bayward (SE) end, four stepped altars, 13 capstans, 40 ft (12.2 m) gauge portal-crane tracks on both sides joined around the head | NRHP / HAER CA-181-A: 1,096 x 171 x 53 ft, 13 capstans, 40 ft gauge trackage. **Estimated:** altar widths, track setback from the coping |
| Drydocks 2 and 3 | 175 x 34 m and 185 x 36 m, misplaced | Drydock 2: 229 x 27 m; Drydock 3: 306 x 35 m, both flooded (open to the bay), at OSM ways 1219275806 / 1219275807 | NRHP nomination: Drydock 2 750 x 89 ft, Drydock 3 1,005 x 114 ft |
| Pier cranes | Four generic hammerheads in arbitrary spots | Four rail-mounted portal cranes on the Drydock 4 tracks and one on the Drydock 3 track remnants | 35-ton Washington portal crane F-4 (NARA 296820) for the type; NRHP notes crane-track remnants at Drydock 3. **Estimated:** crane proportions and positions along the tracks (historical configuration) |
| Ship in Drydock 4 | 148 m ship floating at bay level | 205 m ship sitting in the dock basin | Illustrative |
| Other Navy buildings | Not modeled (generic grey DataSF extrusions only when online) | 140 (brick pump house, gable), 204, 205 (brick, gables), 207 (latrine), 211 (glass curtain wall + sawtooth roof), 231 (long sawtooth machine shop, corrugated metal and steel-sash clerestory), 253 (six-story glass curtain wall, periscope tower, roof monorail), 281 | Footprints: DataSF (PDDL). Heights: DataSF LiDAR (140 9.6 m, 205 8.8/13.2 m, 211 11.3 m, 231 22.5 m, 253 20.3 m with a 46.8 m max for the tower, 281 26.4 m). Brick and roof forms for 140/204/205: NRHP nomination. Identification of 211/231/253/281: D4D 2018 Wharf District map (Figure 3.3a). **Estimated:** tower size and position on 253, sawtooth pitch and height, 281's cladding, wall band heights |
| Textures | Seven tiles not wired | `hps-*` entries in `materials/catalog.json` with estimated `tileSizeM`; used on 101, 115, 207, 211, 231, 253, 281 and on the remaining live Shipyard footprints | [textures.md](textures.md) |

## Still estimated or not done

- Parcel polygons are hand-drawn approximations; Building 101 still falls outside the drawn Parcel A outline. Replacing them needs the official parcel boundaries (OCII / Navy BRAC).
- Building 125 is not modeled because its footprint could not be identified with confidence, so the plywood texture is registered but unused. 103, 104, 116, 117, 224, 411, 813, 815 and the remaining shops render as live DataSF extrusions with the Shipyard painted-concrete texture, not as individual models.
- The roof form for 101, the 253 tower location, and interior rooms (including 115's) are not modeled; the studio layout is documented in [building-101.md](building-101.md) but no to-scale drawings exist yet.
- Heights come from 2010 LiDAR; anything rebuilt or demolished since 2010 is not reflected.

## Render timing (960x540, one frame, `--bake-live`)

Measured December 8, 2026 with `node src/render.mjs dist/<scene>.vim3d --frames 0-0`.
The build step includes the live DataSF fetch, so it is mostly network time.

| Scene | Mac Studio build | Mac Studio render | Cloud box build | Cloud box render |
|---|---|---|---|---|
| shipyard-baseline (overview) | 40.8 s | 8.7 s | 37.9 s | 21.8 s |
| shipyard-crane | 25.8 s | 8.7 s | 33.3 s | 17.0 s |
| shipyard-drydock-4 | 27.3 s | 19.5 s | 31.1 s | 18.5 s |
| shipyard-building-101 | 30.6 s | 7.7 s | 27.7 s | 18.2 s |
| shipyard-wharf | 25.0 s | 8.2 s | 32.6 s | 18.2 s |

- Mac Studio: Mac16,9, Apple M4 Max, 16-core CPU (12P + 4E), 40-core GPU (Metal 3), 64 GB, headless Google Chrome.
- Cloud box: 8 vCPU Intel Xeon, 15 GB, no GPU (software WebGL in headless Chrome).
- The drydock-4 time on the Mac was the first render after a Chrome cold start, so it is probably an outlier.

## Parcel B buildings added later (DataSF footprints, unconfirmed numbers)

| Item | Source | Estimated / unconfirmed |
|---|---|---|
| `parcel-b-125-candidate` (DataSF 201006.0003868, ~783 m2, shoreline, ground 4.5 m) | footprint (simplified to 8 vertices), LiDAR median height 7.5 m (max 8.0 m) | Which Navy number it is: the STAR site map puts Building 125 alone on the north shoreline and this is the matching waterfront footprint, but no document confirms it. Walls use the `hps-plywood-boarding` texture because 125 is described as boarded. |
| `parcel-b-0003961` (DataSF 201006.0003961, ~769 m2) and `parcel-b-0003897` (DataSF 201006.0003897, ~778 m2) | footprints, LiDAR median height 8.5 m (max 9.8 / 10.4 m) | Two of the three look-alike ~780 m2 blocks near Galvez; they may be 103, 104 or 117, but the site map is schematic, so they are named by DataSF id, not by Navy number. |

Not modeled because no footprint could be tied to the number from a source: 103, 104, 116, 117 (see above), 224 (OSM tags a 224 Friedell Street house, which is not a Navy building), 411, 813 and 815.
