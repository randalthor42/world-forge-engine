# World Forge

A web app that generates fantasy world maps from a seed, for authors and dungeon masters.

This is the base app: it builds an irregular cell map, gives it seeded height and
moisture with a sea level, and lets you explore, save, reopen and export it. Feature
files (forests, rivers, cities, ...) build on top of it later.

- **Repeatable:** the same seed, settings and code give the same world.
- **Offline:** no CDN links, online data or external services. Software WebGL is enough; no GPU needed.
- **Drawn by code:** every colour, line, texture and the compass are made by the app itself.
- **Engine without a browser:** generation runs in Node, in a Web Worker, or in tests.

## Quick start

Needs Node 22 and npm.

```bash
npm install
npm run dev        # open the printed local address
```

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

All options are optional. Without `--seed` a random seed is picked and printed. Without
`--out` the file goes to `worlds/<seed>.json` (ignored by git). Bad values are rejected with
the same messages as in the app. The file can be opened in the app with **Open…**.

## Using the app

- **Seed:** type any text and press Enter or **New map**. **Random** picks a new seed.
- **Settings:** map size (1,000 to 50,000 cells), sea level (0.2 to 0.7) and roughness (0 to 1),
  each with a reset button. Values outside the limits are refused with a message.
- **View:** three painted styles with blended colours, hill shading, an inked coastline with depth
  rings, a frame and a compass: **Storybook** (the default: bright and colourful), **Arcane** (wild
  colours that drift in seeded swirls) and **Parchment** (muted, on paper grain). Plain Terrain,
  Height and Moisture colours are there for checking the data. Cell borders (off by default) and labels can be switched on and off.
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

## Licence

MIT, see [LICENSE](LICENSE).
