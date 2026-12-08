# Building 115 floor plan (tenant plan, described in words)

Source: printed tenant floor plan photo, Dec 2026. The plan has no scale and no dimensions, so the model takes its overall size, orientation and height from the DataSF footprint and 2010 LiDAR and uses the plan only for proportions, the floor split, and door and window placement. Handwritten route marks on the print are not reproduced.

## Orientation

- English Street runs along the **west** side and McCann Street along the **south** side.
- The building is a long east-west rectangle, roughly 2:1 or longer. The DataSF footprint is about 44.6 x 17.4 m and is rotated roughly 36 degrees from true east-west, so "plan west" is the north-west end of the footprint and "plan south" is its south-west long side.

## First floor (full footprint)

- A central east-west corridor runs the length of the building and turns south near the middle to a door on McCann Street.
- **North side, west to east:** a long Plaster shop (about the west 55 % of the north side), then Studio 5, Storage, and Shop 3 in the north-east corner.
- **South side, west to east:** a large Plaster shop in the south-west corner, Studios 7 and 8 (small, about a third of the way along), a straight stair just west of the middle, the south door (labelled 5'0" x 6'8"), then Studio 1 and Shop 2 in the south-east corner.
- **Doors:** double doors on the west (English St) wall at the north Plaster shop; a pair of double doors on the south wall at the south-west Plaster shop; about three doors on the east wall (at the corridor, Shop 2 and Shop 3); and the single 5'0" x 6'8" door on the south wall.

## Second floor (west part only)

- The second floor covers only the west 55-60 % of the footprint, around a central east-west corridor.
- **North row, west to east:** Studios D, E (narrow), F, G, H.
- **South row, west to east:** Studios C, B, A, then the stair and a small landing.
- An exterior door and landing with a small exterior stair platform at the west end of the upper corridor, on the English Street side.
- A small exterior door and landing near Studio G at the upper east end, and a hatched (non-studio) block east of Studio H in the north-east.
- Everything east of the second-floor volume is a **flat roof over the first floor**, about the east 40-45 % of the building.

## How the model uses it

`building-115` in `districts/bayview-hunters-point.fbp.json` has a `plan` block read by `buildTieredBuilding` in `src/flood/shipyard-buildings.mjs`:

- Full-footprint one-storey base (3.0 m) with a flat deck and parapet over the east 42.5 %.
- Second-floor volume (2.6 m more, eave 5.6 m, low-slope gable to a 6.1 m ridge) over the west 57.5 %. Heights are fitted to the 2010 LiDAR (4.1 m median, 5.9 m max).
- Doors from the plan: south-west double doors, the south 5'0" x 6'8" door, west double doors at the north end, three east doors, an upper-west door with landing and a straight exterior stair, and an upper door on the east face of the second-floor volume that opens onto the flat roof.
- Windows in a regular rhythm per studio on both floors on the north and south faces and the west end, using `hps-steel-sash-windows`.
- Close-up scene: `bayview-hunters-point-shipyard-building-115`.

## Guessed or not modelled

- The split fraction (0.575), storey heights, window and door sizes, and the exact window rhythm are estimates; the plan is not to scale.
- The mapping of plan directions onto the footprint (which long side is south, which end is west) follows the plan's street names and the footprint's orientation; it has not been checked on site.
- The upper door "near Studio G" is placed on the east face of the second-floor volume; the hatched block east of Studio H is not modelled.
- Interior rooms are not modelled; names above are for documentation.
