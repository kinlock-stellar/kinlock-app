/**
 * Deterministic state-transition & UI-copy tests complementing `e2e/refund-decline.spec.ts`
 * (Issue #12 — M3-08, M3-10, M3-19). Runs offline in PR CI without testnet signing secrets.
 */
import type { Lock, Payee } from "@kinlock/sdk";
import { describe, expect, it } from "vitest";
import en from "@/messages/en.json";
import { refundEligibility } from "./refund";

const baseLock = (over: Partial<Lock> = {}): Lock => ({
  id: 77n,
  sender: "GBBUI4N57S3TBUZTUKQPKWY5DERT2ZHQN4LLQZ747W7CD5HU3FGHWDH3",
  payeeId: "44".repeat(32),
  payout: "GCLMHF7LAR34TSELDNEREYPTNE4K7MMESPS62WXE7ZDLPWIJUF3MC5QM",
  token: "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA",
  total: 20_000_000n,
  released: 10_000_000n,
  returned: 0n,
  refHash: "ab".repeat(32),
  tranches: [
    { amount: 10_000_000n, unlockAt: 1_000n, released: true },
    { amount: 10_000_000n, unlockAt: 5_000n, released: false },
  ],
  expiresAt: 10_000n,
  state: "Open",
  createdAt: 500n,
  ...over,
});

const activePayee: Payee = {
  payout: "GCLMHF7LAR34TSELDNEREYPTNE4K7MMESPS62WXE7ZDLPWIJUF3MC5QM",
  category: "School",
  status: "Active",
  statusChangedAt: 500n,
  attester: "GCZRNEOGZH7FVJTA4OQN2YQ5LMS7LSV2GP7PWJFC73SMSLPA56DRAPQT",
  metaHash: "cd".repeat(32),
  registeredAt: 500n,
};

describe("refund and decline flow invariants (#12)", () => {
  it("disables refund immediately once payee declines a partially-released lock", () => {
    const openBeforeDecline = baseLock({ state: "Open" });
    expect(refundEligibility(openBeforeDecline, activePayee, 10_000n)).toEqual({
      allowed: true,
      reason: "Expired",
    });

    const afterDecline = baseLock({
      state: "Declined",
      released: 10_000_000n,
      returned: 10_000_000n,
    });
    expect(refundEligibility(afterDecline, activePayee, 10_000n)).toEqual({
      allowed: false,
      from: null,
    });
  });

  it("allows sender refund of unclaimed remainder at exact expiresAt and closes once Refunded", () => {
    const expiredOpen = baseLock({ state: "Open", expiresAt: 10_000n });
    expect(refundEligibility(expiredOpen, activePayee, 9_999n)).toEqual({
      allowed: false,
      from: 10_000n,
    });
    expect(refundEligibility(expiredOpen, activePayee, 10_000n)).toEqual({
      allowed: true,
      reason: "Expired",
    });

    const afterRefund = baseLock({
      state: "Refunded",
      released: 10_000_000n,
      returned: 10_000_000n,
    });
    expect(refundEligibility(afterRefund, activePayee, 10_001n)).toEqual({
      allowed: false,
      from: null,
    });
  });

  it("pins decline and refund UI labels used by e2e/refund-decline.spec.ts", () => {
    expect(en.pages.claim.decline).toBe("Return the remaining money to the sender");
    expect(en.pages.claim.declineConfirmTitle).toBe("Return the remaining money?");
    expect(en.pages.claim.declineConfirm).toBe("Yes, return it");
    expect(en.pages.claim.declined).toBe("The remaining money was returned to the sender.");
    expect(en.pages.lock.refundHeading).toBe("Refund");
    expect(en.pages.lock.refund).toBe("Refund to my wallet");
    expect(en.pages.lock.refunded).toBe("The money was returned to your wallet.");
    expect(en.pages.lock.refundNever).toBe("This lock is closed; there is nothing to refund.");
  });
});
