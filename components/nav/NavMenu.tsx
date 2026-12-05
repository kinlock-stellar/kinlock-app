"use client";

import { usePathname } from "next/navigation";
import { useEffect, useId, useState } from "react";
import { type NavLinkLabel, NavLinks } from "./NavLinks";

/**
 * The mobile disclosure menu: the only interactive part of the site header. The
 * header itself stays a server component, so this island is what a first-time
 * visitor downloads instead of the whole header (roadmap M3-18, issue #41).
 */
export function NavMenu({
  links,
  docs,
  github,
  appName,
  openMenuLabel,
  closeMenuLabel,
}: {
  links: readonly NavLinkLabel[];
  docs: NavLinkLabel;
  github: NavLinkLabel;
  appName: string;
  openMenuLabel: string;
  closeMenuLabel: string;
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const menuId = useId();

  // biome-ignore lint/correctness/useExhaustiveDependencies: closes the menu on route change
  useEffect(() => setOpen(false), [pathname]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls={menuId}
        aria-label={open ? closeMenuLabel : openMenuLabel}
        className="flex h-10 w-10 items-center justify-center md:hidden"
      >
        <span className="relative block h-3.5 w-5" aria-hidden="true">
          <span
            className={`absolute inset-x-0 top-0 h-0.5 rounded-full bg-ink transition-transform motion-reduce:transition-none ${
              open ? "translate-y-[6px] rotate-45" : ""
            }`}
          />
          <span
            className={`absolute inset-x-0 top-1/2 h-0.5 -translate-y-1/2 rounded-full bg-ink transition-opacity motion-reduce:transition-none ${
              open ? "opacity-0" : "opacity-100"
            }`}
          />
          <span
            className={`absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-ink transition-transform motion-reduce:transition-none ${
              open ? "-translate-y-[6px] -rotate-45" : ""
            }`}
          />
        </span>
      </button>

      {open ? (
        <nav
          id={menuId}
          aria-label={appName}
          className="menu-panel absolute inset-x-0 top-full z-10 flex flex-col gap-1 border-b border-line bg-paper p-4 shadow-sm md:hidden"
        >
          <NavLinks links={links} variant="mobile" />
          <div className="mt-2 flex flex-col gap-2 border-t border-line pt-3">
            <a
              href={docs.href}
              className="rounded-full border border-line px-4 py-2 text-center text-sm font-medium text-ink"
            >
              {docs.label}
            </a>
            <a
              href={github.href}
              className="rounded-full bg-ink/5 px-4 py-2 text-center text-sm font-medium text-ink"
            >
              {github.label}
            </a>
          </div>
        </nav>
      ) : null}
    </>
  );
}
