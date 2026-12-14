import type { LayerCell } from "../world/types";
import { ColourRamp, cssGradient, hexToRgb, mixRgb, type ColourStop, type Rgb } from "./colour";
import type { LegendEntry, MapStyle, StyleContext, StyleLook } from "./map-style";

/** Everything that makes one painted look: its colours and how it is drawn. */
export interface PaintedPalette {
  id: string;
  label: string;
  key: string;
  /** Sea colours from the deepest water (0) to the shore (1). */
  sea: ColourStop[];
  /** Land colours from the shore (0) to the highest peak (1). */
  land: ColourStop[];
  /** Tints for dry and wet lowland. */
  dry: string;
  wet: string;
  /** How strongly moisture tints the lowlands, 0 to 1. */
  moistureTint: number;
  look: StyleLook;
  note: string;
}

/**
 * A map style painted from a palette: sea and land ramps, lowlands tinted by
 * moisture, and a look (blending, shading, swirls, decorations, ink). Each preset
 * is only data, so a new look is a new palette rather than a new class.
 */
export class PaintedStyle implements MapStyle {
  readonly id: string;
  readonly label: string;
  readonly key: string;
  readonly look: StyleLook;
  private readonly sea: ColourRamp;
  private readonly land: ColourRamp;
  private readonly dry: Rgb;
  private readonly wet: Rgb;

  constructor(private readonly palette: PaintedPalette) {
    this.id = palette.id;
    this.label = palette.label;
    this.key = palette.key;
    this.look = palette.look;
    this.sea = new ColourRamp(palette.sea);
    this.land = new ColourRamp(palette.land);
    this.dry = hexToRgb(palette.dry);
    this.wet = hexToRgb(palette.wet);
  }

  /** Bright and friendly, like a storybook or adventure game map. */
  static storybook(): PaintedStyle {
    return new PaintedStyle({
      id: "storybook",
      label: "Storybook",
      key: "1",
      sea: [
        { at: 0, colour: "#122a78" },
        { at: 0.55, colour: "#1f5fc0" },
        { at: 0.85, colour: "#1f9ed0" },
        { at: 1, colour: "#4fd6c8" },
      ],
      land: [
        { at: 0, colour: "#a6e36b" },
        { at: 0.2, colour: "#55c15a" },
        { at: 0.42, colour: "#c3d553" },
        { at: 0.6, colour: "#e8a446" },
        { at: 0.74, colour: "#d0604a" },
        { at: 0.88, colour: "#8a6fd8" },
        { at: 1, colour: "#efe6ff" },
      ],
      dry: "#f4cf5d",
      wet: "#1f9e63",
      moistureTint: 1,
      look: {
        smooth: true,
        hillShade: 0.7,
        variation: { amount: 0.16, swirls: 5, tints: ["#ffb347", "#c06cff"] },
        decorations: ["coastline", "frame", "compass"],
        ink: {
          line: "rgba(22, 34, 70, 0.95)",
          halo: "rgba(140, 240, 230, 0.45)",
          ring: "rgb(235, 255, 255)",
          card: "rgba(255, 250, 235, 0.95)",
        },
      },
      note: "Emerald lowlands, golden dry plains, orange hills and lavender peaks.",
    });
  }

  /** Strange and magical: violet seas, mint and teal land, coral hills, magenta mountains and golden peaks. */
  static arcane(): PaintedStyle {
    return new PaintedStyle({
      id: "arcane",
      label: "Arcane",
      key: "2",
      sea: [
        { at: 0, colour: "#1c0b47" },
        { at: 0.55, colour: "#4f2496" },
        { at: 0.85, colour: "#a346c4" },
        { at: 1, colour: "#ff8ad6" },
      ],
      land: [
        { at: 0, colour: "#5cf2c6" },
        { at: 0.22, colour: "#1fbf9d" },
        { at: 0.42, colour: "#eee75a" },
        { at: 0.62, colour: "#ff7a59" },
        { at: 0.8, colour: "#c2348f" },
        { at: 1, colour: "#fff3a3" },
      ],
      dry: "#ffb347",
      wet: "#38d9ff",
      moistureTint: 0.9,
      look: {
        smooth: true,
        hillShade: 0.6,
        variation: { amount: 0.32, swirls: 3, tints: ["#ff4fd8", "#4ff0ff"] },
        decorations: ["coastline", "frame", "compass"],
        ink: {
          line: "rgba(255, 240, 170, 0.95)",
          halo: "rgba(255, 110, 220, 0.45)",
          ring: "rgb(255, 200, 255)",
          card: "rgba(40, 16, 80, 0.9)",
        },
      },
      note: "Colours drift in magical swirls; the coast glows gold.",
    });
  }

  /** An old atlas: soft sea greens, parchment lowlands, ochre hills, paper grain and sepia ink. */
  static parchment(): PaintedStyle {
    return new PaintedStyle({
      id: "parchment",
      label: "Parchment",
      key: "3",
      sea: [
        { at: 0, colour: "#5f8294" },
        { at: 0.75, colour: "#8fb0b4" },
        { at: 1, colour: "#b5cdc6" },
      ],
      land: [
        { at: 0, colour: "#c7d29d" },
        { at: 0.22, colour: "#d6d6a2" },
        { at: 0.45, colour: "#dcc898" },
        { at: 0.66, colour: "#c3a77f" },
        { at: 0.84, colour: "#a89a8a" },
        { at: 1, colour: "#f4f0e6" },
      ],
      dry: "#e7d2a0",
      wet: "#a8c48e",
      moistureTint: 0.9,
      look: { smooth: true, hillShade: 0.55, decorations: ["paper", "coastline", "frame", "compass"] },
      note: "Shaded from the north-west; lowlands greener where wet, ochre where dry.",
    });
  }

  cellColour(cell: LayerCell, { seaLevel }: StyleContext): Rgb {
    if (cell.height < seaLevel) return this.sea.at(cell.height / seaLevel);
    const t = (cell.height - seaLevel) / (1 - seaLevel || 1);
    /** Moisture tints the lowlands only; high ground keeps its own colour. */
    const lowland = Math.max(0, 1 - t / 0.6);
    const tint = cell.moisture < 0.5 ? this.dry : this.wet;
    const amount = Math.abs(cell.moisture - 0.5) * this.palette.moistureTint * lowland;
    return mixRgb(this.land.at(t), tint, amount);
  }

  legend({ seaLevel }: StyleContext): LegendEntry {
    return {
      title: this.label,
      gradient: cssGradient(`${this.sea.cssStops(0, seaLevel)}, ${this.land.cssStops(seaLevel, 1)}`),
      ticks: [
        { at: 0, label: "Deep sea" },
        { at: seaLevel, label: "Coast" },
        { at: 1, label: "Peaks" },
      ],
      note: this.palette.note,
    };
  }
}
