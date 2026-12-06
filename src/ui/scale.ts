/** The layout was drawn for this screen (iPad, landscape, in points). */
export const DESIGN_WIDTH = 1024;
export const DESIGN_HEIGHT = 768;
const ROOT_PX = 16;

/**
 * Root font size for a screen: the whole design, which is in rem, shrinks or
 * grows until it fits both ways. 16 on the iPad. Pure.
 */
export function rootSize(width: number, height: number): number {
  if (!(width > 0) || !(height > 0)) return ROOT_PX;
  const scale = Math.min(width / DESIGN_WIDTH, height / DESIGN_HEIGHT);
  return Math.round(ROOT_PX * Math.min(4, Math.max(0.5, scale)) * 100) / 100;
}

/** Text size relative to the default step, for the rail: "1.0×", "0.67×". */
export function sizeLabel(px: number, basePx: number): string {
  const ratio = px / basePx;
  return (Math.round(ratio * 10) === ratio * 10 ? ratio.toFixed(1) : ratio.toFixed(2)) + '×';
}
