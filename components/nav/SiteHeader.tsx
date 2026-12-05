import { t } from "@/lib/i18n/messages";
import { type NavLinkLabel, NavLinks } from "./NavLinks";
import { NavMenu } from "./NavMenu";

const LINKS = [
  { href: "/send", key: "nav.send" as const },
  { href: "/request", key: "nav.request" as const },
  { href: "/verify", key: "nav.verify" as const },
];

/**
 * Persistent site header: brand, primary nav, and two separately-styled,
 * separately-destined buttons for the docs site and the GitHub repos (roadmap:
 * docs/site-polish). Collapses to a disclosure menu below `md`.
 *
 * This is a server component: only `NavLinks` (current-route highlighting) and
 * `NavMenu` (the mobile toggle and panel) are client islands, so the header's
 * markup and labels no longer ship to the browser as JavaScript on every route
 * (roadmap M3-18, issue #41).
 */
export function SiteHeader() {
  const links: NavLinkLabel[] = LINKS.map((link) => ({
    href: link.href,
    label: t(link.key),
  }));

  return (
    <header className="relative border-b border-line">
      <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4">
        <a href="/" className="flex items-center gap-2 font-semibold tracking-tight">
          <svg viewBox="0 0 1024 1024" className="h-6 w-6 fill-accent" aria-hidden="true">
            <mask id="header-lock-mask">
              <rect width="1024" height="1024" fill="white" />
              <rect x="452" y="570" width="120" height="120" rx="18" fill="black" />
            </mask>
            <g mask="url(#header-lock-mask)">
              <rect x="184" y="420" width="656" height="420" rx="72" />
              <path
                d="M332 430V330A180 180 0 0 1 692 330V430"
                fill="none"
                stroke="currentColor"
                strokeWidth="96"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </g>
          </svg>
          {t("app.name")}
        </a>

        <nav className="hidden items-center gap-6 md:flex" aria-label={t("app.name")}>
          <NavLinks links={links} variant="desktop" />
          <span className="h-4 w-px bg-line" aria-hidden="true" />
          <a
            href="https://kinlock-org.github.io"
            className="rounded-full border border-line px-4 py-1.5 text-sm font-medium text-ink transition-colors motion-reduce:transition-none hover:border-accent hover:text-accent"
          >
            {t("nav.docs")}
          </a>
          <a
            href="https://github.com/Kinlock-Org"
            className="rounded-full bg-ink/5 px-4 py-1.5 text-sm font-medium text-ink transition-colors motion-reduce:transition-none hover:bg-ink/10"
          >
            {t("nav.github")}
          </a>
        </nav>

        <NavMenu
          links={links}
          docs={{ href: "https://kinlock-org.github.io", label: t("nav.docs") }}
          github={{ href: "https://github.com/Kinlock-Org", label: t("nav.github") }}
          appName={t("app.name")}
          openMenuLabel={t("nav.openMenu")}
          closeMenuLabel={t("nav.closeMenu")}
        />
      </div>
    </header>
  );
}
