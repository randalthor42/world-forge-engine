import type { LayerCell } from "../world/types";
import { ColourRamp, cssGradient, hexToRgb, mixRgb, type Rgb } from "./colour";
import type { LegendEntry, MapStyle, StyleContext, StyleLook } from "./map-style";

/**
 * An old-map look: soft sea greens and blues, parchment lowlands, ochre hills
 * and pale peaks, with blended colours, hill shading, an inked coastline with
 * depth rings, paper grain, a frame and a compass. All drawn by code.
 */
export class FantasyStyle implements MapStyle {
  readonly id = "fantasy";
  readonly label = "Fantasy";
  readonly key = "1";
  readonly look: StyleLook = {
    smooth: true,
    hillShade: 0.55,
    decorations: ["paper", "coastline", "frame", "compass"],
  };

  private readonly sea = new ColourRamp([
    { at: 0, colour: "#5f8294" },
    { at: 0.75, colour: "#8fb0b4" },
    { at: 1, colour: "#b5cdc6" },
  ]);
  private readonly land = new ColourRamp([
    { at: 0, colour: "#c7d29d" },
    { at: 0.22, colour: "#d6d6a2" },
    { at: 0.45, colour: "#dcc898" },
    { at: 0.66, colour: "#c3a77f" },
    { at: 0.84, colour: "#a89a8a" },
    { at: 1, colour: "#f4f0e6" },
  ]);
  private readonly dry = hexToRgb("#e7d2a0");
  private readonly wet = hexToRgb("#a8c48e");

  cellColour(cell: LayerCell, { seaLevel }: StyleContext): Rgb {
    if (cell.height < seaLevel) return this.sea.at(cell.height / seaLevel);
    const t = (cell.height - seaLevel) / (1 - seaLevel || 1);
    const base = this.land.at(t);
    /** Moisture tints the lowlands, from ochre when dry to green when wet; high ground keeps its own colour. */
    const lowland = Math.max(0, 1 - t / 0.6);
    const tint = cell.moisture < 0.5 ? this.dry : this.wet;
    const amount = Math.abs(cell.moisture - 0.5) * 0.9 * lowland;
    return mixRgb(base, tint, amount);
  }

  legend({ seaLevel }: StyleContext): LegendEntry {
    return {
      title: "Fantasy",
      gradient: cssGradient(`${this.sea.cssStops(0, seaLevel)}, ${this.land.cssStops(seaLevel, 1)}`),
      ticks: [
        { at: 0, label: "Deep sea" },
        { at: seaLevel, label: "Coast" },
        { at: 1, label: "Peaks" },
      ],
      note: "Shaded from the north-west; lowlands greener where wet, ochre where dry.",
    };
  }
}
