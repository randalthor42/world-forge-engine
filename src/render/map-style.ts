import type { LayerCell } from "../world/types";
import { ColourRamp, cssGradient, hexToRgb, mixRgb, type ColourStop, type Rgb } from "./colour";
import { PaintedStyle } from "./painted-style";

export interface LegendEntry {
  title: string;
  /** CSS gradient for the bar. */
  gradient: string;
  /** Labels under the bar, at positions in [0, 1]. */
  ticks: Array<{ at: number; label: string }>;
  note: string;
}

export interface StyleContext {
  seaLevel: number;
}

/** Decorations a style can switch on. Each one is an overlay layer with the same id. */
export type DecorationId = "coastline" | "waves" | "frame" | "compass" | "scale" | "paper" | "vignette";

/** Colours for the drawn lines and the compass. */
export interface InkColours {
  /** Coastline, frame and compass outlines. */
  line: string;
  /** Soft glow drawn under the coastline. */
  halo: string;
  /** Depth rings in the sea; drawn fainter the further out they are. */
  ring: string;
  /** Compass disc and the light half of its points. */
  card: string;
}

/** Large seeded glows of two tints laid over the painted map, for a magical feel. */
export interface ColourVariation {
  /** How strong the glows are, 0 to 1. */
  amount: number;
  /** Roughly how many glows fit across the map. */
  swirls: number;
  tints: readonly [string, string];
}

/**
 * Colours for painting the map as stepped, smoothly curved height levels
 * instead of cells: a flat sea, lighter shelves of water along the coast, and
 * land levels stacked from the coast up, each casting a small shadow.
 */
export interface TerrainFills {
  sea: string;
  /** Laid over the sea once per shelf, so the water lightens in steps toward the coast. */
  shelf: string;
  /** Land colours from the coast (0) to the highest level (1). */
  land: ColourStop[];
  /** Shadow cast south-east by each land level; any CSS colour, usually see-through. */
  shadow: string;
  /** Thin line along the edge of each land level. */
  contour: string;
}

/** How a style is drawn beyond the colour of each cell. All parts are optional. */
export interface StyleLook {
  /** Blend colours across shared cell corners (land with land, water with water) for soft gradients. */
  smooth?: boolean;
  /** Strength of light from the north-west on land, 0 for none. */
  hillShade?: number;
  /** Paint stepped height levels over the cells; the cells are then hidden but still picked and highlighted. */
  fills?: TerrainFills;
  variation?: ColourVariation;
  decorations?: readonly DecorationId[];
  ink?: InkColours;
}

/** The old-map ink used when a style names none. */
export const DEFAULT_INK: InkColours = {
  line: "rgba(58, 44, 30, 0.9)",
  halo: "rgba(48, 82, 100, 0.2)",
  ring: "rgb(48, 82, 100)",
  card: "rgba(244, 236, 214, 0.9)",
};

/**
 * How the map is coloured. Each style is one class; the renderer only knows
 * this interface, so a new look is a new class registered in StyleRegistry.
 */
export interface MapStyle {
  readonly id: string;
  readonly label: string;
  /** Keyboard key that switches to this style. */
  readonly key: string;
  /** Extra drawing options; plain flat cells when missing. */
  readonly look?: StyleLook;
  cellColour(cell: LayerCell, ctx: StyleContext): Rgb;
  legend(ctx: StyleContext): LegendEntry;
}

/** Plain terrain: blue water by depth, land from green lowland to white peaks, with dry land sandier. */
export class TerrainStyle implements MapStyle {
  readonly id = "terrain";
  readonly label = "Terrain";
  readonly key = "4";
  readonly look: StyleLook = { smooth: true, hillShade: 0.8, decorations: ["coastline", "scale"] };
  private readonly deep = "#1d3a5a";
  private readonly shallow = "#4d81ad";
  private readonly land = new ColourRamp([
    { at: 0, colour: "#88b06a" },
    { at: 0.3, colour: "#a6c07a" },
    { at: 0.55, colour: "#c6b47e" },
    { at: 0.75, colour: "#9b7f62" },
    { at: 0.9, colour: "#8a8580" },
    { at: 1, colour: "#f4f4f2" },
  ]);
  private readonly dryTint = hexToRgb("#d6c08c");

