/**
 * Splits land into height levels for the painted styles. Level edges sit on a
 * curve rather than at even steps, so lowlands are wide and summits small, as on
 * real relief maps. Level 0 starts at the coast. The fills, the cell colours and
 * the legend all use this one class, so they always agree.
 */
export class LandLevels {
  /**
   * @param count How many levels, the coast level included.
   * @param curve Below 1 widens the low levels and narrows the high ones; 1 gives even steps.
   */
  constructor(
    readonly count = 12,
    readonly curve = 0.5,
  ) {
    if (count < 2) throw new Error("Land needs at least two levels");
  }

  static standard(): LandLevels {
    return new LandLevels();
  }

  /** Where level `i` starts, as a share of the land's height range: 0 for level 0, rising to below 1. */
  start(i: number): number {
    return (i / this.count) ** this.curve;
  }

  /** The height where level `i` starts. */
  height(i: number, seaLevel: number): number {
    return seaLevel + this.start(i) * (1 - seaLevel);
  }

  /** The level a land height falls in, from 0 at the coast to `count - 1`. */
  levelOf(height: number, seaLevel: number): number {
    const t = Math.max(0, (height - seaLevel) / (1 - seaLevel || 1));
    const level = Math.floor(t ** (1 / this.curve) * this.count);
    return Math.min(this.count - 1, level);
  }

  /** Position of a level on a colour ramp: 0 for the coast level, 1 for the highest. */
  position(level: number): number {
    return level / (this.count - 1);
  }
}
