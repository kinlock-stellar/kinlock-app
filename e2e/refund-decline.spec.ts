/**
 * Playwright E2E coverage for payee decline (`/claim/[id]`) and sender refund (`/locks/[id]`).
 * Issue #12 — Roadmap M3-08, M3-10, M3-19.
 *
 * Uses the same test-only keypair wallet adapter as `e2e/happy-path.spec.ts`
 * (`NEXT_PUBLIC_E2E_TEST_MODE=1`). When `E2E_SENDER_SECRET` / `E2E_PAYEE_SECRET` are absent
 * (e.g. unprivileged PR CI runs), signed testnet scenarios skip cleanly without failing
 * `e2e/claim-fragment-privacy.spec.ts`.
 */
import { expect, type Page, test } from "@playwright/test";

const PAYEE_ID = "d7b0001ebab9392f569b5cfc868803f517120926c8903fa9089c2e0d3f87f206";
const HAS_SIGNING_SECRETS = Boolean(process.env.E2E_SENDER_SECRET && process.env.E2E_PAYEE_SECRET);

async function withTestWallet(page: Page, secret: string) {
  await page.addInitScript((s) => {
    (window as unknown as { __KINLOCK_E2E_TEST_SECRET__?: string }).__KINLOCK_E2E_TEST_SECRET__ = s;
  }, secret);
}

test.setTimeout(120_000);

test.describe("refund and decline E2E paths (#12)", () => {
  test("payee declines an open lock via /claim/[id] and sender sees Declined state on /locks/[id]", async ({
    browser,
  }) => {
    test.skip(
      !HAS_SIGNING_SECRETS,
      "Requires E2E_SENDER_SECRET and E2E_PAYEE_SECRET (runs in e2e-signed workflow)",
    );

    const senderSecret = process.env.E2E_SENDER_SECRET ?? "";
    const payeeSecret = process.env.E2E_PAYEE_SECRET ?? "";
    const senderContext = await browser.newContext();
    const payeeContext = await browser.newContext();
    const sender = await senderContext.newPage();
    const payee = await payeeContext.newPage();
    await withTestWallet(sender, senderSecret);
    await withTestWallet(payee, payeeSecret);

    const reference = `e2e-decline-${Date.now()}`;
    const today = new Date().toISOString().slice(0, 10);

    // 1. Payee creates a request link and sender locks funds.
    await payee.goto("/request");
    await payee.getByLabel("Who is being paid").selectOption({ value: PAYEE_ID });
    await payee.getByLabel("Payment reference").fill(reference);
    await payee.getByLabel("Amount (USDC)").fill("1");
    await payee.getByLabel("Can be claimed from (UTC date)").fill(today);
    await payee.getByRole("button", { name: "Create link" }).click();
    const requestLink = await payee.locator("output").textContent();
    expect(requestLink).toBeTruthy();

    const sendPath =
      new URL(requestLink as string).pathname + new URL(requestLink as string).search;
    await sender.goto(sendPath);
    await sender.getByRole("button", { name: "Connect wallet" }).click();
    await expect(sender.getByRole("button", { name: "Connect wallet" })).not.toBeVisible();
    await sender.getByRole("button", { name: "Check and review" }).click();
    const acknowledge = sender.getByLabel(/I've read the warnings above/);
    if (await acknowledge.isVisible().catch(() => false)) await acknowledge.check();
    await sender.getByRole("button", { name: "Lock and send" }).click();
    await expect(sender.getByRole("heading", { name: "Payment locked" })).toBeVisible({
      timeout: 30_000,
    });
    const claimLink = await sender.locator("output").textContent();
    expect(claimLink).toBeTruthy();

    // 2. Payee opens /claim/[id], verifies reference, and declines with confirmation prompt.
    const claimUrl = new URL(claimLink as string);
    const lockId = claimUrl.pathname.split("/").pop();
    expect(lockId).toBeTruthy();

    await payee.goto(claimUrl.pathname + claimUrl.hash);
    await expect(payee.getByText("The reference in this link matches")).toBeVisible();
    await payee.getByRole("button", { name: "Connect wallet" }).click();
    await payee.getByRole("button", { name: "Return the remaining money to the sender" }).click();
    await expect(payee.getByText("Return the remaining money?")).toBeVisible();
    await payee.getByRole("button", { name: "Yes, return it" }).click();
    await expect(payee.getByText("The remaining money was returned to the sender.")).toBeVisible({
      timeout: 30_000,
    });

    // 3. /locks/[id] reflects Declined state from chain truth and closes refund controls.
    await sender.goto(`/locks/${lockId}`);
    await expect(sender.getByText("Returned to the sender")).toBeVisible({ timeout: 20_000 });
    await expect(
      sender.getByText("This lock is closed; there is nothing to refund."),
    ).toBeVisible();

    await senderContext.close();
    await payeeContext.close();
  });

  test("sender refunds an eligible lock via /locks/[id] and sees Refunded state", async ({
    browser,
  }) => {
    const refundableLockId = process.env.E2E_REFUNDABLE_LOCK_ID;
    test.skip(
      !HAS_SIGNING_SECRETS || !refundableLockId,
      "Requires E2E_SENDER_SECRET and E2E_REFUNDABLE_LOCK_ID",
    );

    const senderSecret = process.env.E2E_SENDER_SECRET ?? "";
    const senderContext = await browser.newContext();
    const sender = await senderContext.newPage();
    await withTestWallet(sender, senderSecret);

    await sender.goto(`/locks/${refundableLockId}`);
    await expect(sender.getByRole("heading", { name: "Refund" })).toBeVisible({ timeout: 15_000 });
    await sender.getByRole("button", { name: "Connect wallet" }).click();
    await sender.getByRole("button", { name: "Refund to my wallet" }).click();
    await expect(sender.getByText("The money was returned to your wallet.")).toBeVisible({
      timeout: 30_000,
    });
    await expect(sender.getByText("Refunded to the sender")).toBeVisible({ timeout: 20_000 });

    await senderContext.close();
  });
});
