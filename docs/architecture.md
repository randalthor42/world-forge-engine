# Architecture

Data flows one way: **settings and seed → engine → world → renderer and interface**.
Nothing downstream writes back into the engine.

```
 seed + settings
       │
       ▼
 ┌────────────┐   steps, each with its own random stream
 │   engine   │   points → cells → height → moisture
 └─────┬──────┘
       │ World (mesh + layers + features) and cell outlines
       ▼
 ┌────────────┐        ┌──────────────┐
 │  renderer  │ ◀────▶ │  interface   │  panels, settings, files, shortcuts
 └────────────┘        └──────────────┘
```

## Folders and their rules

| Folder       | May use                                  | Must not use                       |
| ------------ | ---------------------------------------- | ---------------------------------- |
| `src/world`  | Zod                                      | DOM, Node, the engine              |
| `src/engine` | `src/world`, Delaunator, Alea            | DOM, Node, `Math.random`           |
| `src/render` | Three.js, the engine's read-only helpers | changing world data                |
| `src/ui`     | everything above                         | generation work on the main thread |

`tsconfig.engine.json` type checks `src/engine` and `src/world` with no DOM or Node types,
ESLint rejects `Math.random` and browser globals there, and `tests/engine-purity.test.ts` fails if
they or browser imports appear.

## Classes and how they depend on each other

World data (`World`, `MeshCell`, `LayerCell`, `Feature`) stays as plain interfaces: it crosses the
worker boundary and goes into JSON, and class instances lose their methods on both trips.
Behaviour lives in classes, each with one job, that depend on small interfaces and get their
collaborators through the constructor.

| Area                 | Classes                                                                                                                                                                                                                                                                                                                                                                                                                                   | Swappable through                                                         |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| Generation           | `WorldGenerator`, `GenerationPipeline`, `PointsStep`, `CellsStep`, `HeightStep`, `MoistureStep`                                                                                                                                                                                                                                                                                                                                           | `GenerationStep`, `Clock`, `WorldBuilder`, `InputChecker`                 |
| Geometry             | `VoronoiMeshBuilder`, `MeshTopology`, `SpatialGrid`                                                                                                                                                                                                                                                                                                                                                                                       | `MeshBuilder`                                                             |
| Randomness and noise | `RandomStreams`, `SimplexNoise`, `FractalNoise` (wraps any noise)                                                                                                                                                                                                                                                                                                                                                                         | `Noise2D`                                                                 |
| Input and files      | `WorldInputValidator`, `IssueFormatter`, `SeedNamer`, `WorldSerializer`, `SaveMigrations`, `SaveConsistencyCheck`, `WorldLoader`                                                                                                                                                                                                                                                                                                          | `WorldCodec`, `WorldReader`, `SeedSource`                                 |
| Drawing              | `MapRenderer` (facade), `MapCamera`, `CellSurface`, `CellHighlight`, `CellPicker`, `PointerController`, `OverlayCanvas`, `LabelLayer`, `CoastlineLayer`, `FrameLayer`, `CompassLayer`, `WaveLayer`, `ScaleBarLayer`, `PaperLayer`, `VignetteLayer`, `TerrainFillLayer`, `LandLevels`, `StyleRegistry`, `PaintedStyle`, `TerrainStyle`, `HeightStyle`, `MoistureStyle`, `CellColourer`, `BoundaryTracer`, `CoastlineBuilder`, `ColourRamp` | `MapStyle`, `OverlayLayer`, `MapView`, `MapArtBuilder`                    |
| Page                 | `App`, `SettingsForm`, `CellPanel`, `LegendView`, `ProgressView`, `ErrorBanner`, `ShortcutManager`, `SettingsMemory`, `FileDownloader`, `GenerationClient`, `WorkerHost`                                                                                                                                                                                                                                                                  | `AppParts`, `WorldSource`, `SettingsStore`, `Downloader`, `KeyValueStore` |

How the SOLID principles show up:

