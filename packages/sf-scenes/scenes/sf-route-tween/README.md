# SF Route Lab

Choose any two of the eight landmarks in the downtown and waterfront catalog. The same pair can be explored four ways:

| Mode | Camera |
| --- | --- |
| **Teleport** | A one-frame cut from the origin view to the destination view. |
| **Skyline hop** | A `sin($PI * u)` climb over the rooftops and descent into the destination block. |
| **Street drive** | A steady, fast-forward drive with the camera looking ahead along the road. |
| **Speed ramp** | Slower through sharp turns and near landmarks, faster on straightaways, then a brief destination orbit. |

## Run

After `pnpm install --frozen-lockfile`, run this command from the repo root and open the printed URL in a WebGL-capable browser:

```sh
node packages/sf-scenes/scenes/sf-route-tween/serve.mjs
```

Set `PORT=4318` for a fixed port. Pick an origin, destination, and camera mode, then choose **Play transfer**. The playback slider seeks within a hop or drive; **Overview** returns to the city view. Street modes try the public OSRM driving service and show the route source in the minimap. Append `?offline=1` to skip OSRM entirely; failed or timed-out requests also fall back locally.

## How it works

- The local route planner runs distance-weighted shortest paths over DataSF centerline junction IDs and honors one-way directions. It snaps access points to nearby drivable junctions. This is a camera demo, not navigation: local paths do not model turn restrictions, closures, or lane-level detail.
- The browser supplies the draped route as a Spec 2 polyline and feeds normalized distance to `/ch/progress`. `cameraProgress` samples the street camera position by distance. The viewer uses the evaluated `ref` look-ahead target for orientation because Spec 2 does not allow `camera follow` and `lookat` on the same camera. The skyline camera uses Spec 2 expressions and `lookat` directly.
- The speed ramp integrates time along the rail with lower speed near sharp bends, nearby landmarks, and endpoints. The arrival orbit blends continuously from the final street pose.
- `map.json` is a bounded, projected snapshot of DataSF street centerlines, DataSF building footprints, and Mapzen Terrarium elevation. The viewer reuses the starter’s procedural landmark models. To refresh the extract intentionally, run `node packages/sf-scenes/scenes/sf-route-tween/refresh-map.mjs`; regular builds, tests and offline playback do not contact those services.

## Verify

```sh
pnpm --filter @sf-starter/scenes exec node --test test/sf-route-tween.test.mjs
pnpm build
pnpm check
pnpm test
```
