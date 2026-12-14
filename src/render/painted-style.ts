import type { LayerCell } from "../world/types";
import { LandLevels } from "./land-levels";
import { ColourRamp, hexToRgb, type Rgb } from "./colour";
import type { LegendEntry, MapStyle, StyleContext, StyleLook, TerrainFills } from "./map-style";

/** Everything that makes one painted look. */
export interface PaintedPalette {
  id: string;
  label: string;
  key: string;
  fills: TerrainFills;
  /** The rest of the look: decorations, ink and optional glows. `fills` is added from above. */
  look: Omit<StyleLook, "fills">;
  note: string;
}

/**
 * A map painted as stepped height levels, like a hand-coloured relief map.
 * Each preset is only data, so a new look is a new palette rather than a new class.
 * The levels themselves are drawn by the terrain fill layer; the cell colours here
 * are the same steps, used where cells are drawn directly.
 */
export class PaintedStyle implements MapStyle {
  readonly id: string;
  readonly label: string;
  readonly key: string;
  readonly look: StyleLook;
  private readonly land: ColourRamp;
  private readonly sea: Rgb;
  private readonly levels = LandLevels.standard();

  constructor(private readonly palette: PaintedPalette) {
    this.id = palette.id;
    this.label = palette.label;
    this.key = palette.key;
    this.look = { ...palette.look, fills: palette.fills };
    this.land = new ColourRamp(palette.fills.land);
    this.sea = hexToRgb(palette.fills.sea);
  }

  /** Bright and bold, like an adventure game map: blue sea, green lowlands rising through gold and red to violet peaks. */
  static storybook(): PaintedStyle {
    return new PaintedStyle({
      id: "storybook",
      label: "Storybook",
      key: "1",
      fills: {
        sea: "#2d5ea6",
        shelf: "rgba(214, 240, 255, 0.2)",
        land: [
          { at: 0, colour: "#6fcf73" },
          { at: 0.18, colour: "#a9dd62" },
          { at: 0.36, colour: "#eee36a" },
          { at: 0.52, colour: "#f6b54f" },
          { at: 0.68, colour: "#e9744a" },
          { at: 0.82, colour: "#c4466a" },
          { at: 0.93, colour: "#8b55b4" },
          { at: 1, colour: "#f3eeff" },
        ],
        shadow: "rgba(20, 24, 60, 0.28)",
        contour: "rgba(30, 30, 50, 0.35)",
      },
      look: {
        decorations: ["waves", "coastline", "frame", "compass", "scale", "vignette"],
        ink: {
          line: "rgba(18, 28, 60, 0.95)",
          halo: "rgba(255, 255, 255, 0.25)",
          ring: "rgb(225, 245, 255)",
          card: "rgba(255, 250, 235, 0.95)",
        },
      },
      note: "Height levels from green lowlands through gold and red hills to violet peaks.",
    });
  }

  /** Strange and magical: a deep violet sea, mint coasts, lemon and coral hills, magenta peaks and drifting glows. */
  static arcane(): PaintedStyle {
    return new PaintedStyle({
      id: "arcane",
      label: "Arcane",
      key: "2",
      fills: {
        sea: "#24104f",
        shelf: "rgba(255, 140, 235, 0.16)",
        land: [
          { at: 0, colour: "#5cf2c6" },
          { at: 0.2, colour: "#22c3a6" },
          { at: 0.4, colour: "#f4f06a" },
          { at: 0.6, colour: "#ff8a5c" },
          { at: 0.78, colour: "#e0409a" },
          { at: 0.92, colour: "#8a3bd1" },
          { at: 1, colour: "#ffe58a" },
        ],
        shadow: "rgba(10, 0, 40, 0.4)",
        contour: "rgba(255, 245, 200, 0.35)",
      },
      look: {
        variation: { amount: 0.6, swirls: 3, tints: ["#ff4fd8", "#4ff0ff"] },
        decorations: ["waves", "coastline", "frame", "compass", "scale", "vignette"],
        ink: {
          line: "rgba(255, 240, 170, 0.95)",
          halo: "rgba(255, 110, 220, 0.4)",
          ring: "rgb(255, 200, 255)",
          card: "rgba(40, 16, 80, 0.9)",
        },
      },
      note: "Mint coasts, lemon and coral hills, magenta peaks, under drifting magical glows.",
    });
  }

  /** An old atlas: grey-green sea, parchment lowlands, ochre and umber hills, paper grain and sepia ink. */
  static parchment(): PaintedStyle {
    return new PaintedStyle({
      id: "parchment",
      label: "Parchment",
      key: "3",
      fills: {
        sea: "#7f9ea3",
        shelf: "rgba(240, 235, 214, 0.2)",
        land: [
          { at: 0, colour: "#d8d6a8" },
          { at: 0.3, colour: "#e2cf9a" },
          { at: 0.55, colour: "#d0ad80" },
          { at: 0.75, colour: "#b28c6a" },
          { at: 0.9, colour: "#977f6c" },
          { at: 1, colour: "#efe8da" },
        ],
        shadow: "rgba(60, 40, 20, 0.22)",
        contour: "rgba(70, 50, 30, 0.3)",
      },
      look: { decorations: ["paper", "waves", "coastline", "frame", "compass", "scale"] },
      note: "Parchment lowlands rising through ochre to umber hills, inked in sepia.",
    });
  }

  /** The colour of the level a height falls in. */
  cellColour(cell: LayerCell, { seaLevel }: StyleContext): Rgb {
    if (cell.height < seaLevel) return this.sea;
    return this.land.at(this.levels.position(this.levels.levelOf(cell.height, seaLevel)));
  }

  legend({ seaLevel }: StyleContext): LegendEntry {
    const pct = (v: number) => `${(v * 100).toFixed(1)}%`;
    const stops = [`${this.palette.fills.sea} 0%`, `${this.palette.fills.sea} ${pct(seaLevel)}`];
    const levels = this.levels;
    for (let i = 0; i < levels.count; i++) {
      const [r, g, b] = this.land.at(levels.position(i)).map((c) => Math.round(c * 255));
      const from = levels.height(i, seaLevel);
      const to = i + 1 < levels.count ? levels.height(i + 1, seaLevel) : 1;
      stops.push(`rgb(${r}, ${g}, ${b}) ${pct(from)}`, `rgb(${r}, ${g}, ${b}) ${pct(to)}`);
    }
    return {
      title: this.label,
      gradient: `linear-gradient(to right, ${stops.join(", ")})`,
      ticks: [
        { at: 0, label: "Sea" },
        { at: seaLevel, label: "Coast" },
        { at: 1, label: "Peaks" },
      ],
      note: this.palette.note,
    };
  }
}