- **Single responsibility:** the old 400-line renderer is now a facade over a camera, a cell surface,
  highlights, an overlay, a picker and an input controller. Saving is split into serializer,
  migrations and consistency check.
- **Open/closed:** a new generation step, map style or overlay is a new class passed in or registered.
  `WorldGenerator`, `StyleRegistry` and `OverlayCanvas` do not change.
- **Liskov substitution:** anything that implements one of the interfaces in the table can replace
  the class that does today. The tests do this with a stand-in step and style, and with stand-in
  builder, reader and map art for the worker host.
- **Interface segregation:** the interfaces are small: a step has `run`, a style has `cellColour` and
  `legend`, storage is just `getItem` and `setItem`.
- **Dependency inversion:** high-level classes receive what they use, typed by interface rather than
  class: `WorldGenerator` gets its steps, an `InputChecker` and a `Clock`; `WorkerHost` gets a
  `WorldBuilder`, a `WorldReader`, a `Clock` and a `MapArtBuilder`; `App` gets `AppParts`, where every
  part is an interface and the map is made by a `createMap` factory returning a `MapView`. Tests
  therefore run them without a browser or worker. Each interface lives in the same file as the
  class that implements it today.

Small value classes (`ColourRamp`, `MapCamera`, `LandLevels`, `WorldScale`, `SpatialGrid`) have no
interface: there is nothing to swap them for. Small stateless helpers (`randInt`, `roundTo`, `hexToRgb`, `buildCellBuffers`, `el`) stay plain
functions: there is one way to do each, and nothing to inject.

## The world model: mesh and layers

```ts
type Layer = "surface"; // later: "sky" | "underground" | "underwater"

interface MeshCell {
  id;
  x;
  y;
  neighbours: number[];
  isEdge;
}
interface LayerCell {
  exists;
  height;
  moisture;
  tags: Set<string>;
  owner: Record<string, string>;
}
interface Feature {
  id;
  name;
  type;
  layer;
  cells: number[];
}
interface World {
  seed;
  settings;
  width;
  height;
  seaLevel;
  mesh: MeshCell[];
  layers: Record<Layer, LayerCell[]>;
  features: Map<string, Feature>;
}
```

The **mesh** says where cells are and who borders whom. A **layer** says what is in those cells.
Every layer shares the mesh, so `layers.surface[42]` and `mesh[42]` are the same spot. Only
`surface` is filled today. A second layer adds an entry to `LAYERS` and a key in the save file;
the mesh, the steps and the renderer already take the layer as a value.

`seaLevel` lives on the world as well as in the settings, because later rules (such as a
landmass rule aiming for a land ratio) may choose it.

## Generation

`new WorldGenerator().generate(seed, settings)` checks its input, then runs its steps in order
(`defaultSteps()` unless others are passed in):

1. **points:** a jittered grid of about `settings.cells` points
2. **cells:** Delaunay triangulation (Delaunator) and Voronoi cells. A ring of ghost points outside
   the map closes every real cell; cells touching it are edge cells. Outlines are clipped to the map.
3. **height:** broad seeded bumps plus fractal simplex noise, pulled down at the edges, then rescaled
   by rank so a sea level of `s` leaves about `s^(1/1.8)` of the map under water (0.40 gives about 40% land).
4. **moisture:** fractal noise blended with nearness to water (breadth-first distance in cells).

Each step implements `GenerationStep` (`id`, `label`, `run(ctx)`) and receives the stream
`new RandomStreams(seed).stream("step", id)`. Because every
consumer has its own stream, adding a step or a later feature rule does not shift the numbers
another one draws. Later rules should use keys like `stream("feature", featureId, layer)`.

The pipeline reports when each step starts and finishes, with timings, for the progress list.

Positions are rounded to 3 decimals and height and moisture to 6 (`src/engine/precision.ts`) as they
are generated, so the world in memory and the world in a save file are identical and files stay short.

## Viewing

The renderer draws each cell as a triangle fan with vertex colours, plus border lines, in an
orthographic Three.js scene. It only renders when something changes. Hover and click use a uniform
grid over cell centres (`SpatialGrid`); since cells are Voronoi regions, the nearest centre is the
containing cell.

