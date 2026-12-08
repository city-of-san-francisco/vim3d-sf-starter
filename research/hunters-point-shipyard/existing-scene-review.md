# Review of the existing Shipyard scene against this research

Verdict: **keep it.** The flood-stage framework, parcels, terrain-only views and reusable landmark builders in `packages/sf-scenes/src/flood/` are solid. The landmark *dimensions and placements* in `packages/sf-scenes/districts/bayview-hunters-point.fbp.json` are placeholders, and several conflict with what the sources say. Nothing below has been changed in code yet; this is the punch list.

| Landmark | Current scene | What the research says | Suggested fix |
|---|---|---|---|
| Building 101 | `navy-building-101`: a 20 x 20 x 16 m `pump-station` box | Two-story wood frame, about 162 x 595 ft (49 x 181 m) OSM footprint, 8.5-9 m tall (LiDAR/OSM), central corridor with five cross-wings and four lawns ([building-101.md](building-101.md)) | Use the real footprint (OSM way 249623102 / DataSF id 201006.0000195) with ~9 m height; model the wings and lawns from the STAR schematic |
| Building 101 parcel | Parcel label "Parcel B (North Waterfront / Bldgs 101 & 115)" | 101 Horne Ave is **Parcel A**; 115 is Parcel B | Fix the label |
| Building 115 | `navy-building-115`: a 20 x 20 x 17 m `pump-station` box | Part of a 115/116 compound at 451 Galvez Ave; the OSM polygon there is about 17 x 31 m (505 m2), at least two levels; which block is 115 is unconfirmed ([building-115.md](building-115.md)) | Use the footprint polygon and a two-story height; flag as approximate |
| Gantry crane name | "450-ton Regulating Gantry Crane" | Known as the Regunning crane (the Phase 2 Design for Development says "Regunning Crane"); capacity is cited as 450 long tons (Wikipedia) and about 630 long tons / 1,000,000 lb (1947 sources) ([cranes.md](cranes.md)) | Rename to Regunning (gantry) crane; note the capacity conflict |
| Gantry crane location | Anchored on Drydock 4, straddling it | Sits on the Gun Mole Pier in the north-east Shipyard, a 405 ft wide pier, not over Drydock 4 | Move the anchor to the Gun Mole Pier |
| Gantry crane size | `spanM` 122, `portalWidthM` 34, `heightM` 54 | 730 ft (about 222 m) runway spanning a 405 ft (about 123 m) pier; runway deck cited at 182-207 ft (55-63 m), with a 1967 test frame on top; total heights in sources conflict | Length about 222 m, width about 123 m; keep deck height near 55-63 m but measure from LiDAR/photos before finalizing; add the top frame |
| Drydock 4 | 210 x 42 m | 1,096 x 171 x 53 ft (about 334 x 52 x 16 m), completed 1943, 40 ft gauge portal-crane tracks on both sides | Use the real dimensions; add the crane tracks |
| Pier cranes | Generic hammerhead/jib cranes | Evidence points to portal cranes on 40 ft gauge drydock tracks (e.g. a 35-ton Washington portal crane, F-4) | Optional: switch to portal-crane form along the drydock tracks |
