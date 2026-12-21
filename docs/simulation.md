# How the views stay aligned

The scene uses synthetic records and motion. The map, camera labels, aircraft mesh and vessel mesh read one clock and the same vessel object. The camera system in [simulation.ts](../src/imagery/simulation.ts) calculates a continuous scene at time t. The three views use the same sample even when playback is paused or the user seeks. Each vessel selection starts a new survey orbit. The drone does not travel between unrelated ships.

## Values and assumptions

| Element | Value in this exercise | How it was chosen |
| --- | --- | --- |
| Mission time | 18 June 2026, 08:00–14:00 UTC | Fictional six-hour script, initially 12:42:16 |
| Grid | 2,240 × 1,740 units at 160 m per unit | Assigned exercise scale. The chart spans 358.4 × 278.4 km |
| Reference point | Map (1,138, 884) displays 36.42° N, 19.28° E | Invented grid, with local linear factors of 111.2 and 89.48 km per degree |
| Axes | +X east, +Y up, +Z south in metres | Ship and plane noses point along local negative Z. Headings increase clockwise from north |
| Tracks | Distance along each polyline changes linearly between its start and end | Exercise timetable. The current segment determines course. Turns at waypoints can be abrupt |
| Ships | 1 container ship, 14 bulk carriers, 7 tankers, 6 ferries and 5 rescue craft | Five procedural hull families. Length and beam come from the registry. Deck height, colors and topside detail are approximations |
| MV Meridian | 294 × 32 m, 14.2 kn, heading 66.91° at the opening | Registry and first recorded segment. The scene uses 7.305 m/s |
| Skylark 04 | 8.4 m span, roughly 4.3 m nose to tail | Original civilian survey airframe. Animated propeller speed is slowed for visual clarity |
| Survey motion | Radius 166–410 m by ship size, tangential speed 16.7 or 19.6 m/s relative to the vessel | Authored orbit and gentle height variation. At the opening the radius is 382.68 m and height is 197.21 m |
| Satellite camera | Nominal altitude 510 km, speed about 7.61 km/s, 39 km cross-track offset | Illustrative circular arc on a local plane. Virtual passes hand over every 110 s to give continuous viewing |
| Water | Spectral texture from a 512 × 512 seeded lattice, animated normals and wake | Slope and texture synthesis with stylized foam and hull motion. No fluid or sea-state measurements |
| Display | Color, mono and white hot | Synthetic video treatments. White hot has no temperature input |
| Range | Three isolated practice models, one 1.9 s pulse animation per attempt | Local game state and scripted visual response. No trajectories, weapon modeling, hardware interface or registry inputs |

The scale indicator and sample spacing describe the virtual image. The orbit, optical reach, image detail and pass coverage are creative choices. Weather, ground truth, vessel identity, satellite availability and real sensor performance cannot be inferred from this exercise.

## Rendering

The aircraft follows the moving vessel in world axes. Speed, bank and heading come from that motion. An animated gimbal follows the ship from the turret pivot inside the same aircraft mesh shown externally. The satellite looks at the same vessel using the current pass. The external camera is offset from the aircraft so its position relative to the ship is visible. The three perspectives change through camera motion, projection and a physical 3D mesh.

**Angles** renders thumbnails in a small reusable WebGL target before the main image, using a shared timestamp, textures and geometry. **Formation** and **Region** switch back to a single camera. A map pin instantiates the same scene for the designated vessel while the rest of the map remains interactive.

The [recording sequence](../src/imagery/sequence.ts) adds authored lens changes to the same scene. Recorded frame i uses t = 16,936 + i / 30 seconds after 08:00. The PNG capture includes the simulation label. The comparison movie synchronizes all three local clips. The Range movie runs a separate scripted exercise and a half-speed replay.

## Checks

- The unit suite checks projections, initial positions, speed, track continuity, link endpoints and time. Each vessel track is sampled every 32 m or closer against the 4,480 × 3,480 water mask. This checks centerlines at the exercise resolution.
- The browser suite seeks across the day and checks matching frame times and nonblank thumbnails for all 33 vessels. It also tests pinning, camera changes, modal playback, local saves, aborted runs and the no-WebGL cases.
- The metadata files in **work/qa** store one sample per rendered frame. For the survey movies each row holds the frame number, time, map X and Y, vessel heading in radians, speed in m/s, three aircraft coordinates, three gimbal coordinates, field of view and normalized bow and stern projections.
- **npm run verify:media** checks the first 12 values across angles at each frame and recomputes the scene using the current registry. FFmpeg decodes all 4,200 frames and compares downsampled brightness for the three panes against their corresponding movies. The comparison allows small encoding and resize differences. This is a consistency check on the simulation.

## Terrain provenance

Contains modified [Copernicus Sentinel data (2025)](https://registry.opendata.aws/sentinel-2-l2a-cogs/). The source is a nine-tile true-color mosaic from 10, 22 and 25 August 2025 near the Strait of Georgia in Canada. Elevation is based on [Mapzen terrain tiles](https://registry.opendata.aws/terrain-tiles/) in Terrarium format at zoom 11. [Credits](credits.txt) accompany the app.

The pipeline reprojects the source imagery, mirrors it horizontally and applies the same nonlinear deformation to the coast and elevation. A common water mask underlies the chart and track tests. A 1,120 × 870 texture encodes the square root of positive elevation up to 3,400 m. The synthetic coordinate labels have no navigational meaning.

Prepared assets are in **src/assets**. Rebuilding terrain is optional and requires internet access, curl and several gigabytes of temporary space. From the project root, the original pipeline used Python 3.13 and the retained scene catalog.

```sh
python3.13 -m venv work/.venv
work/.venv/bin/python -m pip install -r work/terrain/requirements.txt
work/.venv/bin/python work/terrain/region.py
work/.venv/bin/python work/terrain/tiles.py
work/.venv/bin/python work/terrain/mosaic.py
work/.venv/bin/python work/terrain/paint.py
work/.venv/bin/python work/terrain/relief.py
work/.venv/bin/python work/terrain/test.py
npm test
```

The optional Python preview uses the bundled record snapshot. The Node tests always read the current TypeScript registry. Remote tile availability and versions may change. Reuse the prepared textures for the original rendering.
