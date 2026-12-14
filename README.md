# World Forge

A web app that generates fantasy world maps from a seed, for authors and dungeon masters.

This is the base app: it builds an irregular cell map, gives it seeded height and
moisture with a sea level, and lets you explore, save, reopen and export it. Feature
files (forests, rivers, cities, ...) build on top of it later.

- **Repeatable:** the same seed, settings and code give the same world.
- **Offline:** no CDN links, online data or external services. Software WebGL is enough; no GPU needed.
- **Drawn by code:** every colour, line, texture and the compass are made by the app itself.
- **Engine without a browser:** generation runs in Node, in a Web Worker, or in tests.

## Contents

- [Quick start](#quick-start)
- [Scripts](#scripts)
- [Using the app](#using-the-app)
- [Tech stack](#tech-stack)
- [Project layout](#project-layout)
- [Development](#development)
- [Extending the engine](#extending-the-engine)
- [Code style](#code-style)
- [Save files](#save-files)
- [Troubleshooting](#troubleshooting)
- [Licence](#licence)

## Quick start

Needs Node 22 or newer and npm. No other tools, accounts or keys.

```bash
git clone https://github.com/randalthor42/world-forge-engine.git
cd world-forge-engine
npm ci             # install the exact versions from package-lock.json
npm run dev        # open the printed local address (usually http://localhost:5173)
```

To build and serve the static app instead:

```bash
npm run build      # output in dist/
npm run preview    # usually http://localhost:4173
```

`dist/` is a plain static site with relative paths, so it can be served from any folder or web host.

## Scripts

| Command                         | What it does                                                         |
| ------------------------------- | -------------------------------------------------------------------- |
| `npm run dev`                   | Start the app with live reload                                       |
| `npm run build`                 | Type check, then build the static app into `dist/`                   |
| `npm run preview`               | Serve the built app                                                  |
| `npm test`                      | Run the tests once (`npm run test:watch` to keep watching)           |
| `npm run typecheck`             | Check the engine without browser types, then the whole project       |
| `npm run lint`                  | ESLint, including the project rules below                            |
| `npm run format`                | Format everything with Prettier (`npm run format:check` only checks) |
| `npm run check`                 | Type check, lint, format check and tests in one go                   |
| `npm run generate -- [options]` | Generate a world to a JSON file without opening the app              |
| `npm run bench`                 | Time generation at 10,000 and 50,000 cells                           |

### Generate from the command line

```bash
npm run generate -- --seed misty-vale --cells 20000 --sea-level 0.42 --roughness 0.6 --out worlds/misty.json
```

All options are optional; `--help` lists them and `--quiet` prints nothing but errors. Without `--seed` a random seed is picked and printed. Without
`--out` the file goes to `worlds/<seed>.json` (ignored by git). Bad values are rejected with
the same messages as in the app. The file can be opened in the app with **Open…**.

## Using the app

- **Seed:** type any text and press Enter or **New map**. **Random** picks a new seed.
- **Settings:** map size (1,000 to 50,000 cells), sea level (0.2 to 0.7) and roughness (0 to 1),
  each with a reset button. Values outside the limits are refused with a message.
- **View:** three painted relief styles. The land is drawn as stepped height levels with smooth
  edges and small shadows, the sea lightens in shelves toward an inked coast, and the sea has wave
  marks. There is also a frame, a compass and a scale bar in kilometres:
  - **Storybook** (the default): green lowlands rising through gold and red to violet peaks.
  - **Arcane:** mint, lemon and magenta under drifting glows.
  - **Parchment:** ochre and umber on paper.

  **Terrain** is a shaded relief view. **Height** and **Moisture** show the raw values for checking
  the data. Cell borders (off by default) and labels can be switched on and off.

- **Scale:** one cell is about 5 km across (`KM_PER_CELL` in `src/world/scale.ts`). That matches
  travel of 5 cells a day on foot. More cells make a larger world, not a finer one: the default
  10,000 cells is about 630 km across, 50,000 cells about 1,400 km.
- **Map:** drag to pan, scroll to zoom toward the cursor, hover to inspect, click to select.
- **File:** save the world as JSON, open a saved world, or export the current view as PNG.
- The last seed and settings are remembered in the browser.

| Key                 | Action                                                         |
| ------------------- | -------------------------------------------------------------- |
| `N`                 | New map with the current seed and settings                     |
| `R`                 | Random seed and new map                                        |
| `F`                 | Fit map to screen                                              |
| `1` to `6`          | Storybook, Arcane, Parchment, Terrain, Height, Moisture styles |
| `B` / `L`           | Cell borders / labels on or off                                |
| `+` / `-`           | Zoom in / out                                                  |
| `E`                 | Export PNG                                                     |
| `Ctrl+S` / `Ctrl+O` | Save / open a world                                            |
| `Esc`               | Clear the selection                                            |
| `?`                 | List the shortcuts                                             |

## Tech stack

| Part        | Tool                                                                                         |
| ----------- | -------------------------------------------------------------------------------------------- |
| Language    | TypeScript 5.9 in strict mode                                                                |
| Build       | Vite 7 (the app and the Web Worker)                                                          |
| Drawing     | Three.js (cells, with software WebGL) and 2D canvas (relief fills, coast, decorations, text) |
| Mesh        | Delaunator (Delaunay triangles, turned into Voronoi cells)                                   |
| Randomness  | Alea seeded random numbers, one stream per generation step                                   |
| Save checks | Zod                                                                                          |
| Quality     | Vitest, ESLint, Prettier, tsx for the scripts                                                |

All dependencies use permissive licences (MIT, ISC, BSD, Apache 2.0 or Unlicense). Check with
`npm ls --all` before adding one, and do not add packages that need a network, a GPU or native builds.

## Project layout

```
src/engine/    generation: random streams, noise, mesh, steps, pipeline (no browser code)
src/world/     world model, settings and limits, save format (no browser code)
src/render/    Three.js map renderer, camera, map styles and overlays
src/ui/        page wiring, panels, shortcuts, Web Worker
scripts/       command-line generator and speed check
tests/         Vitest tests
docs/          architecture note
```

See [docs/architecture.md](docs/architecture.md) for how the parts fit together.

## Development

### Workflow

1. Branch from `master` with a `feature/`, `fix/` or `chore/` prefix, for example `feature/rivers`.
2. Commit in the conventional style: `feature:`, `fix:`, `chore:`, `docs:`, `test:` or `refactor:`.
3. Run `npm run check` (and `npm run build` for page changes) before pushing. Everything must pass.
4. Open a pull request into `master`.

### Testing

```bash
npm test                              # all tests once
npm run test:watch                    # rerun on change
npx vitest run tests/save.test.ts     # one file
npx vitest run -t "same seed"         # tests whose name matches
```

Tests run in Node with no browser. They cover:

- the same seed always giving the same world
- mesh neighbours always going both ways
- save files surviving a round trip, and broken files being refused
- setting limits
- the drawing buffers, map styles and camera
- the engine never touching browser globals

`tests/helpers.ts` has `smallWorld()` for a quick test world. Check the page itself with `npm run dev`:
generate, change styles, zoom, save, open and export.

### Speed

`npm run bench` times each step. As a guide, generation takes about 20 ms at 10,000 cells and about
100 ms at 50,000. Generation runs in a Web Worker, so the page stays responsive.

## Extending the engine

The base app is built so new features plug in rather than edit existing classes.

**A generation step** (rivers, biomes, ...) implements `GenerationStep` from `src/engine/pipeline.ts`:

```ts
export class BiomeStep implements GenerationStep {
  readonly id = "biomes";
  readonly label = "Biomes";

  run({ state, rng }: StepContext): void {
    const surface = need(state.surface, "surface", this.id);
    for (const cell of surface) {
      /** Read height and moisture, write tags. Use rng, never Math.random. */
    }
  }
}
```

Add it to `defaultSteps()` in `src/engine/world-generator.ts`. Each step gets its own random
stream, so adding one does not change the steps before it. Data that must be saved goes into the
world model (`src/world/types.ts`) and the save format (`src/world/save.ts`). Raise `SAVE_VERSION`
and register a migration so older files still open.

**A map style** implements `MapStyle` (`src/render/map-style.ts`) and is added to
`StyleRegistry.standard()`. A new painted look only needs a new palette preset in
`src/render/painted-style.ts`.

**Anything with a size on the ground** (a city, a fortress, a lake, a day's march) should get its
size from `WorldScale` (`src/world/scale.ts`). The scale bar uses the same scale, so everything stays
in proportion at every zoom.

**A map overlay** (labels, symbols, routes) implements `OverlayLayer` (`src/render/overlay.ts`) and
is added to the overlay in `MapRenderer`.

## Code style

- Comments are JSDoc blocks only (`/** ... */`). ESLint reports `//` and `/* */` comments.
- `src/engine` and `src/world` may not use `Math.random`, `window`, `document` or `localStorage`.
  ESLint, a test and a separate type check (`tsconfig.engine.json`) all enforce this.
- Prettier formats the code with a line width of 120.

## Save files

A save is one JSON object with `"format": "world-forge-world"` and a `"version"`. Values are
stored column by column, and layers are stored by name (only `surface` today). Positions are rounded
to 3 decimals and values to 6 during generation, which keeps a 10,000-cell world at about 0.7 MB. Files are checked
with Zod when opened, and broken or hand-edited files are refused with a list of what is wrong.
Files from older versions are upgraded step by step when opened.

## Troubleshooting

| Problem                             | Fix                                                                                                     |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------- |
| The map area stays blank            | The browser needs WebGL. Software WebGL works; check that it is not turned off in the browser settings. |
| `npm ci` complains about Node       | Use Node 22 or newer (`node --version`).                                                                |
| A saved file will not open          | The message lists what is wrong. Files are checked strictly, so hand edits must keep the format.        |
| `npm run check` fails on formatting | Run `npm run format`, then check again.                                                                 |
| ESLint reports a `//` comment       | Use a `/** ... */` block instead.                                                                       |

## Licence

MIT, see [LICENSE](LICENSE).
