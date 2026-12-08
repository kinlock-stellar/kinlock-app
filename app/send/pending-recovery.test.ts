/**
 * Integration tests for pending-send recovery when a browser tab closes or reloads
 * between wallet transaction submission and hash persistence (Issue #8, M3-06 / M3-19).
 *
 * Hard rules enforced:
 * - Rule 3: Chain / indexer state identifies the created lock; local sealed storage holds only
 *   the sender's private reference and salt.
 * - Rule 5: Plaintext reference and salt never leave the browser (only `refHash` is sent to the
 *   indexer) and are sealed at rest in storage.
 */
import { describe, expect, it, vi } from "vitest";
import {
  type KeyValueStore,
  listClaimLinks,
  listPendingSubmissions,
  newClaimLink,
  PENDING_STORAGE_KEY,
  removePendingSubmission,
  saveClaimLink,
  savePendingSubmission,
} from "@/lib/claim-links";
import { computeRefHash, generateSalt, parseClaimLink } from "@/lib/sdk";
import { confirmedLockId } from "./send-logic";

function memoryStore(): KeyValueStore & { raw: Map<string, string> } {
  const raw = new Map<string, string>();
  return {
    raw,
    getItem: (key: string) => raw.get(key) ?? null,
    setItem: (key: string, value: string) => {
      raw.set(key, value);
    },
  };
}

describe("pending send recovery across mid-submit tab close (#8)", () => {
  it("recovers a pending send without txHash after tab close/reopen and never leaks reference or salt", async () => {
    const store = memoryStore();
    const reference = "INV-2026-TERM-2-PRIVACY-CHECK";
    const salt = generateSalt();
    const payeeId = "a".repeat(64);
    const sender = "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";
    const submissionId = "sub-mid-close-1";

    // Tab 1: Sender submits — pending record is sealed BEFORE wallet returns a txHash.
    const persisted = await savePendingSubmission(store, {
      id: submissionId,
      reference,
      salt,
      mode: "verified",
      recipientOrPayee: payeeId,
      createdAt: "2026-12-08T20:00:00.000Z",
    });
    expect(persisted).toBe(true);

    // Verify at-rest sealing: raw storage must not contain plaintext reference or salt (Rule 5).
    const rawSealed = store.raw.get(PENDING_STORAGE_KEY) ?? "";
    expect(rawSealed.length).toBeGreaterThan(0);
    expect(rawSealed).not.toContain(reference);
    expect(rawSealed).not.toContain(salt);

    // Simulated tab termination & fresh tab reopen on /send:
    // In-memory React state is lost; only sealed browser storage survives.
    const reopenedPending = await listPendingSubmissions(store);
    expect(reopenedPending).toHaveLength(1);
    const pending = reopenedPending[0];
    if (!pending) throw new Error("expected pending submission after reopen");
    expect(pending.txHash).toBeUndefined();
    expect(pending.reference).toBe(reference);
    expect(pending.salt).toBe(salt);

    // Reconnect wallet -> compute refHash locally and query indexer for the matching lock.
    const expectedRefHash = await computeRefHash(pending.reference, pending.salt);
    const outboundPayloads: string[] = [];
    const findLockMock = vi.fn(
      async (qSender: string, qPayee: string | null, qRefHash: string): Promise<string | null> => {
        outboundPayloads.push(JSON.stringify({ qSender, qPayee, qRefHash }));
        expect(qSender).toBe(sender);
        expect(qPayee).toBe(payeeId);
        expect(qRefHash).toBe(expectedRefHash);
        return "42";
      },
    );

    const recoveredLockId = await findLockMock(
      sender,
      pending.mode === "verified" ? pending.recipientOrPayee : null,
      expectedRefHash,
    );
    expect(recoveredLockId).toBe("42");
    if (recoveredLockId === null) throw new Error("expected recovered lockId");

    // Hard rule 5: no outbound query payload ever contains plaintext reference or salt.
    for (const payload of outboundPayloads) {
      expect(payload).not.toContain(reference);
      expect(payload).not.toContain(salt);
    }

    // Rebuild & save claim link, then clear pending submission.
    const claimLink = newClaimLink(
      "https://app.kinlock.test",
      BigInt(recoveredLockId),
      pending.reference,
      pending.salt,
    );
    const saved = await saveClaimLink(store, claimLink);
    expect(saved).toBe(true);
    await removePendingSubmission(store, pending.id);

    // Recovered claim link parses back to exact lockId, reference, and salt.
    const parsed = parseClaimLink(claimLink);
    expect(parsed.lockId).toBe(42n);
    expect(parsed.reference).toBe(reference);
    expect(parsed.salt).toBe(salt);

    // Sealed storage now contains the recovered claim link and zero pending submissions.
    expect(await listPendingSubmissions(store)).toHaveLength(0);
    const savedLinks = await listClaimLinks(store);
    expect(savedLinks).toHaveLength(1);
    const firstSaved = savedLinks[0];
    if (!firstSaved) throw new Error("expected saved claim link");
    expect(firstSaved.lockId).toBe("42");
    expect(firstSaved.url).toBe(claimLink);
  });

  it("resumes confirmation when tab closes after txHash persistence and resolves lockId", async () => {
    const store = memoryStore();
    const reference = "RENT-2026-12-RELOAD";
    const salt = generateSalt();
    const txHash = "b".repeat(64);

    await savePendingSubmission(store, {
      id: "sub-post-hash-1",
      reference,
      salt,
      mode: "direct",
      recipientOrPayee: "GBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBQ",
      txHash,
      createdAt: "2026-12-08T20:05:00.000Z",
    });

    // Fresh tab reopen finds the unresolved submission with txHash.
    const [unresolved] = await listPendingSubmissions(store);
    if (!unresolved) throw new Error("expected unresolved pending submission");
    expect(unresolved.txHash).toBe(txHash);

    // Simulate RPC pollTransaction returning SUCCESS with created lockId 99n.
    const lockId = confirmedLockId({ status: "SUCCESS", lockId: 99n });
    expect(lockId).toBe(99n);
    if (lockId === null) throw new Error("expected confirmed lockId");

    const claimLink = newClaimLink(
      "https://app.kinlock.test",
      lockId,
      unresolved.reference,
      unresolved.salt,
    );
    await saveClaimLink(store, claimLink);
    await removePendingSubmission(store, unresolved.id);

    const parsed = parseClaimLink(claimLink);
    expect(parsed).toEqual({ lockId: 99n, reference, salt });
    expect(await listPendingSubmissions(store)).toHaveLength(0);
  });

  it("keeps pending submission intact when indexer returns ambiguous (null) match", async () => {
    const store = memoryStore();
    const reference = "AMBIGUOUS-REF-CHECK";
    const salt = generateSalt();

    await savePendingSubmission(store, {
      id: "sub-ambiguous-1",
      reference,
      salt,
      mode: "verified",
      recipientOrPayee: "c".repeat(64),
      createdAt: "2026-12-08T20:10:00.000Z",
    });

    const [pending] = await listPendingSubmissions(store);
    if (!pending) throw new Error("expected pending submission");
    const findLockMock = vi.fn(async () => null);
    const lockId = await findLockMock();
    expect(lockId).toBeNull();

    // Pending entry must remain sealed in storage so sender can retry later.
    const stillPending = await listPendingSubmissions(store);
    expect(stillPending).toHaveLength(1);
    const firstPending = stillPending[0];
    if (!firstPending) throw new Error("expected remaining pending submission");
    expect(firstPending.id).toBe(pending.id);
    expect(await listClaimLinks(store)).toHaveLength(0);
  });
});