The worker builds the drawing data and transfers it, not copies it: the flat vertex arrays
(`buildCellBuffers`, with a border shared by two cells drawn once and an id for every shared corner)
and the traced map art (`CoastlineBuilder`: the coast, shelves of shallow water, land level outlines
and wave marks). Neither contains Three.js, so both are tested in Node.

**Styles.** A `MapStyle` gives each cell a colour and a legend, and may ask for more through its
`look`: `smooth` blends colours at shared corners (land with land, water with water, so coasts stay
crisp), `hillShade` lights the land from the north-west using a least-squares slope over each cell's
neighbours, and `decorations` switches on overlay layers. `CellColourer` turns a style into vertex
colours.

A look may also set:

- `fills`: paint stepped relief instead of cells (see below).
- `variation`: large seeded glows in two tints laid over the fills.
- `ink`: the colours of the coastline, waves, frame, compass and scale bar, passed to overlay layers
  through `applyLook`.

`PaintedStyle` is one data-driven class with three presets (Storybook, Arcane and Parchment), so a
new look is a new palette, not new code. Terrain is shaded relief from the cells; Height and
Moisture are flat colours for checking data.

**Relief fills.** For a style with `fills`, `TerrainFillLayer` paints the ground on a 2D canvas
under the WebGL canvas, and the WebGL cells are hidden. Borders, hover and selection still draw
above it. It paints, in order:

1. a flat sea;
2. the shelves (water within 6, 3 and 1 cells of land), stacked so the water lightens toward the coast;
3. the land levels from the coast up, each filled even-odd so basins stay open, with a thin contour
   and a small shadow to the south-east (light from the north-west, as in the hill shading).

`LandLevels` places the level edges on a curve, so lowlands are wide and summits small. The fills,
the cell colours and the legend all use it, so they agree. Everything is drawn in map units from
smoothed traced outlines, so it stays sharp at any zoom and keeps its size against the cells.

**Scale.** `WorldScale` makes one cell about 5 km (`KM_PER_CELL`), matching the travel speeds in
cells a day. `ScaleBarLayer` draws a round distance in kilometres that is redrawn on zoom. Future
features (settlements, rivers, lakes, routes) should size themselves from the same scale.

**Overlays.** The canvases are stacked bottom to top:

1. the relief fills;
2. the WebGL cells (see-through when fills are shown);
3. `PaperLayer` (seeded paper grain and a sepia rim) and `VignetteLayer`, blended with `multiply`
   so they tint the map like ink on paper;
4. the ink: `WaveLayer` (seeded wave marks on open sea), `CoastlineLayer` (smoothed coast with a
   soft halo and ripple lines along the shelves), `FrameLayer`, `CompassLayer`, `ScaleBarLayer`, and
   `LabelLayer`, which draws `world.features` names once features exist.

All outlines come from `BoundaryTracer`, which joins the edges between inside and outside cells and
smooths them (edge midpoints, then corner cutting) for drawing only: cell data never changes. PNG
export stacks the canvases the same way.

## Workers and files

The page sends `generate` and `open` requests to a Web Worker and receives progress, then the
finished world, its cell outlines and its draw buffers. Starting a new request stops the old worker, so a slow map never blocks a new one.

Save files are versioned (`SAVE_VERSION`). To change the format, add the new schema and register a
migration in `SaveMigrations.standard()`; older files upgrade one version at a time. Opening a file rebuilds the
cell outlines from the saved positions and refuses files whose neighbours no longer match them.

## Performance

`npm run bench` on a typical laptop core: about 20 ms for 10,000 cells and about 100 ms for
50,000, most of it in triangulation. In the app, building the drawing data (buffers and coastline) adds
about 30 ms (10,000) to 200 ms (50,000) in the worker. The page itself pauses once, for about
85 ms at 50,000 cells, while the browser copies the world out of the worker and colours the cells.
