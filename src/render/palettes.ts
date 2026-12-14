import type { LayerCell } from "../world/types";

export const VIEW_MODES = ["terrain", "height", "moisture"] as const;
export type ViewMode = (typeof VIEW_MODES)[number];

export const VIEW_LABELS: Record<ViewMode, string> = {
  terrain: "Terrain",
  height: "Height",
  moisture: "Moisture",
};

export type Rgb = [number, number, number];

interface Stop {
  at: number;
  colour: string;
}

const DEEP_WATER = "#1d3a5a";
const SHALLOW_WATER = "#4d81ad";
const LAND_STOPS: Stop[] = [
  { at: 0, colour: "#88b06a" },
  { at: 0.3, colour: "#a6c07a" },
  { at: 0.55, colour: "#c6b47e" },
  { at: 0.75, colour: "#9b7f62" },
  { at: 0.9, colour: "#8a8580" },
  { at: 1, colour: "#f4f4f2" },
];
const DRY_TINT = "#d6c08c";
const HEIGHT_STOPS: Stop[] = [
  { at: 0, colour: "#000000" },
  { at: 1, colour: "#ffffff" },
];
const MOISTURE_STOPS: Stop[] = [
  { at: 0, colour: "#e9d9a6" },
  { at: 0.5, colour: "#7fb487" },
  { at: 1, colour: "#2f6fb0" },
];
const MOISTURE_WATER = "#29323d";

export function hexToRgb(hex: string): Rgb {
  const v = Number.parseInt(hex.slice(1), 16);
  return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255];
}

function mix(a: Rgb, b: Rgb, t: number): Rgb {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

function ramp(stops: Stop[], t: number): Rgb {
  const x = Math.min(1, Math.max(0, t));
  for (let i = 1; i < stops.length; i++) {
    const a = stops[i - 1]!;
    const b = stops[i]!;
    if (x <= b.at) return mix(hexToRgb(a.colour), hexToRgb(b.colour), (x - a.at) / (b.at - a.at || 1));
  }
  return hexToRgb(stops[stops.length - 1]!.colour);
}

/** The colour of one cell in a view mode. Components are in [0, 1]. */
export function cellColour(mode: ViewMode, cell: LayerCell, seaLevel: number): Rgb {
  const water = cell.height < seaLevel;
  switch (mode) {
    case "terrain": {
      if (water) return mix(hexToRgb(DEEP_WATER), hexToRgb(SHALLOW_WATER), Math.pow(cell.height / seaLevel, 2));
      const t = (cell.height - seaLevel) / (1 - seaLevel || 1);
      const base = ramp(LAND_STOPS, t);
      /** Dry lowland leans sandy; the tint fades out with height so peaks stay grey and white. */
      return mix(base, hexToRgb(DRY_TINT), (1 - cell.moisture) * 0.45 * (1 - t));
    }
    case "height":
      return ramp(HEIGHT_STOPS, cell.height);
    case "moisture":
      return water ? hexToRgb(MOISTURE_WATER) : ramp(MOISTURE_STOPS, cell.moisture);
  }
}

export interface LegendEntry {
  title: string;
  /** CSS gradient for the bar. */
  gradient: string;
  /** Labels under the bar, at positions in [0, 1]. */
  ticks: Array<{ at: number; label: string }>;
  note: string;
}

/** CSS colour stops for `stops` squeezed into the span [from, to] of the bar. */
function cssStops(stops: Stop[], from = 0, to = 1): string {
  return stops.map((s) => `${s.colour} ${((from + s.at * (to - from)) * 100).toFixed(1)}%`).join(", ");
}

function cssGradient(stops: string): string {
  return `linear-gradient(to right, ${stops})`;
}

export function legendFor(mode: ViewMode, seaLevel: number): LegendEntry {
  const sea = seaLevel.toFixed(2);
  switch (mode) {
    case "terrain":
      return {
        title: "Terrain",
        gradient: cssGradient(
          `${DEEP_WATER} 0%, ${SHALLOW_WATER} ${(seaLevel * 100).toFixed(1)}%, ${cssStops(LAND_STOPS, seaLevel, 1)}`,
        ),
        ticks: [
          { at: 0, label: "Deep sea" },
          { at: seaLevel, label: `Coast ${sea}` },
          { at: 1, label: "Peaks" },
        ],
        note: "Dry lowland is drawn sandier.",
      };
    case "height":
      return {
        title: "Height",
        gradient: cssGradient(cssStops(HEIGHT_STOPS)),
        ticks: [
          { at: 0, label: "0" },
          { at: seaLevel, label: `Sea ${sea}` },
          { at: 1, label: "1" },
        ],
        note: "Raw height, land and sea alike.",
      };
    case "moisture":
      return {
        title: "Moisture",
        gradient: cssGradient(cssStops(MOISTURE_STOPS)),
        ticks: [
          { at: 0, label: "Dry" },
          { at: 0.5, label: "0.5" },
          { at: 1, label: "Wet" },
        ],
        note: "Water is shown dark.",
      };
  }
}
