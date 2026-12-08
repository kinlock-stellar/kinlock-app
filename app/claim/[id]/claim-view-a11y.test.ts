import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { hasMessage, t } from "@/lib/i18n/messages";

const source = readFileSync(resolve(process.cwd(), "app/claim/[id]/ClaimView.tsx"), "utf8");

describe("ClaimView accessibility contract", () => {
  it("uses localized i18n keys for all newly added landmark and wallet labels", () => {
    expect(hasMessage("pages.claim.summaryHeading")).toBe(true);
    expect(hasMessage("pages.claim.walletSectionLabel")).toBe(true);
    expect(t("pages.claim.summaryHeading")).toBe("Payment details");
    expect(t("pages.claim.walletSectionLabel")).toBe("Wallet connection");
  });

  it("sets aria-busy while loading and distinguishes error alerts from polite status", () => {
    expect(source).toContain('aria-busy={c.phase === "loading"}');
    expect(source).toContain(
      'const isPhaseError = c.phase === "notFound" || c.phase === "readFailed"',
    );
    expect(source).toContain('role={isPhaseError ? "alert" : "status"}');
    expect(source).toContain('aria-live={isPhaseError ? "assertive" : "polite"}');
  });

  it("provides landmarks, sr-only wallet address, disambiguated tranche labels, and focus rings", () => {
    expect(source).toContain('aria-labelledby="lock-summary-heading"');
    expect(source).toContain('aria-label={t("pages.claim.walletSectionLabel")}');
    expect(source).toContain('<span className="sr-only">{c.address}</span>');
    expect(source).toContain(
      'aria-label={`${t("pages.claim.release")} (${t("pages.claim.trancheLabel")} ${i + 1})`}',
    );
    expect(source).toContain("aria-busy={c.busyIndex === i}");
    expect(source).toContain("focus-visible:outline-2");
    expect(source).toContain("motion-reduce:transition-none");
  });

  it("manages focus for alertdialog, error alerts, receipt status, and cancel restoration", () => {
    expect(source).toContain('role="alertdialog"');
    expect(source).toContain('aria-labelledby="decline-confirm-title"');
    expect(source).toContain('aria-describedby="decline-confirm-note"');
    expect(source).toContain("if (c.error) errorRef.current?.focus();");
    expect(source).toContain("if (c.receipt) receiptRef.current?.focus();");
    expect(source).toContain("triggerRef.current?.focus();");
  });
});
