import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { Claim } from "./useClaim";

const mockUseClaim = vi.fn<() => Claim>();

vi.mock("./useClaim", () => ({
  useClaim: () => mockUseClaim(),
}));

import { ClaimView } from "./ClaimView";

const PAYOUT = "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";
const OTHER = "GBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB";
const USDC = "CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABSC4";

function baseClaim(overrides: Partial<Claim> = {}): Claim {
  return {
    locale: "en",
    usdc: { contractId: USDC, issuer: PAYOUT },
    phase: "ready",
    lock: {
      id: 42n,
      sender: OTHER,
      payeeId: "00".repeat(32),
      payout: PAYOUT,
      token: USDC,
      total: 20_000_000n,
      released: 0n,
      returned: 0n,
      tranches: [
        { amount: 10_000_000n, unlockAt: 1_000n, released: false },
        { amount: 10_000_000n, unlockAt: 1_500n, released: false },
      ],
      refHash: "aa".repeat(32),
      createdAt: 500n,
      expiresAt: 10_000n,
      state: "Open",
    },
    now: 2_000n,
    reference: { status: "match", reference: "INV-2026-01" },
    address: PAYOUT,
    isPayout: true,
    connect: vi.fn(),
    busyIndex: null,
    claim: vi.fn(),
    confirmingDecline: false,
    declining: false,
    askDecline: vi.fn(),
    cancelDecline: vi.fn(),
    confirmDecline: vi.fn(),
    error: null,
    receipt: null,
    ...overrides,
  };
}

describe("ClaimView accessibility", () => {
  it("marks loading state with aria-busy and polite role=status", () => {
    mockUseClaim.mockReturnValue(baseClaim({ phase: "loading", lock: null }));
    const html = renderToStaticMarkup(createElement(ClaimView, { lockId: "42" }));
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain('role="status"');
    expect(html).toContain('aria-live="polite"');
  });

  it("announces readFailed and notFound with assertive role=alert", () => {
    mockUseClaim.mockReturnValue(baseClaim({ phase: "readFailed", lock: null }));
    const html = renderToStaticMarkup(createElement(ClaimView, { lockId: "42" }));
    expect(html).toContain('role="alert"');
    expect(html).toContain('aria-live="assertive"');
  });

  it("renders summary landmark, sr-only wallet address, disambiguated tranche labels, and focus rings", () => {
    mockUseClaim.mockReturnValue(baseClaim());
    const html = renderToStaticMarkup(createElement(ClaimView, { lockId: "42" }));
    expect(html).toContain('aria-labelledby="lock-summary-heading"');
    expect(html).toContain('aria-label="Wallet connection"');
    expect(html).toContain(`<span class="sr-only">${PAYOUT}</span>`);
    expect(html).toContain('aria-label="Claim this payment (Payment 1)"');
    expect(html).toContain('aria-label="Claim this payment (Payment 2)"');
    expect(html).toContain("focus-visible:outline-2");
    expect(html).toContain("motion-reduce:transition-none");
  });

  it("renders focusable alertdialog with aria-describedby and focusable error/receipt regions", () => {
    mockUseClaim.mockReturnValue(
      baseClaim({
        confirmingDecline: true,
        error: "pages.claim.errorTx",
        receipt: { kind: "Released", txHash: "abc123", eventIndex: 0 },
      }),
    );
    const html = renderToStaticMarkup(createElement(ClaimView, { lockId: "42" }));
    expect(html).toContain('role="alertdialog"');
    expect(html).toContain('aria-labelledby="decline-confirm-title"');
    expect(html).toContain('aria-describedby="decline-confirm-note"');
    expect(html).toContain('tabindex="-1" role="alert"');
    expect(html).toContain('tabindex="-1" role="status" aria-live="polite"');
  });
});
