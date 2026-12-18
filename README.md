<p align="center">
  <a href="https://github.com/san-francisco-data/license"><img height="20" src="https://img.shields.io/badge/license-SF-blue.svg" alt="The San Francisco License" /></a>
</p>

# 3D San Francisco

Our goal is to give you one place to find the open data, APIs, and starter kits you need to build things for San Francisco. This repository is the 3D part of that effort: open-source city scenes, reusable DataSF loaders, and procedural models. The same data can power other projects, and future examples could include databases and servers.

## Find data and examples

Start with the [DataSF catalog](https://data.sf.gov/) to find datasets and their API endpoints. The [data-loading walkthrough](docs/sf-city.md#public-sf-sources) has sample queries, field mappings, and tips for fetching just the area you need.

| If you're building… | Start with these data sources | See how they're used |
| --- | --- | --- |
| A neighborhood map | [Building Footprints](https://data.sf.gov/d/ynuv-fyni), [Streets](https://data.sf.gov/d/3psu-pn9h), [Analysis Neighborhoods](https://data.sf.gov/d/j2bu-swwd), and [Terrarium elevation tiles](https://registry.opendata.aws/terrain-tiles/) | [Build a live San Francisco scene](docs/sf-city.md) to combine footprints, boundaries, and terrain. |
| A parks or trees map | [Street Tree Inventory](https://data.sf.gov/d/tkzw-k3nq), [Urban Tree Canopy](https://data.sf.gov/d/ni2e-vpbg), and [Recreation and Parks Properties](https://data.sf.gov/d/gtr9-ntp6) | [Street tree canopy](#street-tree-canopy-alamo-square-and-the-lower-haight) maps individual trees; [Prop K park shadows](#prop-k-park-shadows) uses park boundaries to show how shadows move. |
| A planning or housing tool | [Zoning Districts](https://data.sf.gov/d/3i4a-hu95), [Height and Bulk Districts](https://data.sf.gov/d/h9wh-cg3m), [Building Permits](https://data.sf.gov/d/p4e4-a5a7), and [Affordable Housing Pipeline](https://data.sf.gov/d/aaxw-2cb8) | [Downtown Zoning](#downtown-zoning) compares building heights with zoning limits; [Housing permits and the affordable housing pipeline](#housing-permits-and-the-affordable-housing-pipeline) maps projects by status. |
| A civic activity dashboard | [311 Cases](https://data.sf.gov/d/vw6y-z8j6), [Development Pipeline](https://data.sf.gov/d/6jgi-cpb4), [Fire/EMS Calls](https://data.sf.gov/d/nuek-vuh3), and [SFPD Incident Reports](https://data.sf.gov/d/wg3w-h783) | [Civic Pulse](#civic-pulse-development-and-311-in-soma) shows development and service requests together; [SF Public Safety Pulse](#sf-public-safety-pulse) counts distinct calls and incidents by intersection. |
| A mobility map | [MTA Bike Network](https://data.sf.gov/d/ygmz-vaxd), [Bay Wheels station feeds](https://gbfs.lyft.com/gbfs/2.3/bay/gbfs.json), [BART GTFS](https://www.bart.gov/schedules/developers/gtfs), and [BART GTFS-Realtime](https://www.bart.gov/schedules/developers/gtfs-realtime) | [Bay Wheels](#bay-wheels-bikeshare-pulse) combines bike lanes with station availability; [BART](#bart-market-street-and-the-transbay-tube) plots estimated train positions along published routes. |
| A neighborhood business map | [Health Inspection Scores archive](https://data.sf.gov/d/pyih-qa8i), [current inspections](https://data.sf.gov/d/tvy3-wexg), and [Registered Business Locations](https://data.sf.gov/d/g8m3-pdis) | [Valencia Street](#valencia-street-food-inspections-and-business-activity) shows how to map inspection records alongside local businesses. |
| A coastal risk visualization | [100-Year Storm + 66 inches of Sea Level Rise](https://data.sf.gov/d/6ann-usi8) | The [Hunters Point Shipyard scene recipe](packages/sf-scenes/districts/bayview-hunters-point.fbp.json) maps the published flood zones. |

See [Attribution](ATTRIBUTION.md) for more sources and their terms.

## Scene gallery

<table>
  <tr>
    <td align="center" width="33%">
      <a href="#downtown-skyline-and-bay-bridge"><img src="https://raw.githubusercontent.com/san-francisco-data/assets/main/renders/sf-skyline-sunset.jpg" alt="Downtown San Francisco skyline at sunset" width="280" /></a><br />
      <sub>Downtown Skyline</sub>
    </td>
    <td align="center" width="33%">
      <a href="#downtown-skyline-and-bay-bridge"><img src="https://raw.githubusercontent.com/san-francisco-data/assets/main/renders/bay-bridge-sunset.jpg" alt="Bay Bridge sunset view toward downtown San Francisco" width="280" /></a><br />
      <sub>Bay Bridge Sunset</sub>
    </td>
    <td align="center" width="33%">
      <a href="#ferry-building-and-coit-tower"><img src="https://raw.githubusercontent.com/san-francisco-data/assets/main/renders/ferry-building.jpg" alt="Ferry Building and Embarcadero" width="280" /></a><br />
      <sub>Ferry Building</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="33%">
      <a href="#grace-cathedral"><img src="https://raw.githubusercontent.com/san-francisco-data/assets/main/renders/grace-cathedral.jpg" alt="Grace Cathedral on Nob Hill" width="280" /></a><br />
      <sub>Grace Cathedral</sub>
    </td>
    <td align="center" width="33%">
      <a href="#ferry-building-and-coit-tower"><img src="https://raw.githubusercontent.com/san-francisco-data/assets/main/renders/coit-tower.jpg" alt="Coit Tower on Telegraph Hill" width="280" /></a><br />
      <sub>Coit Tower</sub>
    </td>
    <td align="center" width="33%">
      <a href="#golden-gate-park"><img src="https://raw.githubusercontent.com/san-francisco-data/assets/main/renders/golden-gate-park.jpg" alt="Golden Gate Park aerial view" width="280" /></a><br />
      <sub>Golden Gate Park</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="33%">
      <a href="#sf-public-safety-pulse"><img src="https://raw.githubusercontent.com/san-francisco-data/assets/main/renders/sf-public-safety-pulse.jpg" alt="A 3D view of SoMa with coral Fire/EMS columns and cyan SFPD diamonds" width="280" /></a><br />
      <sub>SF Public Safety Pulse</sub>
    </td>
    <td align="center" width="33%">
      <a href="#downtown-zoning"><img src="https://raw.githubusercontent.com/san-francisco-data/assets/main/renders/downtown-zoning.jpg" alt="Downtown zoning districts and translucent height envelopes" width="280" /></a><br />
      <sub>Downtown Zoning</sub>
    </td>
    <td align="center" width="33%">
      <a href="#civic-pulse-development-and-311-in-soma"><img src="https://raw.githubusercontent.com/san-francisco-data/assets/main/renders/civic-pulse-overview-and-zoom.jpg" alt="Overview and low-angle views of SoMa showing development projects and 311 cases" width="280" /></a><br />
      <sub>Civic Pulse</sub>
    </td>
  </tr>
</table>

## Scene units and axes

**1 scene unit = 1 meter, not 1 inch.** Footprint dimensions, building heights, and camera positions use meters. In [drawing mode](#section-cut-architectural-drawing-mode), `--cut 12` sets a horizontal section plane at scene `Y = 12` meters.

Scenes are right-handed and Y-up: **+X is east, +Y is up, and −Z is north** (+Z is south). For mapped scenes, each district's config sets a WGS84 `origin` as `[longitude, latitude]` in degrees (see [Alamo Square](packages/sf-scenes/districts/alamo-square.json)). The [local projection](packages/sf-scenes/src/geometry.mjs) projects WGS84 coordinates onto the tangent plane at that origin and maps `[east, north]` to scene `[X, Z] = [east, −north]` in meters. The [district terrain loader](packages/sf-scenes/src/dem.mjs) uses the Terrarium elevation sampled at the origin as its vertical reference, so `Y = 0` is not necessarily sea level.

DataSF [building footprint heights](packages/sf-scenes/src/sources.mjs) (`hgt_median_m`) are already in meters. Inputs in feet, such as [zoning height limits](packages/sf-zoning/src/index.mjs), are multiplied by `0.3048`; [coastal flood presets](packages/sf-scenes/src/flood/scenarios.mjs) multiply inches by `0.0254` before placing water in the scene.

## Getting started

Follow [Build a live San Francisco scene](docs/sf-city.md) for a walkthrough of
loading terrain and city data, previewing it in Three.js, and rendering it in
Blender. The starter uses [Constructive3D](https://github.com/constructive-io/constructive-3d)
to turn that data into scenes; you can also use the data sources independently.

Use Node.js 22 and pnpm (see `packageManager` in `package.json`).

```sh
git clone https://github.com/san-francisco-data/sf-3d.git
cd sf-3d
pnpm install --frozen-lockfile
pnpm scene --list
pnpm scene alamo-square --flat
pnpm run view dist/alamo-square.c3d
pnpm scene sf-neighborhoods --flat
pnpm scene twin-peaks
pnpm render dist/twin-peaks.c3d --frames 0-0 --out dist/twin-peaks-render
```

Outputs are in `packages/sf-scenes/dist/` (ignored by Git). Use `pnpm run view` for streamed DataSF layers: `geo:tileSource` queries bounded cells selected by the camera, so moving the camera changes what is fetched. Recipes that bake DataSF layers instead fetch during `pnpm scene`. The render command is for static geometry and needs Chrome or Chromium. Copy `dist/materials/` and `dist/tile-builders.mjs` alongside generated scenes if you move them. `--flat` skips elevation, `--offline` skips all network sources and removes live bindings, and `--terraform` applies the illustrative terrain edits declared in recipes like Twin Peaks.

| Scene or group | What it demonstrates |
| --- | --- |
| `alamo-square`, `alamo-square-street`, `alamo-square-hf0` | Footprints, Victorian façades, street trees, parcels, parks, and local cameras |
| `alamo-square-ps2`, `alamo-square-ps2-wide` | Cartoon sunset picnic and wide park views of the Painted Ladies |
| `sf-neighborhoods` | Analysis Neighborhood fills, styled regions, and shared outlines |
| `twin-peaks`, `golden-gate-park` | Terrain and optional edits; park/roads/trees/water/footprints overlays in the park |
| `treasure-island`, `treasure-island-close` | Shoreline-masked terrain, streets, buildings, and bridge approaches |
| `civic-center`, `civic-center-regular` | City Hall, Civic Center Plaza, Fulton Mall and UN Plaza in high detail, with a regular tier of surrounding blocks, sidewalks, Market/Polk green bike lanes, street trees and Path of Gold lamps |
| `civic-pulse` | SoMa development pipeline projects and recent 311 cases over real buildings and terrain |
| `sf-311-pulse` | Live 311 case clusters by category and open age across the Mission, Tenderloin, and SoMa |
| `bay-wheels`, `bay-wheels-embarcadero`, `bay-wheels-soma` | Live Bay Wheels GBFS 2.3 bikeshare availability (classic bikes, pulsing e-bike stacks, open dock crowns, and empty/full alerts) with SFMTA green bikeways over Downtown, SoMa, and the Embarcadero ([guide](.agents/skills/sf-bay-wheels/SKILL.md)) |
| `sf-permits-housing`, `sf-permits-housing-soma`, `sf-permits-housing-mission`, `sf-permits-housing-hero`, `sf-permits-housing-waterfront` | Housing permits and the affordable housing pipeline above real footprints and terrain, with five views from the Mission to downtown |
| `sf-public-safety-pulse` | Fire/EMS calls and SFPD incident reports as pulsing intersection counts over SoMa |
| `corridor-health`, `corridor-health-corridor` | Aerial and low-oblique views of Valencia Street: historical food inspections and registered business activity over real buildings and terrain |
| `street-tree-canopy` | Street tree species around Alamo Square and the Lower Haight, with SF Find neighborhood guides over real footprints and terrain |
| `ferry-building`, `telegraph-hill` | Ferry Building and Coit Tower with live building footprints |
| `embarcadero`, `market-street` | Embarcadero and Harry Bridges Plazas with palm trees, plus the Market Street corridor from the waterfront to Castro |
| `bart-market-street` | Animated BART departure estimates from Civic Center down Market Street and through the Transbay Tube to West Oakland |
| `frontier-tower` | An eight-second blue-hour drive up Sixth Street toward the proposed neon City of Awe sign on Frontier Tower |
| `frontier-tower-helicopter`, `frontier-tower-street-hero`, `frontier-tower-rooftop-rise` | A helicopter orbit over Sixth and Market, a low street-level glide, and a rise above the tower roof |
| `frontier-tower-drive-through` | An 18-second night drive up Sixth, across Market, and onto Taylor with a look back at Frontier Tower |
| `caltrain-pennsylvania` | Caltrain tracks, I-280 overpass, and the Pennsylvania Railroad Garden |
| `nob-hill-grace-cathedral` | Grace Cathedral and its rose window, Huntington Park, and the Fairmont |
| `potrero-hill` | Hill and waterfront terrain, streets, parks, buildings, and the Power Station stack |
| `bayview-hunters-point`, `bayview-hunters-point-baseline`, `bayview-hunters-point-terrain-108`, `bayview-hunters-point-storm-42`, `bayview-hunters-point-slr-66`, `bayview-hunters-point-extreme-144`, `bayview-hunters-point-treatment-plant`, `bayview-hunters-point-seawall`, `bayview-hunters-point-seawall-corridor`, `bayview-hunters-point-shipyard`, `bayview-hunters-point-shipyard-baseline`, `bayview-hunters-point-shipyard-terrain`, `bayview-hunters-point-shipyard-seawall`, `bayview-hunters-point-shipyard-42`, `bayview-hunters-point-shipyard-66`, `bayview-hunters-point-shipyard-144`, `bayview-hunters-point-shipyard-waterfront`, `bayview-hunters-point-shipyard-waterfront-baseline`, `bayview-hunters-point-shipyard-waterfront-42`, `bayview-hunters-point-shipyard-waterfront-66`, `bayview-hunters-point-shipyard-waterfront-144`, `bayview-hunters-point-shipyard-waterfront-seawall`, `bayview-hunters-point-shipyard-parcel-b`, `bayview-hunters-point-shipyard-parcel-b-baseline`, `bayview-hunters-point-shipyard-parcel-b-42`, `bayview-hunters-point-shipyard-parcel-b-66`, `bayview-hunters-point-shipyard-crane`, `bayview-hunters-point-shipyard-drydock-4`, `bayview-hunters-point-shipyard-building-101`, `bayview-hunters-point-shipyard-building-115`, `bayview-hunters-point-shipyard-wharf` | Example coastal flood & sea-level testing use case covering Bayview Hunters Point and the full Hunters Point Naval Shipyard (the 1947 Regunning gantry crane on the Gun Mole Pier, Drydocks 2–4 at their surveyed sizes with Drydock 4's 40 ft gauge portal-crane tracks and portal cranes, moored ships & tugboats, footprint-accurate Navy Buildings 101, 115, 140, 204, 205, 207, 211, 231, 253 and 281 with Shipyard-derived textures, Parcels A–G outlines & per-parcel flood impact, Southeast Treatment Plant & sewer pump stations), with reusable depth-banded surge/seawall/parcel/shipyard modules, with-buildings and terrain-only views, dry baseline (+0") through 42"/66"/108"/144" gradual flood progression, unbuilt vs built seawall scenarios, low-oblique waterfront hero angles, and close-ups of the crane, Drydock 4, Building 101 and the Wharf District shops (build with `--bake-live` to include the surrounding DataSF footprints in renders) |
| `downtown-zoning`, `downtown-zoning-limits`, `downtown-zoning-districts`, `downtown-zoning-headroom`, `downtown-zoning-transbay`, `downtown-zoning-hub` | Live SF Planning zoning districts in LBCS colours, height and bulk limits as translucent envelopes over terrain, and building roofs coloured by headroom under the mapped limit, across downtown, SoMa, Transbay and the Hub ([guide](.agents/skills/sf-zoning-envelope/SKILL.md)) |
| `embarcadero-flood-sim`, `mission-creek-flood-sim`, `marina-flood-sim` | Animated 3D coastal flood and sea-level rise simulations driven by channels (`ch:ramp`, `ch:lag`, `ch:spring`, `expr`, `ref`, `lookat`) over real Terrarium DEM terrain and elevation-classified DataSF building footprints ([Embarcadero guide](.agents/skills/embarcadero-flood-sim/SKILL.md), [Mission Creek & Marina guide](.agents/skills/mission-creek-marina-flood-sim/SKILL.md)) |
| `prop-k-park-shadows`, `prop-k-park-shadows-summer`, `prop-k-park-shadows-fall`, `prop-k-park-shadows-winter` | [Prop K park shadows](#prop-k-park-shadows): seasonal daylight sweeps over Union Square, Yerba Buena Gardens and Salesforce Park using LiDAR-height building footprints |
| `sf-seismic-liquefaction` | CGS liquefaction zones draped over Marina and Cow Hollow terrain, with building footprints coloured by DataSF soft-story retrofit status ([guide](.agents/skills/sf-seismic-liquefaction/SKILL.md)) |
| `sutro-tower` | Procedural Sutro Tower with three tapered legs, braced decks and antennas on local terrain with live street context |
| `bay-bridge`, `bay-bridge-sunset` | Procedural bridge geometry with daytime and winter sunset views; the sunset view frames the westbound skyline with custom FiDi landmarks (Salesforce Tower, Transamerica Pyramid, 181 Fremont, 555 California, 345 California, One Rincon Hill) |
| `bay-bridge-cable-wave` | Standalone dusk study of the western crossing: one channel sends a wave of light along the vertical suspension hangers |
| [`sf-route-tween`](packages/sf-scenes/scenes/sf-route-tween/) | Standalone SF Route Lab: teleport, hop above the skyline, or fast-forward through real streets between downtown landmarks |
| `golden-gate-bridge` | Procedural bridge with stepped Art Deco towers, public elevation for the approaches, and a 12-second top-down flyover in the same scene |
| `golden-hour`, `golden-hour-gate`, `golden-hour-headlands`, `golden-hour-bay`, `golden-hour-ocean-beach` | A late-July evening with Karl the Fog: a physically based sky written as an HDR environment, a fog bank shaped by how easily ocean air reaches each point, and views of the bridge towers standing out of the fog, the Gate from Battery Spencer, the bay at six and Ocean Beach at sunset |
| `sf-explore` | The whole city to fly over through Fly for Fog's renderer, with 19 places at their own hours; open with `pnpm run view dist/sf-explore.c3d --explore` |
| `architecture-terrain`, `city-builder`, `city-builder-architectural` | Synthetic terrain, five attribute-driven window profiles, draped double yellow road paint and a terrain apron |
| `character-lineup`, `character-lineup-closeup`, `character-lineup-rear` | Reusable early-2000s PS2-style low-poly character templates, variations, and showcase lineup |
| `vehicle-lineup`, `vehicle-lineup-closeup`, `vehicle-lineup-rear` | Reusable PS2-era low-poly vehicles (convertible, lowrider, sedan, muscle car, DeLorean DMC-12, taxi, van, motorcycle, high-roof cargo van) and showcase lineup |
| `vehicle-lineup-robotaxis` | Waymo I-Pace, Zoox-style shuttle, and Cruise-style electric hatchback with three faceted sensor rigs |
| `vehicle-lineup-waymo-front`, `vehicle-lineup-waymo-side`, `vehicle-lineup-waymo-rear`, `vehicle-lineup-waymo-top` | I-Pace design views with the cream paint, geometric W decals, and roof lidar |
| `vehicle-lineup-delorean-front`, `vehicle-lineup-delorean-side`, `vehicle-lineup-delorean-rear` | DMC-12 design views with stainless-steel tones, gullwing door seams, turbine wheels, and rear louvers |

### Downtown Skyline and Bay Bridge

<table>
  <tr>
    <td><img src="https://raw.githubusercontent.com/san-francisco-data/assets/main/renders/sf-skyline-sunset.jpg" alt="Downtown skyline at sunset" width="420" /></td>
    <td><img src="https://raw.githubusercontent.com/san-francisco-data/assets/main/renders/bay-bridge-sunset.jpg" alt="Bay Bridge sunset view toward downtown" width="420" /></td>
  </tr>
</table>

**Source:** [Scene graph](packages/sf-scenes/districts/bay-bridge-sunset.fbp.json)

**Data:** [Building Footprints](https://data.sf.gov/d/ynuv-fyni), [Terrarium elevation tiles](https://registry.opendata.aws/terrain-tiles/)

```sh
pnpm scene bay-bridge-sunset
pnpm run view dist/bay-bridge-sunset.c3d
```

The sunset view combines a procedural bridge and landmark models with mapped footprints.

### Ferry Building and Coit Tower

<table>
  <tr>
    <td><img src="https://raw.githubusercontent.com/san-francisco-data/assets/main/renders/ferry-building.jpg" alt="Ferry Building and Embarcadero" width="420" /></td>
    <td><img src="https://raw.githubusercontent.com/san-francisco-data/assets/main/renders/coit-tower.jpg" alt="Coit Tower on Telegraph Hill" width="420" /></td>
  </tr>
</table>

**Source:** [Ferry Building scene graph](packages/sf-scenes/districts/ferry-building.fbp.json) and [Coit Tower scene graph](packages/sf-scenes/districts/telegraph-hill.fbp.json)

**Data:** [Building Footprints](https://data.sf.gov/d/ynuv-fyni), [Terrarium elevation tiles](https://registry.opendata.aws/terrain-tiles/) (Coit Tower)

```sh
pnpm scene ferry-building telegraph-hill
pnpm run view dist/ferry-building.c3d
pnpm run view dist/telegraph-hill.c3d
```

### Grace Cathedral

![Grace Cathedral on Nob Hill](https://raw.githubusercontent.com/san-francisco-data/assets/main/renders/grace-cathedral.jpg)

**Source:** [Scene builder](packages/sf-scenes/src/nob-hill.mjs)

**Data:** [Building Footprints](https://data.sf.gov/d/ynuv-fyni), [Recreation and Parks Properties](https://data.sf.gov/d/gtr9-ntp6), [Street Centerlines](https://data.sf.gov/d/3psu-pn9h), [Terrarium elevation tiles](https://registry.opendata.aws/terrain-tiles/)

```sh
pnpm scene nob-hill-grace-cathedral
pnpm run view dist/nob-hill-grace-cathedral.c3d
```

The scene shows the cathedral and its rose window alongside Huntington Park and the Fairmont.

### Golden Gate Park

![Golden Gate Park aerial view](https://raw.githubusercontent.com/san-francisco-data/assets/main/renders/golden-gate-park.jpg)

**Source:** [Scene graph](packages/sf-scenes/districts/golden-gate-park.fbp.json)

**Data:** [Recreation and Parks Properties](https://data.sf.gov/d/gtr9-ntp6), [Urban Tree Canopy](https://data.sf.gov/d/ni2e-vpbg), [Water Bodies](https://data.sf.gov/d/xgse-mjer), [Street Tree Inventory](https://data.sf.gov/d/tkzw-k3nq), [Building Footprints](https://data.sf.gov/d/ynuv-fyni), [Street Centerlines](https://data.sf.gov/d/3psu-pn9h), [Terrarium elevation tiles](https://registry.opendata.aws/terrain-tiles/)

```sh
pnpm scene golden-gate-park
pnpm run view dist/golden-gate-park.c3d
```

### Street tree canopy: Alamo Square and the Lower Haight

<table>
  <tr>
    <td align="center" width="33%">
      <a href="https://raw.githubusercontent.com/san-francisco-data/assets/main/renders/street-tree-canopy.jpg"><img src="https://raw.githubusercontent.com/san-francisco-data/assets/main/renders/street-tree-canopy.jpg" alt="Street tree canopy around Alamo Square and the Lower Haight" width="280" /></a><br />
      <sub>Neighborhood Overview</sub>
    </td>
    <td align="center" width="33%">
      <a href="https://raw.githubusercontent.com/san-francisco-data/assets/main/renders/street-tree-canopy-close.jpg"><img src="https://raw.githubusercontent.com/san-francisco-data/assets/main/renders/street-tree-canopy-close.jpg" alt="Close-up of low-poly tree crowns and terrain at Alamo Square" width="280" /></a><br />
      <sub>Canopy Close-Up</sub>
    </td>
    <td align="center" width="33%">&nbsp;</td>
  </tr>
</table>

**Source:** [Scene configuration](packages/sf-scenes/districts/street-tree-canopy.json) and [tree and neighborhood builders](packages/sf-scenes/src/street-tree-canopy.mjs)

**Data:** [Street Tree Inventory](https://data.sf.gov/d/tkzw-k3nq), [SF Find Neighborhoods](https://data.sf.gov/d/gfpk-269f), [Recreation and Parks Properties](https://data.sf.gov/d/gtr9-ntp6), [Building Footprints](https://data.sf.gov/d/ynuv-fyni), [Street Centerlines](https://data.sf.gov/d/3psu-pn9h), [Terrarium elevation tiles](https://registry.opendata.aws/terrain-tiles/)

```sh
pnpm scene street-tree-canopy
pnpm run view dist/street-tree-canopy.c3d
pnpm render dist/street-tree-canopy.c3d --frames 0-0 --out dist/street-tree-canopy-render
pnpm render dist/street-tree-canopy.c3d --camera Canopy-Close --frames 0-0 --out dist/street-tree-canopy-close
```

Each build fetches up to 3,000 geocoded trees from the [DataSF Street Tree Inventory](https://data.sf.gov/d/tkzw-k3nq) in a fixed window (`-122.437, 37.773, -122.426, 37.781`, WGS84 west/south/east/north). Crown size is a procedural estimate based on diameter at breast height, falling back to planting-plot width or a default. This is an inventory visualization, not a survey of canopy coverage or tree height. `--offline` builds the base ground without network requests.

| Crown color | Species group and example |
| --- | --- |
| Teal | Myrtle family (Brisbane box, swamp myrtle) |
| Bright green | Fig family (banyan fig) |
| Yellow-green | Pittosporum family (Victorian box) |
| Gold | Plane family (London plane) |
| Coral | Rose family (ornamental cherry, evergreen pear) |
| Sky blue | Palms (Canary Island date palm) |
| Blue-green | Conifers (Monterey pine) |
| Olive / warm gray | Other identified species / unidentified trees |

Gold lines and labels mark approximate neighborhood boundaries from the [SF Find map](https://data.sf.gov/d/pty2-tcw4), queried through [its underlying geometry dataset](https://data.sf.gov/d/gfpk-269f). Published stills live in the [San Francisco Data Assets repository](https://github.com/san-francisco-data/assets/tree/main/renders).

### Downtown Zoning

<table>
  <tr>
    <td align="center" width="33%">
      <a href="https://raw.githubusercontent.com/san-francisco-data/assets/main/renders/downtown-zoning.jpg"><img src="https://raw.githubusercontent.com/san-francisco-data/assets/main/renders/downtown-zoning.jpg" alt="Downtown zoning districts and translucent height envelopes" width="280" /></a><br />
      <sub>Downtown Zoning</sub>
    </td>
    <td align="center" width="33%">
      <a href="https://raw.githubusercontent.com/san-francisco-data/assets/main/renders/downtown-zoning-closeup.jpg"><img src="https://raw.githubusercontent.com/san-francisco-data/assets/main/renders/downtown-zoning-closeup.jpg" alt="Close-up of height envelopes and color-coded buildings" width="280" /></a><br />
      <sub>Height Envelope Close-Up</sub>
    </td>
    <td align="center" width="33%">
      <a href="https://raw.githubusercontent.com/san-francisco-data/assets/main/renders/downtown-zoning-live-before-after.jpg"><img src="https://raw.githubusercontent.com/san-francisco-data/assets/main/renders/downtown-zoning-live-before-after.jpg" alt="Live zoning layers before and during a camera pan" width="280" /></a><br />
      <sub>Live Layers While Panning</sub>
    </td>
  </tr>
</table>

**Source:** [Scene graph](packages/sf-scenes/districts/downtown-zoning.fbp.json)

**Data:** [Zoning Districts](https://data.sf.gov/d/3i4a-hu95), [Height and Bulk Districts](https://data.sf.gov/d/h9wh-cg3m), [Building Footprints](https://data.sf.gov/d/ynuv-fyni), [Street Centerlines](https://data.sf.gov/d/3psu-pn9h), [Terrarium elevation tiles](https://registry.opendata.aws/terrain-tiles/)

```sh
pnpm scene downtown-zoning
pnpm run view dist/downtown-zoning.c3d
```

See the [zoning guide](.agents/skills/sf-zoning-envelope/SKILL.md) for how to interpret the layers.

### Seismic liquefaction and soft-story retrofits

<table>
  <tr>
    <td align="center" width="33%">
      <a href="https://raw.githubusercontent.com/san-francisco-data/assets/main/renders/sf-seismic-overview.jpg"><img src="https://raw.githubusercontent.com/san-francisco-data/assets/main/renders/sf-seismic-overview.jpg" alt="Oblique view of liquefaction zones and colored building footprints in the Marina and Cow Hollow" width="280" /></a><br />
      <sub>District overview</sub>
    </td>
    <td align="center" width="33%">
      <a href="https://raw.githubusercontent.com/san-francisco-data/assets/main/renders/sf-seismic-plan.jpg"><img src="https://raw.githubusercontent.com/san-francisco-data/assets/main/renders/sf-seismic-plan.jpg" alt="North-up view of the mapped liquefaction zones and retrofit status" width="280" /></a><br />
      <sub>North-up map</sub>
    </td>
    <td align="center" width="33%">
      <a href="https://raw.githubusercontent.com/san-francisco-data/assets/main/renders/sf-seismic-detail.jpg"><img src="https://raw.githubusercontent.com/san-francisco-data/assets/main/renders/sf-seismic-detail.jpg" alt="Low view of retrofitted and non-compliant buildings over the draped hazard layer" width="280" /></a><br />
      <sub>Marina detail</sub>
    </td>
  </tr>
</table>

```sh
pnpm run view sf-seismic-liquefaction
```

The named recipe fetches the Marina and Cow Hollow data when the viewer opens. To view an existing build or local edits instead, pass `dist/sf-seismic-liquefaction.c3d`. Amber terrain is a mapped CGS liquefaction zone. Teal buildings are marked work complete (Certificate of Final Completion issued), red are non-compliant, lavender are newly added, and pale yellow is an unrecognized or missing status. Gray buildings have no matching published record in the loaded area; gray does not mean safe or compliant. This is a planning map, not an earthquake simulation or a site-specific assessment.

Modified from California Geological Survey, Webservice of Official Map of Seismic Hazard Zones (2018).

### Civic Pulse: development and 311 in SoMa

[![Overview and low-angle views of SoMa showing development projects and 311 cases](https://raw.githubusercontent.com/san-francisco-data/assets/main/renders/civic-pulse-overview-and-zoom.jpg)](https://raw.githubusercontent.com/san-francisco-data/assets/main/renders/civic-pulse-overview-and-zoom.jpg)

**Source:** [Scene graph](packages/sf-scenes/districts/civic-pulse.fbp.json)

**Data:** [Development Pipeline](https://data.sf.gov/d/6jgi-cpb4), [311 Cases](https://data.sf.gov/d/vw6y-z8j6), [Building Footprints](https://data.sf.gov/d/ynuv-fyni), [Street Centerlines](https://data.sf.gov/d/3psu-pn9h), [Terrarium elevation tiles](https://registry.opendata.aws/terrain-tiles/)

```sh
pnpm scene civic-pulse
pnpm run view dist/civic-pulse.c3d
```

The PS2-style scene covers a fixed window of SoMa (WGS84 west/south/east/north: `-122.413, 37.777, -122.393, 37.791`). It fetches a fresh snapshot **each time you build**; the viewer does not poll. Rebuild to refresh the data, or use `--offline` for just the base ground without network requests.

| What you see | Source and meaning |
| --- | --- |
| Tall colored hexagonal columns | [DataSF Development Pipeline](https://data.sf.gov/d/6jgi-cpb4) (CC0, quarterly). Up to 80 geocoded projects with positive proposed housing units, largest first. Violet = filed, pink = approved, orange = building permit issued, yellow = construction, pale gray = other or unknown. Column height scales with the square root of proposed units; it does **not** represent a building's physical height or zoning limit. |
| Short cyan diamonds | [DataSF 311 Cases](https://data.sf.gov/d/vw6y-z8j6) (PDDL). Up to 60 of the latest geocoded service requests by report time in this window, regardless of whether they are open or closed. The dataset is published daily; markers do not show requests as they happen. |
| Gray buildings and streets | DataSF [Building Footprints](https://data.sf.gov/d/ynuv-fyni) and [Streets](https://data.sf.gov/d/3psu-pn9h) (PDDL). Footprints use reported heights where available and 12 m otherwise; streets use active centerlines. Ground elevation comes from [Terrarium](ATTRIBUTION.md). |

The point layers use bounded SODA GeoJSON queries. The demo is not a complete inventory: projects or cases without coordinates are omitted, and the caps prioritize large projects and recent reports.

### SF 311 Pulse

[![Overview of 311 case clusters across the Mission, Tenderloin, and SoMa](https://raw.githubusercontent.com/san-francisco-data/assets/main/renders/sf-311-pulse.jpg)](https://raw.githubusercontent.com/san-francisco-data/assets/main/renders/sf-311-pulse.jpg)

```sh
pnpm scene sf-311-pulse
pnpm run view dist/sf-311-pulse.c3d
```

The viewer fetches [DataSF 311 Cases](https://data.sf.gov/d/vw6y-z8j6) (PDDL) when it opens or moves into new map cells. Queries are limited to geocoded cases requested in the past seven days in the Mission, Tenderloin, and South of Market, up to 2,000 cases per visible cell. Neighborhood outlines come from [DataSF Analysis Neighborhoods](https://data.sf.gov/d/j2bu-swwd). Reload to refresh published data; the viewer does not poll.

Each marker represents a cluster in a 160 m grid, grouped by neighborhood, category, and open age. Wider markers indicate more cases. Cyan means street and sidewalk cleaning, violet graffiti, orange encampments, lime parking enforcement, and gray other cases. Short diamonds are closed cases; open cases pulse and use progressively taller hexagonal columns for ages under 24 hours, 1–3 days, and 3 days or more. The time of the newest request in each open cluster sets its phase in the eight-second loop. The clusters are approximate: they may split at tile edges, and neither the animation nor the height indicates severity, a new report, or an active response.

`--offline` shows three fictional example clusters on flat ground without network requests.

### Bay Wheels Bikeshare Pulse

<table>
  <tr>
    <td align="center" width="33%">
      <a href="https://raw.githubusercontent.com/san-francisco-data/assets/main/renders/bay-wheels.jpg"><img src="https://raw.githubusercontent.com/san-francisco-data/assets/main/renders/bay-wheels.jpg" alt="Bay Wheels bike and dock availability across downtown San Francisco" width="280" /></a><br />
      <sub>Downtown Overview</sub>
    </td>
    <td align="center" width="33%">
      <a href="https://raw.githubusercontent.com/san-francisco-data/assets/main/renders/bay-wheels-embarcadero.jpg"><img src="https://raw.githubusercontent.com/san-francisco-data/assets/main/renders/bay-wheels-embarcadero.jpg" alt="Bay Wheels stations and bikeways along the Embarcadero" width="280" /></a><br />
      <sub>Embarcadero</sub>
    </td>
    <td align="center" width="33%">
      <a href="https://raw.githubusercontent.com/san-francisco-data/assets/main/renders/bay-wheels-soma.jpg"><img src="https://raw.githubusercontent.com/san-francisco-data/assets/main/renders/bay-wheels-soma.jpg" alt="Bay Wheels stations around SoMa and the Caltrain hub" width="280" /></a><br />
      <sub>SoMa and Caltrain</sub>
    </td>
  </tr>
</table>

**Source:** [Scene graph](packages/sf-scenes/districts/bay-wheels.fbp.json)

**Data:** [Bay Wheels GBFS 2.3](https://gbfs.lyft.com/gbfs/2.3/bay/gbfs.json), [MTA Bike Network Linear Features](https://data.sf.gov/d/ygmz-vaxd), [Building Footprints](https://data.sf.gov/d/ynuv-fyni), [Street Centerlines](https://data.sf.gov/d/3psu-pn9h), [Terrarium elevation tiles](https://registry.opendata.aws/terrain-tiles/)

```sh
pnpm scene bay-wheels
pnpm run view dist/bay-wheels.c3d
```

The PS2-style scene family (`bay-wheels`, `bay-wheels-embarcadero`, `bay-wheels-soma`) covers Downtown, SoMa, Mission Bay, and the Embarcadero (`-122.422, 37.768, -122.386, 37.798`). It fetches live Bay Wheels [GBFS 2.3](https://gbfs.lyft.com/gbfs/2.3/bay/gbfs.json) `station_information` and `station_status` feeds alongside DataSF buildings, streets, and green bikeways **each time you build**; rebuild to refresh the live snapshot, or use `--offline` for the base ground with no network calls. See the [Bay Wheels guide](.agents/skills/sf-bay-wheels/SKILL.md) for render commands and package structure.

| What you see | Source and meaning |
| --- | --- |
| Electric cyan lower column | Available classic bikes (`classicAvailable`) from Bay Wheels GBFS 2.3 `station_status`. |
| Pulsing magenta upper stack | Available e-bikes (`ebikesAvailable`), driven by `expr` emissive pulse channels. |
| Translucent silver crown | Remaining open docks (`docksAvailable`) stacked above available bikes. |
| Pulsing violet cap / coral diamond / slate stub | Full dock (0 open docks), empty station (0 bikes), or offline/not-renting station. |
| Emerald street ribbons | [DataSF MTA Bike Network Linear Features](https://data.sf.gov/d/ygmz-vaxd) (`surface_tr` green paint). |
| Slate buildings and streets | DataSF [Building Footprints](https://data.sf.gov/d/ynuv-fyni) and [Streets](https://data.sf.gov/d/3psu-pn9h) on [Terrarium](ATTRIBUTION.md) elevation. |

### BART: Market Street and the Transbay Tube

<table>
  <tr>
    <td align="center" width="33%">
      <a href="https://raw.githubusercontent.com/san-francisco-data/assets/main/renders/bart-transbay.jpg"><img src="https://raw.githubusercontent.com/san-francisco-data/assets/main/renders/bart-transbay.jpg" alt="BART route across San Francisco Bay from Civic Center to West Oakland" width="280" /></a><br />
      <sub>Transbay Overview</sub>
    </td>
    <td align="center" width="33%">
      <a href="https://raw.githubusercontent.com/san-francisco-data/assets/main/renders/bart-market-street.jpg"><img src="https://raw.githubusercontent.com/san-francisco-data/assets/main/renders/bart-market-street.jpg" alt="BART trains and stations along Market Street" width="280" /></a><br />
      <sub>Market Street</sub>
    </td>
    <td align="center" width="33%">
      <a href="https://raw.githubusercontent.com/san-francisco-data/assets/main/renders/bart-tube.jpg"><img src="https://raw.githubusercontent.com/san-francisco-data/assets/main/renders/bart-tube.jpg" alt="Train estimates along the Transbay Tube alignment" width="280" /></a><br />
      <sub>Transbay Tube</sub>
    </td>
  </tr>
</table>

```sh
pnpm scene bart-market-street
pnpm run view dist/bart-market-street.c3d
pnpm render dist/bart-market-street.c3d --frames 0-1800:900 --out dist/bart-frames
```

Press **Space** in the viewer to play. The train models carry BART line colors. Gold markers identify Civic Center, Powell, Montgomery, Embarcadero and West Oakland, and small mint markers sit at mapped entrances. The first four stations are shared with Muni Metro; the scene shows **BART trains only**. The turquoise rails and trains are raised and widened for readability; they trace BART's published horizontal alignment, not engineering depths or exact track separation.

Each build downloads BART's public [GTFS schedule and shapes](https://www.bart.gov/schedules/developers/gtfs) and [GTFS-Realtime trip updates](https://api.bart.gov/gtfsrt/tripupdate.aspx), with no API key. Frame zero is the feed timestamp. During the next three minutes, trains move along their trip's published shape from predicted departure to predicted arrival. If a past departure has dropped out of the feed, the scene estimates it from the next predicted arrival and the scheduled travel time. These are interpolated estimates, **not GPS positions**. Rebuild to refresh; the viewer does not poll. Stale or unavailable trip updates leave tracks and stations visible, and `--offline` skips all network requests.

The flat basemap uses generalized U.S. Census shoreline and bounded DataSF building footprints with compressed heights. The `Transbay`, `Market`, and `Tube` cameras can also be selected with `pnpm render ... --camera <name>`.

### Housing permits and the affordable housing pipeline

<table>
  <tr>
    <td align="center" width="33%">
      <a href="https://raw.githubusercontent.com/san-francisco-data/assets/main/renders/sf-permits-housing-overview.png"><img src="https://raw.githubusercontent.com/san-francisco-data/assets/main/renders/sf-permits-housing-overview.png" alt="Housing permit and affordable housing pipeline markers across central San Francisco" width="280" /></a><br />
      <sub>Central SF Overview</sub>
    </td>
    <td align="center" width="33%">
      <a href="https://raw.githubusercontent.com/san-francisco-data/assets/main/renders/sf-permits-housing-soma.png"><img src="https://raw.githubusercontent.com/san-francisco-data/assets/main/renders/sf-permits-housing-soma.png" alt="Housing permit and affordable housing pipeline markers in SoMa" width="280" /></a><br />
      <sub>SoMa</sub>
    </td>
    <td align="center" width="33%">
      <a href="https://raw.githubusercontent.com/san-francisco-data/assets/main/renders/sf-permits-housing-mission.png"><img src="https://raw.githubusercontent.com/san-francisco-data/assets/main/renders/sf-permits-housing-mission.png" alt="Housing permit and affordable housing pipeline markers in the Mission" width="280" /></a><br />
      <sub>Mission</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="33%">
      <a href="https://raw.githubusercontent.com/san-francisco-data/assets/main/renders/sf-permits-housing-hero.png"><img src="https://raw.githubusercontent.com/san-francisco-data/assets/main/renders/sf-permits-housing-hero.png" alt="Housing markers in the view from SoMa toward downtown" width="280" /></a><br />
      <sub>Toward Downtown</sub>
    </td>
    <td align="center" width="33%">
      <a href="https://raw.githubusercontent.com/san-francisco-data/assets/main/renders/sf-permits-housing-waterfront.png"><img src="https://raw.githubusercontent.com/san-francisco-data/assets/main/renders/sf-permits-housing-waterfront.png" alt="Housing markers along the corridor toward Mission Bay" width="280" /></a><br />
      <sub>Mission Bay Corridor</sub>
    </td>
    <td align="center" width="33%">&nbsp;</td>
  </tr>
</table>

**Source:** [Scene graph](packages/sf-scenes/districts/sf-permits-housing.fbp.json)

**Data:** [Building Permits](https://data.sf.gov/d/p4e4-a5a7), [MOHCD Affordable Housing Pipeline](https://data.sf.gov/d/aaxw-2cb8), [Building Footprints](https://data.sf.gov/d/ynuv-fyni), [Street Centerlines](https://data.sf.gov/d/3psu-pn9h), [Terrarium elevation tiles](https://registry.opendata.aws/terrain-tiles/)

```sh
pnpm scene sf-permits-housing sf-permits-housing-soma sf-permits-housing-mission sf-permits-housing-hero sf-permits-housing-waterfront
pnpm run view dist/sf-permits-housing.c3d
```

The five views share one FBP scene graph: central SF, SoMa, the Mission around Valencia and 16th, the downtown skyline from SoMa, and the corridor toward Mission Bay. The PS2 gradient backdrop sits behind a coarse elevation apron around the detailed district terrain. Build a fresh scene to fetch current DataSF records and elevation; the viewer does not poll. Use `--offline` to compile without fetching data.

| Marker | Meaning |
| --- | --- |
| Warm diamond column | [Building Permits](https://data.sf.gov/d/p4e4-a5a7) classified as new construction (including wood frame), filed since 2024, with at least three proposed net new units. Gold = filed or approved; orange = issued; coral = complete. The scene queries up to 160 primary-address rows with the largest proposed net gains first and keeps the first row per known block and lot. Missing existing unit counts are treated as zero for these construction types. Alteration and repair permits are excluded because they can repeat a project's unit count without adding homes. |
| Cool hexagonal column | [MOHCD Affordable Housing Pipeline](https://data.sf.gov/d/aaxw-2cb8), up to 80 geocoded records with positive MOHCD affordable units. Blue = pre-construction; teal = construction, including rehabilitation; gray-blue = other or unknown. |

Each layer uses a square-root scale based on its own unit measure. Markers sit on the mapped roof beneath the point or on the terrain where no footprint contains it. They are not building designs, physical heights, or a count of delivered housing. The layers can overlap and should not be added together.
### SF Public Safety Pulse

![Fire and EMS calls and SFPD incident counts over SoMa intersections](https://raw.githubusercontent.com/san-francisco-data/assets/main/renders/sf-public-safety-pulse.jpg)

**Source:** [Scene graph](packages/sf-scenes/districts/sf-public-safety-pulse.fbp.json)

**Data:** [Fire/EMS Calls](https://data.sf.gov/d/nuek-vuh3), [SFPD Incident Reports (2018+)](https://data.sf.gov/d/wg3w-h783), [Building Footprints](https://data.sf.gov/d/ynuv-fyni), [Street Centerlines](https://data.sf.gov/d/3psu-pn9h), [Terrarium elevation tiles](https://registry.opendata.aws/terrain-tiles/)

```sh
pnpm scene sf-public-safety-pulse
pnpm run view dist/sf-public-safety-pulse.c3d
```

| Marker | DataSF layer |
| --- | --- |
| Coral hexagon | [Fire/EMS Calls](https://data.sf.gov/d/nuek-vuh3), counted once per call rather than per responding unit |
| Cyan diamond | [SFPD Incident Reports (2018+)](https://data.sf.gov/d/wg3w-h783), counted once per incident rather than per offense code |

Taller columns mean more distinct events at the same published intersection, not greater severity. Pulsing distinguishes the layers; it does not indicate an active response. The scene rebuilds from DataSF each time: each feed returns up to 360 of the latest geocoded rows from the previous seven days within the SoMa window (`-122.413, 37.777, -122.393, 37.791`), then rows are deduplicated. Locations are approximate, publication is delayed, and the view is not a complete count or a live dispatch monitor. Buildings, streets, terrain, and both public safety layers are fetched at build time; `--offline` skips those requests.
### Valencia Street: food inspections and business activity

<table>
  <tr>
    <td align="center" width="33%">
      <a href="https://raw.githubusercontent.com/san-francisco-data/assets/main/renders/corridor-health-aerial.jpg"><img src="https://raw.githubusercontent.com/san-francisco-data/assets/main/renders/corridor-health-aerial.jpg" alt="Aerial view of Valencia Street with food inspection and business activity markers" width="280" /></a><br />
      <sub>Valencia Street Aerial</sub>
    </td>
    <td align="center" width="33%">
      <a href="https://raw.githubusercontent.com/san-francisco-data/assets/main/renders/corridor-health-street.jpg"><img src="https://raw.githubusercontent.com/san-francisco-data/assets/main/renders/corridor-health-street.jpg" alt="Low-angle view of Valencia Street with food inspection and business activity markers" width="280" /></a><br />
      <sub>Valencia Street Low Angle</sub>
    </td>
    <td align="center" width="33%">&nbsp;</td>
  </tr>
</table>

**Source:** [Scene graph](packages/sf-scenes/districts/corridor-health.fbp.json)

**Data:** [Health Inspection Scores (2016–2019)](https://data.sf.gov/d/pyih-qa8i), [Registered Business Locations](https://data.sf.gov/d/g8m3-pdis), [Building Footprints](https://data.sf.gov/d/ynuv-fyni), [Street Centerlines](https://data.sf.gov/d/3psu-pn9h), [Terrarium elevation tiles](https://registry.opendata.aws/terrain-tiles/)

```sh
pnpm scene corridor-health corridor-health-corridor
pnpm run view dist/corridor-health.c3d
pnpm render dist/corridor-health.c3d --frames 0-0 --out dist/corridor-health-aerial
pnpm render dist/corridor-health-corridor.c3d --frames 0-0 --out dist/corridor-health-street
```

The scene spans roughly 16th to 24th Street in the Mission. Each build queries
[Health Inspection Scores (2016–2019)](https://data.sf.gov/d/pyih-qa8i) and
[Registered Business Locations](https://data.sf.gov/d/g8m3-pdis) for geocoded
records with Valencia Street addresses in the district's WGS84 bounds
(`-122.4234, 37.7524, -122.4192, 37.7656`) and bakes them over DataSF
footprints, active street centerlines and Terrarium elevation. The two feeds
are capped at 2,000 inspection rows and 2,500 business locations.
`--offline` substitutes a small fictional sample on flat ground, without city geometry.

| What you see | How to read it |
| --- | --- |
| Slender inspection beacons with hexagonal caps | Latest **scored inspection in the 2016–2019 archive** for each mapped establishment. Green = 90–100, yellow = 80–89, orange = 70–79, red = below 70. Higher score, taller beacon. Pink ring = a high-risk violation on that same inspection. These are **not current grades** or evidence that an establishment still operates. |
| Wide business vitality stacks | One stack per occupied 95 m north–south band, offset for visibility. Active location counts determine sector shares: pink = food and hospitality, cyan = retail, violet = arts and nightlife, blue = services, gray = other or unclassified. Sector uses the self-reported NAICS code; missing codes are not guessed. |

Registration status is measured against the feed's snapshot date. Stack height
scales with the square root of an illustrative count:
`max(0, active + opened in the last 365 days − closed in the last 365 days)`.
Recent openings are also part of the active count; administrative closures are
not active. Height does not measure revenue, foot traffic, or business performance.
The archive and the registrations are separate layers, not a matched list of businesses.

### Embarcadero flood and sea-level rise simulation

<table>
  <tr>
    <td align="center" width="33%">
      <a href="https://raw.githubusercontent.com/san-francisco-data/assets/main/renders/embarcadero-flood-baseline.jpg"><img src="https://raw.githubusercontent.com/san-francisco-data/assets/main/renders/embarcadero-flood-baseline.jpg" alt="Baseline tide at the Embarcadero and Ferry Building" width="280" /></a><br />
      <sub>Baseline (+0.95 m)</sub>
    </td>
    <td align="center" width="33%">
      <a href="https://raw.githubusercontent.com/san-francisco-data/assets/main/renders/embarcadero-flood-storm-surge.jpg"><img src="https://raw.githubusercontent.com/san-francisco-data/assets/main/renders/embarcadero-flood-storm-surge.jpg" alt="Storm-surge inundation along the Embarcadero" width="280" /></a><br />
      <sub>Storm Surge (+3.70 m)</sub>
    </td>
    <td align="center" width="33%">
      <a href="https://raw.githubusercontent.com/san-francisco-data/assets/main/renders/embarcadero-flood-extreme.jpg"><img src="https://raw.githubusercontent.com/san-francisco-data/assets/main/renders/embarcadero-flood-extreme.jpg" alt="Embarcadero inundation under an extreme coastal surge" width="280" /></a><br />
      <sub>Extreme Surge (+4.60 m)</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="33%">
      <a href="https://raw.githubusercontent.com/san-francisco-data/assets/main/renders/embarcadero-flood-ferry-plaza.jpg"><img src="https://raw.githubusercontent.com/san-francisco-data/assets/main/renders/embarcadero-flood-ferry-plaza.jpg" alt="Storm-surge inundation around Ferry Building plaza and Market Street" width="280" /></a><br />
      <sub>Ferry Plaza at +3.70 m</sub>
    </td>
    <td align="center" width="33%">&nbsp;</td>
    <td align="center" width="33%">&nbsp;</td>
  </tr>
</table>

**Source:** [Simulation builder](packages/sf-scenes/src/flood/embarcadero-sim.mjs)

**Data:** [Building Footprints](https://data.sf.gov/d/ynuv-fyni), [Street Centerlines](https://data.sf.gov/d/3psu-pn9h), [Street Tree Inventory](https://data.sf.gov/d/tkzw-k3nq), [Terrarium elevation tiles](https://registry.opendata.aws/terrain-tiles/), [NOAA San Francisco tidal datums](https://tidesandcurrents.noaa.gov/datums.html?id=9414290) (baseline water level)

```sh
pnpm scene embarcadero-flood-sim
pnpm run view dist/embarcadero-flood-sim.c3d
```

See the [Embarcadero flood simulation guide](.agents/skills/embarcadero-flood-sim/SKILL.md) for the modeled water levels and how to play the timeline.

### Mission Creek and Marina flood and sea-level rise simulations

<table>
  <tr>
    <td align="center" width="33%">
      <a href="https://raw.githubusercontent.com/san-francisco-data/assets/main/renders/mission-creek-flood-baseline.jpg"><img src="https://raw.githubusercontent.com/san-francisco-data/assets/main/renders/mission-creek-flood-baseline.jpg" alt="Mission Creek and China Basin baseline tide" width="280" /></a><br />
      <sub>Mission Creek — Baseline (+0.95 m)</sub>
    </td>
    <td align="center" width="33%">
      <a href="https://raw.githubusercontent.com/san-francisco-data/assets/main/renders/mission-creek-flood-storm-surge.jpg"><img src="https://raw.githubusercontent.com/san-francisco-data/assets/main/renders/mission-creek-flood-storm-surge.jpg" alt="Mission Creek storm-surge inundation" width="280" /></a><br />
      <sub>Mission Creek — Storm Surge (+3.70 m)</sub>
    </td>
    <td align="center" width="33%">
      <a href="https://raw.githubusercontent.com/san-francisco-data/assets/main/renders/mission-creek-flood-extreme.jpg"><img src="https://raw.githubusercontent.com/san-francisco-data/assets/main/renders/mission-creek-flood-extreme.jpg" alt="Mission Creek extreme coastal surge" width="280" /></a><br />
      <sub>Mission Creek — Extreme Surge (+4.60 m)</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="33%">
      <a href="https://raw.githubusercontent.com/san-francisco-data/assets/main/renders/marina-flood-baseline.jpg"><img src="https://raw.githubusercontent.com/san-francisco-data/assets/main/renders/marina-flood-baseline.jpg" alt="Marina District and Yacht Harbor baseline tide" width="280" /></a><br />
      <sub>Marina — Baseline (+0.95 m)</sub>
    </td>
    <td align="center" width="33%">
      <a href="https://raw.githubusercontent.com/san-francisco-data/assets/main/renders/marina-flood-storm-surge.jpg"><img src="https://raw.githubusercontent.com/san-francisco-data/assets/main/renders/marina-flood-storm-surge.jpg" alt="Marina District storm-surge inundation" width="280" /></a><br />
      <sub>Marina — Storm Surge (+3.70 m)</sub>
    </td>
    <td align="center" width="33%">
      <a href="https://raw.githubusercontent.com/san-francisco-data/assets/main/renders/marina-flood-extreme.jpg"><img src="https://raw.githubusercontent.com/san-francisco-data/assets/main/renders/marina-flood-extreme.jpg" alt="Marina District extreme coastal surge" width="280" /></a><br />
      <sub>Marina — Extreme Surge (+4.60 m)</sub>
    </td>
  </tr>
</table>

See the [Mission Creek and Marina flood simulation guide](.agents/skills/mission-creek-marina-flood-sim/SKILL.md) for the modeled water levels, channel network, and how to build or render both scenes.

### Prop K park shadows

```sh
pnpm scene prop-k-park-shadows
pnpm run view dist/prop-k-park-shadows.c3d
```

The scene loops from one hour after sunrise to one hour before sunset in Pacific local time, following the [study window](https://sfplanning.org/resource/shadow-analysis-procedures-and-scope-requirements) used for San Francisco's Sunlight Ordinance (Proposition K, Planning Code Section 295). **Green** is direct sun and **indigo** is modeled building shade. The file includes Overview, Salesforce, Yerba-Buena and Union-Square cameras. The default date is March 20, 2026; the `-summer`, `-fall` and `-winter` recipes cover June 21, September 22 and December 21.

Each build fetches bounded [DataSF building footprints](https://data.sf.gov/d/ynuv-fyni) with measured median LiDAR heights, the [DataSF Union Square boundary](https://data.sf.gov/d/gtr9-ntp6), and the [Salesforce Park](https://www.openstreetmap.org/relation/8524888) and [Yerba Buena Gardens](https://www.openstreetmap.org/way/28842443) boundaries from OpenStreetMap. A solar-position calculation drives an animated directional light. The scene casts rays through building prisms on a clipped 5 m park grid at intervals of up to 15 minutes, then replays the shadow cells as geometry rather than using shadow maps. Each generated file lists the day's sampled fraction of park area-time in shadow; this is **not** an official annual shadow load or Theoretical Annual Available Sunlight calculation. `--offline` builds the sun and ground only.

This is an educational model, not a Section 295 determination. Union Square illustrates a Rec and Park property; Salesforce Park and Yerba Buena Gardens are included for comparison, not as claims of ordinance jurisdiction. The model assumes flat local grade and a roughly [21 m Salesforce Park deck](https://www.tjpa.org/salesforce-transit-center/salesforce-park). Cells sampled inside building volumes are excluded from the display and the area-time calculation. It omits terrain, vegetation, cloud cover, and buildings not captured in DataSF's LiDAR-height inventory, including later construction.

### Bay Bridge Cable-Light Wave

```sh
pnpm scene bay-bridge-cable-wave --offline
pnpm run view dist/bay-bridge-cable-wave.c3d
```

The stylized crossing runs west to east (left to right in the default waterfront view). One procedural oscillator lights 71 vertical hangers, with a two-frame `chf()` delay between neighbors. Each delayed sample is applied to its hanger's emissive RGB ports using `ref`. No audio, downloads, or live data are needed. See the [demo skill](.agents/skills/bay-bridge-cable-wave/SKILL.md) for frame captures and the evaluator test.

### Golden Gate Bridge flyover

Build with public elevation and render the northbound `Deck-Flyover` camera. The default camera remains the oblique overview.

```sh
pnpm scene golden-gate-bridge
pnpm render dist/golden-gate-bridge.c3d --camera Deck-Flyover --fps 24 --frames 0-288:72 --out dist/golden-gate-flyover
```

### Golden Gate Bridge pixel art

Julia created this separate, stylized render of the same landmark: a top-down journey from San Francisco to Marin through Day, Karl the Fog, Golden Hour, and Night. It generates its own geometry and uses a material-ID pass plus a lit pass to make the pixel-art palettes and effects. The [render skill](.agents/skills/render-goldengate-pixel-art/SKILL.md) documents how to generate all four stills or the 12-second reel locally without fetching geodata.

### Golden hour and Karl the Fog

These scenes light the city with a sky computed for the scene's date and place, and lay Karl the Fog over the terrain:

```sh
pnpm scene golden-hour golden-hour-gate
pnpm render dist/golden-hour-gate.c3d --frames 0-0 --out dist/golden-hour-gate-render
```

The sky follows sunlight through the atmosphere, scattered by air and haze, with two decks of cloud each lit by the sun at its own height, so they stay red after the ground has gone dark. `pnpm scene` writes it beside the scene as `dist/skies/<scene>.hdr`, and the scene reads it with `world environment hdr`. In the browser renderer it is the background and lights physical materials, which is why the water mirrors it. A district asks for it with `"environment": { "mode": "atmosphere" }` in `sceneLighting`, with optional `intensity`, `cloud` (cover from 0 to 1) and `murk`. When the lighting also sets `haze`, its colour defaults to the horizon at that moment.

Karl comes from a map of how hard it is for ocean air to reach each point of the terrain while keeping to low ground. Air reaches the sea and the Golden Gate most easily, then the western avenues, and downtown last; Twin Peaks is too high for it. The fog covers everything easier to reach than a front that follows the solar hour: it clears from the beach in the early afternoon and is back through the Gate by sunset. A district turns it on with `"karl": {}`. `front` sets it by hand (Ocean Beach is about 0.1, the Golden Gate 0.24, the Marina 0.44 and downtown 0.66), and `late: true` keeps it offshore at sunset, as `golden-hour-ocean-beach` does. The fog is a mesh, so every renderer draws it, and its top glows in the colour of the low sun. Buildings stream into these scenes in `pnpm run view`; the render command leaves out live layers, so stills show the terrain, the bridge, the water and the fog.

### Explore San Francisco

The explorer is the whole city to fly over, drawn by the renderer of Fly for Fog, a San Francisco game by William Chen:

```sh
pnpm scene sf-explore
pnpm run view dist/sf-explore.c3d --explore
# Open directly at Sutro Tower:
pnpm run view dist/sf-explore.c3d --explore --place sutro-tower-dusk
# Every place in the panel as a 1600 by 900 PNG in dist/explore-shots:
pnpm shots
```

The panel lists 19 places, from the surf at Ocean Beach to the Bay Bridge at dusk, each at its own hour of a late-July day. A click on a place covers the view until it has loaded, so it opens finished. Fly with W, A, S and D, with Q and E for down and up and Shift for speed; left-drag to orbit and scroll to move in. The slider sets the hour, and H hides the panel.

**Sutro Tower above Karl** (`#scene=sutro-tower-dusk`) frames the full [977-foot tower](https://www.sutrotower.com/faq) above its fitted terrain. Orbit around the tower to see the red-and-white lattice, upper broadcast platforms and pulsing aviation lights in Fly for Fog’s dusk sky and moving fog.

`pnpm explore:site` writes the explorer as a static site in `dist/explore-site/`, which works from any web server or from GitHub Pages, at the root of a site or in a folder of one. The city still streams from DataSF at run time.

The city streams in round the camera from the same sources as city drive: DataSF's building footprints and streets, its Urban Tree Canopy, street trees, parks and water bodies, and Terrarium terrain. Past the streamed tiles a ring of buildings reaches about 5.6 km, and further from higher up, so the view from a hill or from the air goes to the horizon.

Everything is drawn with the game's materials and passes:

- The sky is computed per pixel from sunlight through air and haze, under a broken cloud deck at 2.7 km and cirrus at 9 km, with stars and a moon after dark. It also lights every surface.
- The sea is not a mesh. For each pixel a pass follows the line of sight to the water, whose swell is bent square to the shore by the sea bed and breaks where the water is as shallow as the wave is tall.
- Karl the Fog is a layer marched through per pixel. Its reach follows the terrain, so it fills the Golden Gate and the western avenues first, and its front follows the hour.
- Buildings are blocks whose walls draw their own storeys, windows and shop fronts, and after dark the rooms behind the windows light up.
- The ground mixes lawn, woodland floor, dry grass, sand, rock and paving by a cover map painted from DataSF, and every street lamp lays a pool of light on it.
- Trees are Monterey cypress, eucalyptus, broad street trees and palms, planted from the canopy and the street tree inventory.
- Light shafts, bloom, an exposure meter and a film grade finish the frame.

The Palace of Fine Arts, the two windmills of Golden Gate Park and the western crossing of the Bay Bridge come from the game's model kit.

These shaders need the browser. A `.c3d` file cannot carry GLSL, so the native renderer and the Blender bridge draw `sf-explore` as the plain scene it is; the golden-hour scenes above are the part that works in every renderer. The explorer uses a custom renderer (`src/explore/stage.mjs`). City drive gained hooks that let a host reshape the terrain, supply the ground material, ask for more DataSF layers with each tile and draw the buildings itself.

Still missing: the far parks have no trees, the parks have no footpaths, Alcatraz has no buildings, and the Painted Ladies are plain blocks.

### Game mode: drive, walk, and ride in a Waymo

```sh
pnpm scene golden-gate-bridge --offline
pnpm run view dist/golden-gate-bridge.c3d --game
# Full-city free roam, starting near Civic Center on Market Street:
pnpm scene sf-city-drive
pnpm run view dist/sf-city-drive.c3d --game --radius 420
# The original downtown-only scene:
pnpm scene market-street --flat
pnpm run view dist/market-street.c3d --game
```

Drive with **WASD** or the **arrow keys**. Hold **Space** to charge a jump and
release it to launch; a longer hold sends the car higher. In the air,
**Left / Right** roll the car for kickflips and **Up / Down** pitch it for front
or backflips. **R** resets. **1–5** select rear chase, hood, driver POV, left side,
and overhead. **6** selects a high, wide chase and **7** a low rear-quarter view;
both pull back farther for larger vehicles. **8** selects Orbit look-at: drag the
scene to look around the vehicle and scroll to zoom. The chosen angle follows the
vehicle as it turns and is remembered when you switch cameras. These views are
also in the Camera menu, in both regular and fog driving modes.
**⌘K / Ctrl+K** opens the Spotlight-style command palette (powered by
`@constructive-io/command-palette`) to teleport to San Francisco neighborhoods,
search live SF street addresses (via DataSF EAS), or run camera/mode actions.
Expand **Steering & tuning** in the HUD to adjust the low-pass steering filter,
max steering angle, speed damping, acceleration, and top speed live.
The **Time** control sets the hour and date: the solar model places the sun
for the scene's location, so you get sunrise and sunset glow, daylight, and a dark
night sky with stars. **Sunrise**, **Noon**, **Sunset**, and **Night** jump to
that day's real sun times, the cycle menu runs the clock from real time up to
1 hr/s, and **[** / **]** step 15 minutes (also in the command palette).
Streetlights glow brighter after dark, and car headlights, tail lights and
cabin lights come on with it: traffic headlights follow the sky, and your car's
**Headlights** and **Interior** menus pick Auto, On or Off (**L** and **I**
toggle them, also in the command palette). Start at a given local time with
`--time HH:MM`, for example `pnpm run view dist/sf-city-drive.c3d --game --time 19:10`.
The north-up minimap follows the car (or the free-fly camera), shows your recent
path, and maps nearby streets and buildings in `sf-city-drive`. The Mode menu
switches between your car and the free-fly camera.
Select **Car**, **Paint**, and **Livery** to customize your ride without leaving
the game or moving your camera mount. The bridge has deck boundaries; the city
and downtown are free roam without building collision. The city drive covers mainland
San Francisco and nearby islands in the scene's [coverage bounds](packages/sf-scenes/src/city-drive-config.mjs);
roads are terrain-draped centerlines, not navigable elevated freeway or bridge
decks. Leave off `--game` for the standard viewer on the other scenes.

Stop and press **E** to swing the door open and hop out. On foot, **W/S** (or **↑/↓**) move,
**A/D** (or **←/→**) turn the third-person camera with your character, and holding **Shift** runs.
Walk up to a parked or traffic car's door and press **E** when its prompt appears to drive it.
There's a white Waymo parked near the starting car; enter it from the right (passenger) side
to ride while it drives the streamed streets. **F** (or **Take the wheel**) switches to manual control;
the cabin panel lets you toggle the dashboard display and cabin light, and cycle the simulated climate setting.
Press **E** again to get out. The driver's side door gives you manual control directly.

Add `--fog` to play through Fly for Fog's renderer, the one `sf-explore` uses:

```sh
pnpm run view dist/sf-city-drive.c3d --game --fog
```

The car, cameras, traffic, minimap, palette and Mode menu are the game's; the sky, Karl the Fog, the swelling sea,
light shafts, bloom and grading, and the explorer's ground, facades, row houses, trees, lamps and far city are the
explorer's. It starts at sunset unless `--time` says otherwise, and the **Time** control moves the sun, the fog and the
lamps together. `?renderer=fog` or `?renderer=plain` in the address switches renderer without restarting the viewer. The fog world has
real terrain and its own lamps, so `--flat` and `--no-streetlights` keep the plain renderer.
The glue is [`game-fog.mjs`](packages/sf-scenes/src/game-fog.mjs); the city both modes mount is
[`explore/fog-city.mjs`](packages/sf-scenes/src/explore/fog-city.mjs).

In `sf-city-drive`, traffic spawns near the active camera, follows the
streamed surface streets (including one-way directions), and rotates through
eight conventional and three self-driving car presets. Streetlights vary
their spacing, side, and fixture style. Set `--traffic 0` to turn traffic off
(default 24, maximum 60), `--no-streetlights` to omit the fixtures, or
`--seed 42` to vary the mix and placement. The NPCs are ambient traffic:
they follow the lane ahead but do not model right of way or collisions.

**How does the car stay on the ground?** The city mode finds the loaded terrain
cells under the four tires and samples the same triangulated
`Heightfield` that draws the ground. Front/rear and left/right height
differences set pitch and roll; the chassis eases toward that angle and stays
high enough to clear the road at each tire and under the cabin floor at
sharp crests. The car moves up immediately and
eases down using elapsed seconds, including when a new tile arrives while
parked. There is no building/roof raycast. Where elevation isn't available
yet, Y falls back to `0`; pass `--flat` to use flat ground throughout.

**How does geometry follow the camera?** City Drive uses four distance tiers
in both the mounted car cameras and free-fly:

1. **Sky dome:** The camera-centered sky is never distance-culled. It follows
   the game's time-of-day controls without moving the world lighting with the camera.
2. **Landmarks:** Golden Gate Bridge, Sutro Tower, Salesforce Tower, and the
   Transamerica Pyramid draw out to 6.5–8 km. They use simplified silhouettes
   at distance and switch to the detailed procedural models within 650–1,000 m.
   The bridge distance is measured to the span, not its midpoint.
3. **Horizon shell:** A coarse 180 m elevation grid covers 48 km across the
   Bay Area, with sea-level water extending to the camera's 30 km far plane.
   The shell fills in beyond loaded street cells and does not affect driving
   physics. With `--flat` or if the horizon DEM is unavailable, only the water
   shell is used.
4. **Local streets:** A 320 m grid selects cells around the active camera's
   world position (default `420` m radius, configurable from `150` to `1200` m).
   Nearby cells load first with at most three cell jobs in flight. A 90 m
   exit buffer keeps cells from flickering at the edge; leaving it cancels
   obsolete requests and releases meshes.

At runtime each cell requests bounded DataSF building footprints and active
street centerlines (up to 1,500 features each) and an 8 m terrain grid from
Terrarium. Buildings use footprint extrudes, with an 8 m fallback for missing
heights; crossing buildings belong to one cell while streets are clipped and
draped per cell. Missing or capped layers are marked as partial in the tile
counter. No GeoJSON or elevation is downloaded by the scene build or checked in;
see [Attribution](ATTRIBUTION.md) for data credits.

The player and traffic share [CarAsset](packages/sf-scenes/src/vehicles/car-asset.mjs),
a procedural digital asset with a registry of car types. Create an asset with
`new CarAsset({ type: 'waymo-i-pace' })`, then call
`car.configure({ type: 'mission-lowrider', color: '#9a51b4', livery: 'pinstripe' })`
to rebuild it at runtime. The same archetypes work in the `gen:vehicle` FBP node
for static scenes. Each car gets a seated driver (except driverless presets)
and a seeded selection of passengers from its remaining seats. Pass `seed`
to reproduce another crew, or `occupants: false` to display an empty car.
Custom car bodies can supply `seats` as `{ id, position: [x, y, z], driver?, yawDeg? }`
entries in car-local metres; `driverless: true` leaves any driver seat empty.
The `coastal-convertible` also accepts `surfboard: true`.
Select `delorean-dmc-12` in the Car menu or pass it as the `CarAsset` type
for the two-seat DeLorean.

**Camera parenting:** Scenes support transform parenting, including
cameras. For example, `add null`, `name Car`, `add camera`, `name Chase`,
`parent Chase Car`, then `position 0 3 -6` and `camera lookat 0 2 15` (one
command per line) make a working car-relative camera. Moving `Car` in the
scene moves `Chase`. The browser game keymap flies the view camera.
The stock `constructive-3d view` host exposes no vehicle controller or
hook for mapping held keys to a scene object's live transform and switching
among cameras attached to it. Try WASD in the stock viewer with that rig: it
does not move `Car`. The starter's opt-in host supplies that input and
controller using the existing player, adapter and tile loaders.

## Animate with channel expressions

Camera moves, pulsing lights and walk cycles in these scenes are driven by expressions: formulas evaluated every frame that can read time (`$F`, `$T`) and channels (`ch()`, `chf()`, `cht()`, `chramp()`).

```c3d
expr /obj/hero/ty "2 + 8 * ch('/ch/ramp')"
expr /obj/hero/tx "cos($T * $TAU)"
```

The [channel expressions skill](.agents/skills/constructive-3d-channel-expressions/SKILL.md) covers the functions, the `/ch` channel context and its operators, audio and plugin channels, per-point expressions and the diagnostics. The [scene format specification](https://github.com/constructive-io/constructive-3d/blob/main/docs/SPEC.md) is the normative reference, and the [FBP skill](https://github.com/constructive-io/fbp/blob/main/.agents/skills/fbp/SKILL.md) documents the graph format the district recipes and compiled scenes are stored in.

Try the [Bayview rising-tide controller](.agents/skills/bayview-rising-tide/SKILL.md) for a standalone demo: one tide channel raises the water, colours it by depth and triggers pump-station warning lights, while object refs keep two callout cameras on the waterline.

## Repository structure

- [District configs and FBP recipes](packages/sf-scenes/districts/) describe the data bounds, graph and views.
- [Scene inputs](packages/sf-scenes/scenes/) hold the citywide neighborhoods camera and style and the two landmark camera and lighting setups.
- [`@sf-starter/public-safety`](packages/sf-public-safety/) defines the public safety snapshot window and counts distinct events by intersection without renderer dependencies.
- [`@sf-starter/zoning`](packages/sf-zoning/) parses SF Planning zoning and height and bulk districts and classifies roof headroom, with no renderer dependencies.
- [`@sf-starter/street-trees`](packages/sf-street-trees/) classifies street tree inventory records and estimates seeded crown dimensions without renderer dependencies.
- [Reusable source modules](packages/sf-scenes/src/) cover data, terrain, landmark meshes, architecture, and scene generation.
- [Agent skills](.agents/skills/) include upstream scene skills plus local guides for [SF geodata](.agents/skills/sf-geodata/SKILL.md), [SF scenes](.agents/skills/sf-scenes/SKILL.md), [SF zoning envelopes](.agents/skills/sf-zoning-envelope/SKILL.md) and [channel expressions](.agents/skills/constructive-3d-channel-expressions/SKILL.md).
- [Hunters Point Shipyard research](research/hunters-point-shipyard/) collects plans, room layouts, crane and Navy building facts, and textures for realistic Shipyard scenes.
- [Attribution](ATTRIBUTION.md) lists data and modeling sources and the terms that apply to them.

Run `pnpm build`, `pnpm check`, and `pnpm test` for the network-free build, scene compilation/evaluation and tests.

To preview Frontier Tower's City of Awe neon with live building and street layers, open the scene. Playback starts automatically; press Space to pause or reload to replay the drive:

```sh
pnpm scene frontier-tower
pnpm run view dist/frontier-tower.c3d
```

Use an alternate scene name in the same commands to play the helicopter, street hero, rooftop rise, or 18-second drive-through.

For stills with the same DataSF geometry included, bake the bounded layers at scene load time before rendering:

```sh
pnpm scene frontier-tower --bake-live
pnpm render dist/frontier-tower.c3d --fps 24 --frames 0-192:48 --out dist/frontier-stills
```

For the street-level hero with bloom, bake its DataSF geometry and generated blue-hour HDR sky, then render it in Blender Cycles (set `BLENDER` if Blender 4.2+ isn't on your PATH):

```sh
pnpm scene frontier-tower-street-hero --bake-live
pnpm --package=@constructive-3d/blender@0.11.0 dlx constructive-3d-blender packages/sf-scenes/dist/frontier-tower-street-hero.c3d \
  -o frontier-city-of-awe.png --frame 0 --width 1920 --height 1080 --samples 96 --bloom 0.38
```

To preview the animated neon pulse and drifting sky with real-time GLSL bloom, run
`pnpm run view dist/frontier-tower-street-hero.c3d --neon` after baking (or use `frontier-tower-drive-through` for the longer shot). Add
`--shots /absolute/path/to/frames` to capture its timeline at 30 fps, then encode the numbered PNGs:

```sh
ffmpeg -framerate 30 -i /absolute/path/to/frames/frame-%04d.png -c:v libx264 -pix_fmt yuv420p frontier-city-of-awe.mp4
```

### Alamo Square: PS2-style sunset

```sh
pnpm scene alamo-square-ps2 alamo-square-ps2-wide
pnpm render dist/alamo-square-ps2.c3d --ps2 --out dist/alamo-picnic
pnpm render dist/alamo-square-ps2-wide.c3d --ps2 --out dist/alamo-park
ffmpeg -i packages/sf-scenes/dist/alamo-picnic/shot-0001.png -vf scale=iw*2:ih*2:flags=neighbor -frames:v 1 alamo-picnic.png
```

This recipe fetches six bounded DataSF footprint extrudes when built and adds authored façades. Use `--offline` for approximate rectangular shells. Park elevations and the compressed downtown skyline are illustrative, not survey geometry.

### PS2 style and procedural characters in other scenes

```sh
pnpm scene civic-center embarcadero --style ps2
pnpm render dist/civic-center.ps2.c3d --ps2 --out dist/civic-ps2
```

Use `--style ps2` (or set `"look": "ps2"` in a district config) for matte materials, sunset lighting and built-in haze. The flag writes `<scene>.ps2.c3d`, leaving regular outputs and named recipes such as `alamo-square-ps2.c3d` untouched. `--ps2` on the render command captures one 480×270 still with shadow maps and AO off; FFmpeg is optional for nearest-neighbor upscaling.

Alamo Square and other PS2 scenes build their crowds from walkable surfaces: sitters, dogs and picnics on lawns; walkers and joggers on paths; and standing groups in plazas. The generator uses the scene's seed (override with `--seed`), fits the figures to the surface under their feet, and avoids building footprints. PS2 builds bake eligible live layers for placement. Scenes with only streamed geometry or no mapped walkable surfaces get the look without a crowd.

Build an individual seeded NPC with [CharacterAsset](packages/sf-scenes/src/characters/character-asset.mjs)
or pass the same `seed` and `behavior` options to a `gen:character` FBP node.
The seed varies body proportions, hair, skin and clothing; explicit asset
options still override the generated appearance.

```js
const npc = new CharacterAsset({
  seed: 'market-7',
  behavior: { type: 'walk-path', path: [[0, 0], [0, 12], [6, 12]], speed: 1.25 },
});
const model = npc.modelAt(4); // Meshes, sampled four seconds into the walk
```

`idle` and `sit` stay in place, `wander` follows seeded waypoints within its
`radius`, and `walk-path` walks back and forth along world-space `[x, z]` points.
Generated scenes animate `wander` and `walk-path` in the stock viewer
using channels. The FBP node's `time` sets the starting phase (default
`0`). PS2 crowds also animate walkers where a short route fits on the path.
Hosts can call `sample(seconds)` for position, heading and pose without building
meshes, and inject their own factories through the asset's `behaviors` option.

For a smaller still, run `constructive-3d render scene.c3d --frames 0-0 --out shots --size 480x270`. The `--ps2` wrapper sets its own capture size and rendering options. The scene's sunset gradient is geometry because the built-in sky offers no authorable horizon/zenith color stops.

The architectural city selects each lot's window profile from `layerOptions.lots.attributesByLot` (explicit `windowStyle`, then `zone`, then seeded position). Its scene declares a Nishita environment and Cycles bounce/clamp settings for the [Blender renderer](https://www.npmjs.com/package/@constructive-3d/blender):

```sh
pnpm scene city-builder-architectural --offline
pnpm --package=@constructive-3d/blender@0.11.0 dlx constructive-3d-blender packages/sf-scenes/dist/city-builder-architectural.c3d -o city.png
```

## Section-cut architectural drawing mode

Any `.c3d` scene can be viewed or rendered as a technical architectural drawing using `@constructive-3d/threejs`'s native render plugin pipeline (`createFrameRenderer`, `composeRenderPlugins`, `createStudioLightingPlugin`, `createSectionCutPlugin`, `createOutlinePlugin`) paired with a reusable paper-tone plugin (`packages/sf-scenes/src/drawing/`):

<table>
  <tr>
    <td align="center" width="33%">
      <a href="https://raw.githubusercontent.com/san-francisco-data/assets/main/renders/drawing-axon-cut.jpg"><img src="https://raw.githubusercontent.com/san-francisco-data/assets/main/renders/drawing-axon-cut.jpg" alt="Architectural paper-tone section-cut axonometric of city-builder" width="280" /></a><br />
      <sub>Architectural Axon Cut</sub>
    </td>
    <td align="center" width="33%">
      <a href="https://raw.githubusercontent.com/san-francisco-data/assets/main/renders/drawing-blueprint.jpg"><img src="https://raw.githubusercontent.com/san-francisco-data/assets/main/renders/drawing-blueprint.jpg" alt="Blueprint cyanotype section-cut axonometric of city-builder" width="280" /></a><br />
      <sub>Blueprint Preset</sub>
    </td>
    <td align="center" width="33%">
      <a href="https://raw.githubusercontent.com/san-francisco-data/assets/main/renders/drawing-ferry-building.jpg"><img src="https://raw.githubusercontent.com/san-francisco-data/assets/main/renders/drawing-ferry-building.jpg" alt="Architectural drawing of the Ferry Building with object-ID outlines" width="280" /></a><br />
      <sub>Ferry Building Drawing</sub>
    </td>
  </tr>
</table>

```sh
# Interactive drawing viewer (viewpoints, presets, live horizontal/vertical section cuts, PNG export)
pnpm run view dist/city-builder.c3d --drawing
pnpm run view dist/city-builder.c3d --drawing --preset blueprint --cut 12

# Headless multi-view drawing renders (default views: axon-cut, plan, cutaway, elevation, scene)
pnpm render dist/city-builder.c3d --drawing --out dist/city-drawing
pnpm render dist/city-builder.c3d --drawing --preset blueprint --view axon-cut,plan --size 1200x675 --dpr 2 --out dist/city-blueprint
```

Built-in presets are `architectural` (warm drafting paper, graphite section poché, charcoal outlines), `blueprint` (Prussian blue cyanotype, crisp white linework), and `ink` (bright white paper, high-contrast black linework). Pass `--modelled` to keep the scene's original materials while retaining studio lighting, section cuts, and object-ID outlines.

## Update the upstream scene skills

From the repository root, run `npx skills add constructive-io/constructive-3d` and select the three skills below, or use the non-interactive equivalent:

```sh
npx skills add constructive-io/constructive-3d --skill constructive-3d-scenes constructive-3d-public-data constructive-3d-city-gis --agent codex --yes
```

The installer puts the generic skills in `.agents/skills/` and records their source and hashes in [`skills-lock.json`](skills-lock.json). Commit both together; keep the generic skills unchanged and edit the SF skills separately. See [the upstream install guide](https://github.com/constructive-io/constructive-3d/blob/main/.agents/skills/README.md).

This pnpm workspace and its main-branch CI/README structure are adapted from [sf-boilerplates](https://github.com/san-francisco-data/sf-boilerplates/tree/1f48a3ab174c0efc233801e706cb8a8b8f657db0/default/workspace). It needs no Postgres or Docker. Starter code uses [The San Francisco License](LICENSE); the installed scene skills retain their [upstream license](.agents/CONSTRUCTIVE-3D-LICENSE.txt). Separate terms apply to third-party data and materials.
