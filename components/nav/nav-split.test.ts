import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The site header is mounted in the root layout, so anything client-side in it
 * ships on every route (AGENTS.md §8.3, roadmap M3-18, issue #41). This pins the
 * server/client boundary: the header itself must stay a server component, and
 * only the two named islands may carry `"use client"`.
 */
const read = (file: string) => readFileSync(join("components", "nav", file), "utf8");

const clientDirective = (source: string) => /^\s*["']use client["'];?/m.test(source);

describe("site header server/client boundary", () => {
  it("keeps SiteHeader server-rendered", () => {
    const header = read("SiteHeader.tsx");
    expect(clientDirective(header)).toBe(false);
    expect(header).not.toMatch(/from "next\/navigation"/);
    expect(header).not.toMatch(/from "react"/);
    expect(header).not.toMatch(/usePathname|useState|useEffect|useId/);
  });

  it("mounts exactly the two small client islands", () => {
    const header = read("SiteHeader.tsx");
    expect(header).toMatch(/from "\.\/NavLinks"/);
    expect(header).toMatch(/from "\.\/NavMenu"/);
  });

  it("marks each island as a client component", () => {
    expect(clientDirective(read("NavLinks.tsx"))).toBe(true);
    expect(clientDirective(read("NavMenu.tsx"))).toBe(true);
  });

  it("passes rendered labels, not translation keys, into the islands", () => {
    const header = read("SiteHeader.tsx");
    expect(header).toMatch(/label: t\(link\.key\)/);
    expect(header).toMatch(/label: t\("nav\.docs"\)/);
    expect(header).toMatch(/label: t\("nav\.github"\)/);
  });
});
