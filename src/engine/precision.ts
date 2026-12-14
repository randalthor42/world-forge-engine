/**
 * Stored values are rounded to a fixed number of decimals. This keeps save
 * files short and readable, and a rounded number survives a JSON round trip
 * exactly. Rounding happens during generation, so the world in memory and the
 * world in the file are the same.
 */
export const POSITION_DECIMALS = 3;
export const VALUE_DECIMALS = 6;

export function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}
