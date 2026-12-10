/** The layout was drawn for this screen (iPad, landscape, in points). */
export const DESIGN_WIDTH = 1024;
export const DESIGN_HEIGHT = 768;
const ROOT_PX = 16;
/** A screen whose shorter side is under this many points is a phone. */
const PHONE_SIDE = 500;

/**
 * A phone gets its own, compact layout: the design does not shrink to fit
 * (the buttons would be half their size), the controls move under the lyrics.
 */
export function isCompact(width: number, height: number): boolean {
  return width > 0 && height > 0 && Math.min(width, height) < PHONE_SIDE;
}

/**
 * Root font size for a screen: the whole design, which is in rem, shrinks or
 * grows until it fits both ways. 16 on the iPad. A screen held upright is
 * measured against the design turned upright: the same iPad keeps the same
 * sizes both ways, and the layout, not the scale, takes up the difference.
 * A phone is not scaled at all: targets keep the size they have on the iPad. Pure.
 */
export function rootSize(width: number, height: number): number {
  if (!(width > 0) || !(height > 0) || isCompact(width, height)) return ROOT_PX;
  const upright = height > width;
  const scale = Math.min(width / (upright ? DESIGN_HEIGHT : DESIGN_WIDTH), height / (upright ? DESIGN_WIDTH : DESIGN_HEIGHT));
  return Math.round(ROOT_PX * Math.min(4, Math.max(0.5, scale)) * 100) / 100;
}

/** Text size relative to the default step, for the rail: "1.0×", "0.67×". */
export function sizeLabel(px: number, basePx: number): string {
  const ratio = px / basePx;
  return (Math.round(ratio * 10) === ratio * 10 ? ratio.toFixed(1) : ratio.toFixed(2)) + '×';
}
