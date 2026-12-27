# Obscura Layman

A desktop-style maritime operations simulation that runs in the browser. It is built with React, TypeScript and Three.js, with a small Swift wrapper for macOS.

The included scenario, Operation Breakwater, is a six-hour maritime exercise in the fictional Republic of Asteria. A map, 3D cameras, relationship graph, timeline and briefing all read the same records and the same clock.

**[Open the live demo](https://obscuralayman.vercel.app)** in a desktop browser. No account is needed.

![The map view, with the container ship MV Meridian selected](docs/screenshot.png)

> **This is fiction.** The country, vessels, incidents, coordinates and camera footage are all made up or altered. There are no live feeds, real sensors, vehicle connections or weapons interfaces. Do not use it for navigation or operational decisions.

## Features

- **Map:** vessels, aircraft, response units, incidents, zones and sensor coverage, with drawing and measuring tools.
- **Imagery:** interactive drone, satellite and external 3D cameras for all 33 vessels. A camera can be pinned to the map. Five recorded clips cover MV Meridian and the training range.
- **Range:** a separate training exercise with its own clock, three uncrewed game props and a scripted light pulse. Runs can be replayed, saved and exported as JSON.
- **Graph:** links between records, with a shortest-path search between any two objects.
- **Objects:** a filterable registry with CSV export.
- **Timeline:** 84 scripted events. Opening one on the map moves the clock to that moment.
- **Briefing:** notes, bookmarks, tasks and events, for printing or export as Markdown or JSON.

### Strike, the game

`strike.html` is a separate, equally fictional game in the same world. Open it from the gamepad button or the brand menu.

- **False Passage** is a first-person campaign of 12 linked raids: hostage rescues, captures and seizures from a dock office to an old railway station. Move with **W A S D**, aim with the right mouse button, fire with the left and hold **F** to act. **V** orders hands up, **G** throws a stun, **B** tells your partner to wait, **M** opens the floor plan and **N** is night vision. Arrests, evidence and quiet work score higher, and harming a civilian ends the mission.
- **Meridian** adds 30 voiced drone missions across ten cities, with three flights in each chapter. Choose any chapter, or launch the next mission from your last visit. Your best ratings and scores stay on this device.
- **Convoy duty** begins with **C** to move or hold the vehicles. Use **T** to track a contact, then hold **J** to jam it or fire after lock with **Space**. **G** returns to the convoy or rescue drone. **F** toggles the live escort camera. **V** cycles sensors. Follow the prompt for **E** to survey, dispatch aid or time a drop.
- **Original missions** include Glass Harbour, Night Lantern and Long Shadow. In jet missions you are the weapon systems officer. The pilot handles the flight. **C** swaps the targeting pod and rear seat, **R** cycles contacts, **G** selects the mission target, and **F** and **J** operate countermeasures.
- **Free play** offers 11 drone cities including Port Amara and three manual jet maps, with day, dusk, night and storm conditions.
- **Difficulty and controls** are in the main menu. Press **Esc** or **P** to pause, including during a cinematic. **Space** skips a campaign cutscene.
- **Civilian safety** affects the score and can end the mission.
- **Requirements** include a mouse, keyboard and graphics acceleration. On slower computers choose Low graphics. Resolution adjusts automatically during flight.

The build puts the app, map, fonts and models in one HTML file that works offline. Notes, saved views, settings and Range assessments stay in local browser storage.

## Quick start

You need [Node.js](https://nodejs.org) 24, which includes npm.

```sh
git clone https://github.com/yasiraj/obscura-layman.git
cd obscura-layman
npm ci
npm run dev
```

Open the local address that Vite prints. To make a production build:

```sh
npm run build
```

Then open `dist/index.html` directly, or `dist/strike.html` for the game. No web server or API key is required.

For hosting, `node scripts/web.mjs` puts a static site in `output/operation-breakwater`. There the game is split into small cached files, so its menu opens quickly. This step needs the recordings and FFmpeg.

Use a desktop browser with WebGL 2 and graphics acceleration for the 3D cameras. Without WebGL 2, the recordings can still play and Range shows a labeled 2D schematic.

### Recordings

The five MP4 recordings are too large for the git repository. The app builds and runs without them, with a warning for each missing file, but the recorded clips will not play. To add them, do one of the following:

- Download `Obscura-Layman-Desktop.zip` from the [releases page](https://github.com/yasiraj/obscura-layman/releases), copy its `recordings/` folder into the source root next to `package.json`, and run `npm run build` again.
- Run `npm run render`, then `npm run build`. Rendering needs desktop Chrome and FFmpeg with libx264.

## Download without building

### Browser version

Download `Obscura-Layman-Desktop.zip` from the [releases page](https://github.com/yasiraj/obscura-layman/releases). Unzip the whole folder and open its `index.html`. Keep `recordings/` beside that file.

### Mac app

`Obscura-Layman-Mac.zip` on the same page is for Apple silicon Macs with macOS 14 or later.

The app is ad-hoc signed and **not notarized by Apple**. Apple has not checked it, and macOS will block it the first time. If you downloaded it from this repository and choose to trust it:

1. Unzip it, move **Obscura Layman** to Applications and try to open it. Dismiss the warning.
2. Open **System Settings → Privacy & Security** and scroll to Security.
3. Choose **Open Anyway** for Obscura Layman and confirm.

On macOS 14 you can instead Control-click the app and choose **Open**. If you would rather not bypass the warning, use the live demo or build the app yourself.

## Build the Mac app

You need macOS 14 or later and Xcode or its command line tools with Swift 6. Add the [recordings](#recordings) first if you want them in the app. Without them the build prints a warning and continues.

```sh
npm ci
npm run build
bash macos/build.sh
```

The result is `output/mac/Obscura Layman.app`, built for your Mac's processor and ad-hoc signed.

## First things to try

1. On **Map**, select MV Meridian and choose **View footage**. Switch to **External 3D** to see the aircraft and ship together.
2. Use the picture-in-picture button to pin the camera to the map, then scrub the clock at the bottom.
3. In **Graph**, select MV Meridian, choose **Find path**, enter `ZON-004` and press Enter.
4. In **Range**, choose **Watch example**, then **Try this marker**.

Press `/` to search, `Space` to pause the clock and `?` for the full shortcut list.

### Back up your work

Outside Range, open **Operation Breakwater → Workspace backup → Save backup** to export a JSON file. **Choose backup** on the same screen previews a file before restoring it. Restoring replaces the current workspace. Backups can contain your notes, and they leave out the recordings and Range history. Export Range assessments from **Run history**.

## Tests

```sh
npm test
```

This runs the unit tests for the model, clock, graph paths, geometry, replay and backups. It needs no browser.

The browser tests run offline against the built file. They need desktop Chrome, Playwright's Chromium and the five recordings:

```sh
npx playwright install chromium
npm run build
npm run test:browser
npm run test:package
```

`npm run verify:media` checks the recordings against the simulation and needs FFmpeg and ffprobe.

## Project layout

| Path | Contents |
| --- | --- |
| `src/` | The React app. `data.ts` holds the fictional records and `model.ts` the shared types |
| `src/strike/`, `strike.html` | Strike, the game |
| `src/map/`, `src/imagery/`, `src/range/`, `src/graph/`, `src/analysis/` | The main workspaces. Timeline is in `analysis/` |
| `src/assets/` | Prepared map textures, elevation and still images |
| `macos/` | Swift wrapper, icon and build script |
| `scripts/` | Recording, media check, packaging and static site scripts |
| `tests/` | Unit, browser, package and Mac tests |
| `work/video/` | Renderer for the recordings |
| `work/terrain/` | Optional Python pipeline that prepared the terrain |
| `docs/` | [Simulation details](docs/simulation.md), [data credits](docs/credits.txt) and the quick start shipped with the app |

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Report security problems as described in [SECURITY.md](SECURITY.md).

## License and credits

The code is available under the [MIT License](LICENSE). Third-party data, fonts and libraries keep their own terms.

- Map imagery contains modified Copernicus Sentinel data (2025). Terrain comes from Mapzen terrain tiles. Both were mirrored, warped and placed on an invented grid. See [docs/credits.txt](docs/credits.txt) for sources and attribution.
- The two still images in the registry are AI-generated. The camera footage is rendered from the app's own 3D scene.
- Fonts are Inter and IBM Plex Mono. Main libraries are React, Three.js and Lucide. The build writes their licenses to `dist/NOTICES.txt`.

The interface was inspired by public Palantir Maven demonstrations. This project is not affiliated with Palantir or any government.
