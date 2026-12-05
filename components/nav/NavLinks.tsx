"use client";

import { usePathname } from "next/navigation";

export interface NavLinkLabel {
  href: string;
  label: string;
}

const navLinkClass = (active: boolean, variant: "desktop" | "mobile") =>
  `${variant === "mobile" ? "rounded-lg px-3 py-2.5 " : ""}text-sm font-medium transition-colors motion-reduce:transition-none ${
    active ? "text-accent" : "text-ink/70 hover:text-accent"
  }`;

/**
 * The only client part of the primary nav: current-route highlighting. Labels are
 * rendered on the server and passed in, so this island ships no i18n data
 * (roadmap M3-18, issue #41).
 */
export function NavLinks({
  links,
  variant,
}: {
  links: readonly NavLinkLabel[];
  variant: "desktop" | "mobile";
}) {
  const pathname = usePathname();
  return (
    <>
      {links.map((link) => (
        <a
          key={link.href}
          href={link.href}
          aria-current={pathname === link.href ? "page" : undefined}
          className={navLinkClass(pathname === link.href, variant)}
        >
          {link.label}
        </a>
      ))}
    </>
  );
}
