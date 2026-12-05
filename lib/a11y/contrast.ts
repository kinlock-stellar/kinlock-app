/**
 * WCAG contrast math for text drawn with a translucent ink over the paper
 * background (AGENTS.md §8.3, roadmap M3-17, issue #38).
 *
 * Both colours are composited in sRGB, the same way the browser does, before
 * relative luminance is computed. `MIN_INK_OPACITY` is the lowest `text-ink/<n>`
 * class allowed for text: at 70% the composite clears 4.5:1 in both colour
 * schemes with room to spare, while 60% (4.54:1 light) passes by 0.04 and 50%
 * (3.30:1 light) fails outright.
 */

export interface Rgb {
  r: number;
  g: number;
  b: number;
}

/** WCAG 2.2 AA minimum for normal-size text. */
export const MIN_TEXT_CONTRAST = 4.5;

/** The lowest ink opacity allowed on text, as a percentage. */
export const MIN_INK_OPACITY = 70;

export function parseHex(hex: string): Rgb {
  const value = hex.trim().replace(/^#/, "");
  const full =
    value.length === 3
      ? value
          .split("")
          .map((c) => c + c)
          .join("")
      : value;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) {
    throw new Error(`not a 6-digit hex colour: ${hex}`);
  }
  return {
    r: Number.parseInt(full.slice(0, 2), 16),
    g: Number.parseInt(full.slice(2, 4), 16),
    b: Number.parseInt(full.slice(4, 6), 16),
  };
}

/** Alpha-composite `foreground` at `opacity` (0-1) over `background`. */
export function composite(foreground: Rgb, background: Rgb, opacity: number): Rgb {
  const mix = (fg: number, bg: number) => Math.round(fg * opacity + bg * (1 - opacity));
  return {
    r: mix(foreground.r, background.r),
    g: mix(foreground.g, background.g),
    b: mix(foreground.b, background.b),
  };
}

function channelLuminance(channel: number): number {
  const c = channel / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

export function relativeLuminance(color: Rgb): number {
  return (
    0.2126 * channelLuminance(color.r) +
    0.7152 * channelLuminance(color.g) +
    0.0722 * channelLuminance(color.b)
  );
}

export function contrastRatio(a: Rgb, b: Rgb): number {
  const [lighter, darker] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x);
  return ((lighter as number) + 0.05) / ((darker as number) + 0.05);
}

/** Contrast of `ink` at `opacityPercent` over `paper`, rounded to 2 decimals. */
export function inkContrast(ink: string, paper: string, opacityPercent: number): number {
  const background = parseHex(paper);
  const text = composite(parseHex(ink), background, opacityPercent / 100);
  return Math.round(contrastRatio(text, background) * 100) / 100;
}