  cellColour(cell: LayerCell, { seaLevel }: StyleContext): Rgb {
    if (cell.height < seaLevel) {
      return mixRgb(hexToRgb(this.deep), hexToRgb(this.shallow), Math.pow(cell.height / seaLevel, 2));
    }
    const t = (cell.height - seaLevel) / (1 - seaLevel || 1);
    /** Dry lowland leans sandy; the tint fades out with height so peaks stay grey and white. */
    return mixRgb(this.land.at(t), this.dryTint, (1 - cell.moisture) * 0.45 * (1 - t));
  }

  legend({ seaLevel }: StyleContext): LegendEntry {
    return {
      title: "Terrain",
      gradient: cssGradient(
        `${this.deep} 0%, ${this.shallow} ${(seaLevel * 100).toFixed(1)}%, ${this.land.cssStops(seaLevel, 1)}`,
      ),
      ticks: [
        { at: 0, label: "Deep sea" },
        { at: seaLevel, label: `Coast ${seaLevel.toFixed(2)}` },
        { at: 1, label: "Peaks" },
      ],
      note: "Dry lowland is drawn sandier.",
    };
  }
}

/** Raw height in greys, land and sea alike. */
export class HeightStyle implements MapStyle {
  readonly id = "height";
  readonly label = "Height";
  readonly key = "5";
  readonly look: StyleLook = { decorations: ["scale"] };
  private readonly ramp = new ColourRamp([
    { at: 0, colour: "#000000" },
    { at: 1, colour: "#ffffff" },
  ]);

  cellColour(cell: LayerCell): Rgb {
    return this.ramp.at(cell.height);
  }

  legend({ seaLevel }: StyleContext): LegendEntry {
    return {
      title: "Height",
      gradient: cssGradient(this.ramp.cssStops()),
      ticks: [
        { at: 0, label: "0" },
        { at: seaLevel, label: `Sea ${seaLevel.toFixed(2)}` },
        { at: 1, label: "1" },
      ],
      note: "Raw height, land and sea alike.",
    };
  }
}

/** Moisture on land from dry sand to wet blue; water is dark so land stands out. */
export class MoistureStyle implements MapStyle {
  readonly id = "moisture";
  readonly label = "Moisture";
  readonly key = "6";
  readonly look: StyleLook = { decorations: ["scale"] };
  private readonly ramp = new ColourRamp([
    { at: 0, colour: "#e9d9a6" },
    { at: 0.5, colour: "#7fb487" },
    { at: 1, colour: "#2f6fb0" },
  ]);
  private readonly water = hexToRgb("#29323d");

  cellColour(cell: LayerCell, { seaLevel }: StyleContext): Rgb {
    return cell.height < seaLevel ? this.water : this.ramp.at(cell.moisture);
  }

  legend(): LegendEntry {
    return {
      title: "Moisture",
      gradient: cssGradient(this.ramp.cssStops()),
      ticks: [
        { at: 0, label: "Dry" },
        { at: 0.5, label: "0.5" },
        { at: 1, label: "Wet" },
      ],
      note: "Water is shown dark.",
    };
  }
}

/** The styles the app offers, in menu order. The first one is the default. */
export class StyleRegistry {
  private readonly byId = new Map<string, MapStyle>();

  constructor(styles: readonly MapStyle[]) {
    if (styles.length === 0) throw new Error("At least one map style is needed");
    for (const style of styles) {
      if (this.byId.has(style.id)) throw new Error(`Two map styles share the id "${style.id}"`);
      this.byId.set(style.id, style);
    }
  }

  /** The styles of the base app. Storybook comes first, so it is the default. */
  static standard(): StyleRegistry {
    return new StyleRegistry([
      PaintedStyle.storybook(),
      PaintedStyle.arcane(),
      PaintedStyle.parchment(),
      new TerrainStyle(),
      new HeightStyle(),
      new MoistureStyle(),
    ]);
  }

  get default(): MapStyle {
    return this.list()[0]!;
  }

  list(): MapStyle[] {
    return [...this.byId.values()];
  }

  get(id: string): MapStyle {
    const style = this.byId.get(id);
    if (!style) throw new Error(`Unknown map style "${id}"`);
    return style;
  }
}
