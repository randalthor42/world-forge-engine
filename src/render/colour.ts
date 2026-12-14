/** A colour with red, green and blue in [0, 1]. */
export type Rgb = [number, number, number];

export function hexToRgb(hex: string): Rgb {
  const v = Number.parseInt(hex.slice(1), 16);
  return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255];
}

export function mixRgb(a: Rgb, b: Rgb, t: number): Rgb {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

export interface ColourStop {
  at: number;
  colour: string;
}

/** A gradient through colour stops, usable for cell colours and for the matching legend bar. */
export class ColourRamp {
  private readonly rgb: Rgb[];

  constructor(readonly stops: readonly ColourStop[]) {
    if (stops.length < 2) throw new Error("A colour ramp needs at least two stops");
    this.rgb = stops.map((s) => hexToRgb(s.colour));
  }

  at(t: number): Rgb {
    const x = Math.min(1, Math.max(0, t));
    for (let i = 1; i < this.stops.length; i++) {
      const a = this.stops[i - 1]!;
      const b = this.stops[i]!;
      if (x <= b.at) return mixRgb(this.rgb[i - 1]!, this.rgb[i]!, (x - a.at) / (b.at - a.at || 1));
    }
    return this.rgb[this.rgb.length - 1]!;
  }

  /** CSS colour stops for this ramp squeezed into the span [from, to] of a bar. */
  cssStops(from = 0, to = 1): string {
    return this.stops.map((s) => `${s.colour} ${((from + s.at * (to - from)) * 100).toFixed(1)}%`).join(", ");
  }
}

export function cssGradient(stops: string): string {
  return `linear-gradient(to right, ${stops})`;
}
