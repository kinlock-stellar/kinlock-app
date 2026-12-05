import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  composite,
  contrastRatio,
  inkContrast,
  MIN_INK_OPACITY,
  MIN_TEXT_CONTRAST,
  parseHex,
  type Rgb,
  relativeLuminance,
} from "./contrast";

/**
 * Contrast is required, not polish (AGENTS.md §8.3, roadmap M3-17, issue #38).
 * These tests compute the real ratios from the tokens in `app/globals.css`, so a
 * token change or a lower `text-ink/<n>` class fails here instead of shipping.
 */

interface Scheme {
  ink: string;
  paper: string;
}

const roots = ["app", "components"];

const sourceFiles = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return path.endsWith(".tsx") ? [path] : [];
  });

const scheme = (block: string): Scheme => {
  const ink = block.match(/--ink:\s*(#[0-9a-fA-F]{6})\b/);
  const paper = block.match(/--paper:\s*(#[0-9a-fA-F]{6})\b/);
  if (!ink || !paper) throw new Error("missing --ink/--paper in a :root block");
  return { ink: ink[1] as string, paper: paper[1] as string };
};

const colours = (source: string): { light: Scheme; dark: Scheme } => {
  const light = source.match(/:root\s*\{([\s\S]*?)\}/);
  const dark = source.match(
    /@media\s*\(prefers-color-scheme:\s*dark\)\s*\{\s*:root\s*\{([\s\S]*?)\}/,
  );
  if (!light || !dark) throw new Error("missing :root or dark-mode :root in globals.css");
  return { light: scheme(light[1] as string), dark: scheme(dark[1] as string) };
};

describe("WCAG contrast helpers", () => {
  it("scores black on white at 21:1 and a colour against itself at 1:1", () => {
    const black: Rgb = { r: 0, g: 0, b: 0 };
    const white: Rgb = { r: 255, g: 255, b: 255 };
    expect(contrastRatio(black, white)).toBeCloseTo(21, 2);
    expect(contrastRatio(black, black)).toBeCloseTo(1, 5);
  });

  it("parses shorthand and full hex colours", () => {
    expect(parseHex("#000")).toEqual({ r: 0, g: 0, b: 0 });
    expect(parseHex("#ffffff")).toEqual({ r: 255, g: 255, b: 255 });
  });

  it("composites a translucent ink over the paper", () => {
    expect(composite({ r: 0, g: 0, b: 0 }, { r: 255, g: 255, b: 255 }, 0.5)).toEqual({
      r: 128,
      g: 128,
      b: 128,
    });
  });

  it("orders luminance so the lighter colour is always the numerator", () => {
    const ink = parseHex("#141a17");
    const paper = parseHex("#f6f7f5");
    expect(relativeLuminance(paper)).toBeGreaterThan(relativeLuminance(ink));
    expect(contrastRatio(ink, paper)).toBeCloseTo(contrastRatio(paper, ink), 10);
  });
});

describe("text ink opacities", () => {
  const css = readFileSync(join("app", "globals.css"), "utf8");
  const schemes = colours(css);

  it("keeps the lowest allowed opacity above AA in both colour schemes", () => {
    for (const name of ["light", "dark"] as const) {
      const { ink, paper } = schemes[name];
      const ratio = inkContrast(ink, paper, MIN_INK_OPACITY);
      expect(ratio, `${name} ${MIN_INK_OPACITY}%`).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
    }
  });

  it("would catch the opacities issue #38 found", () => {
    // Pinned so the guard cannot be "fixed" by loosening the helper later.
    const { ink, paper } = schemes.light;
    expect(inkContrast(ink, paper, 50)).toBeLessThan(MIN_TEXT_CONTRAST);
    expect(inkContrast(ink, paper, 60)).toBeGreaterThan(MIN_TEXT_CONTRAST);
    expect(inkContrast(ink, paper, 60)).toBeLessThan(MIN_TEXT_CONTRAST + 0.1);
  });

  it("only uses ink opacities at or above the minimum", () => {
    const files = roots.flatMap(sourceFiles);
    expect(files.length).toBeGreaterThan(20);
    let count = 0;
    for (const file of files) {
      for (const match of readFileSync(file, "utf8").matchAll(/text-ink\/(\d+)/g)) {
        const opacity = Number(match[1]);
        count += 1;
        expect(
          opacity,
          `${file} uses text-ink/${opacity}, below ${MIN_INK_OPACITY}`,
        ).toBeGreaterThanOrEqual(MIN_INK_OPACITY);
      }
    }
    expect(count).toBeGreaterThan(0);
  });
});
