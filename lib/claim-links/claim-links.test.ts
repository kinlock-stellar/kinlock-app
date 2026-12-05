import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import {
  exportClaimLinks,
  getPendingSubmission,
  type KeyValueStore,
  listClaimLinks,
  listPendingSubmissions,
  newClaimLink,
  PENDING_STORAGE_KEY,
  removeClaimLink,
  removePendingSubmission,
  STORAGE_KEY,
  saveClaimLink,
  savePendingSubmission,
} from "./index";

const SALT = "AAECAwQFBgcICQoLDA0ODw"; // 16 bytes, base64url
const ORIGIN = "https://app.example";

function memoryStore(): KeyValueStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
}

describe("claim links (browser-only, sealed storage)", () => {
  it("puts the reference and salt only in the fragment", () => {
    const url = newClaimLink(ORIGIN, 7n, "INV-42", SALT);
    const u = new URL(url);
    expect(u.pathname).toBe("/claim/7");
    expect(u.search).toBe("");
    expect(u.hash).toContain("r=INV-42");
    expect(u.hash).toContain(`s=${SALT}`);
  });

  it("saves, lists newest first, replaces per lock, and removes", async () => {
    const store = memoryStore();
    await saveClaimLink(
      store,
      newClaimLink(ORIGIN, 1n, "A", SALT),
      new Date("2026-10-07T10:00:00Z"),
    );
    await saveClaimLink(
      store,
      newClaimLink(ORIGIN, 2n, "B", SALT),
      new Date("2026-10-07T11:00:00Z"),
    );
    await saveClaimLink(
      store,
      newClaimLink(ORIGIN, 1n, "A2", SALT),
      new Date("2026-10-07T12:00:00Z"),
    );
    const links = await listClaimLinks(store);
    expect(links.map((l) => l.lockId)).toEqual(["1", "2"]);
    expect(links[0]?.url).toContain("r=A2");
    await removeClaimLink(store, "1");
    expect((await listClaimLinks(store)).map((l) => l.lockId)).toEqual(["2"]);
  });

  it("never writes the reference or salt to storage in plain text", async () => {
    const store = memoryStore();
    expect(await saveClaimLink(store, newClaimLink(ORIGIN, 9n, "RENT-OCT", SALT))).toBe(true);
    const raw = store.data.get(STORAGE_KEY) ?? "";
    // Sealed envelope: a leaked copy of this value must not reveal a claim link.
    expect(raw.startsWith("{")).toBe(true);
    expect(raw).not.toContain("RENT-OCT");
    expect(raw).not.toContain(SALT);
    expect(raw).not.toContain("#r=");
    // It still reads back in this browser.
    expect((await listClaimLinks(store))[0]?.url).toContain("#r=RENT-OCT");
  });

  it("reads links saved before encryption (plain JSON) instead of losing them", async () => {
    const store = memoryStore();
    store.setItem(
      STORAGE_KEY,
      JSON.stringify([
        {
          lockId: "4",
          url: newClaimLink(ORIGIN, 4n, "OLD", SALT),
          savedAt: "2026-10-07T10:00:00Z",
        },
      ]),
    );
    expect((await listClaimLinks(store)).map((l) => l.lockId)).toEqual(["4"]);
  });

  it("ignores corrupt or foreign data instead of failing", async () => {
    const store = memoryStore();
    store.setItem(STORAGE_KEY, "{not json");
    expect(await listClaimLinks(store)).toEqual([]);
    store.setItem(
      STORAGE_KEY,
      JSON.stringify([
        {
          lockId: "3",
          url: `https://evil.example/claim/4#r=x&s=${SALT}`,
          savedAt: "2026-10-07T00:00:00Z",
        },
        { lockId: "5", url: "not a url", savedAt: "2026-10-07T00:00:00Z" },
      ]),
    );
    expect(await listClaimLinks(store)).toEqual([]);
  });

  it("drops links older than 90 days", async () => {
    const store = memoryStore();
    await saveClaimLink(
      store,
      newClaimLink(ORIGIN, 6n, "STALE", SALT),
      new Date("2026-10-07T10:00:00Z"),
    );
    expect(await listClaimLinks(store, new Date("2026-10-07T10:00:00Z"))).toHaveLength(1);
    expect(await listClaimLinks(store, new Date("2027-01-06T00:00:00Z"))).toEqual([]);
  });

  it("reports when storage refuses a write (e.g. quota)", async () => {
    const store: KeyValueStore = {
      getItem: () => null,
      setItem: () => {
        throw new Error("QuotaExceededError");
      },
    };
    expect(await saveClaimLink(store, newClaimLink(ORIGIN, 1n, "A", SALT))).toBe(false);
  });

  it("exports a self-describing file of the saved links", async () => {
    const store = memoryStore();
    await saveClaimLink(
      store,
      newClaimLink(ORIGIN, 9n, "RENT-OCT", SALT),
      new Date("2026-10-07T10:00:00Z"),
    );
    const file = JSON.parse(await exportClaimLinks(store, new Date("2026-10-07T12:00:00Z")));
    expect(file).toMatchObject({
      kind: "kinlock-claim-links",
      version: 1,
      exportedAt: "2026-10-07T12:00:00.000Z",
    });
    expect(file.links).toHaveLength(1);
    expect(file.links[0].url).toContain("#r=RENT-OCT");
  });

  it("saves, retrieves, lists, and removes pending submissions safely in browser storage", async () => {
    const store = memoryStore();
    const sub1 = {
      id: "sub-1",
      reference: "INV-1",
      salt: SALT,
      mode: "verified" as const,
      recipientOrPayee: "payee-1",
      createdAt: "2026-10-07T10:00:00Z",
    };
    const sub2 = {
      id: "sub-2",
      reference: "INV-2",
      salt: SALT,
      mode: "direct" as const,
      recipientOrPayee: "GABC...",
      txHash: "11".repeat(32),
      createdAt: "2026-10-07T11:00:00Z",
    };
    expect(await savePendingSubmission(store, sub1)).toBe(true);
    expect(await savePendingSubmission(store, sub2)).toBe(true);

    const list = await listPendingSubmissions(store);
    expect(list.map((s) => s.id)).toEqual(["sub-2", "sub-1"]);

    expect((await getPendingSubmission(store, "sub-1"))?.reference).toBe("INV-1");
    expect((await getPendingSubmission(store, "11".repeat(32)))?.reference).toBe("INV-2");
    expect((await getPendingSubmission(store))?.id).toBe("sub-2");

    // The salt of a pending send is sealed too.
    const raw = store.data.get(PENDING_STORAGE_KEY) ?? "";
    expect(raw).not.toContain("INV-1");
    expect(raw).not.toContain(SALT);

    await removePendingSubmission(store, "11".repeat(32));
    expect((await listPendingSubmissions(store)).map((s) => s.id)).toEqual(["sub-1"]);

    await removePendingSubmission(store, "sub-1");
    expect(await listPendingSubmissions(store)).toEqual([]);

    store.setItem(PENDING_STORAGE_KEY, "invalid-json");
    expect(await listPendingSubmissions(store)).toEqual([]);
    expect(await getPendingSubmission(store)).toBeNull();

    const failingStore: KeyValueStore = {
      getItem: () => null,
      setItem: () => {
        throw new Error("QuotaExceeded");
      },
    };
    expect(await savePendingSubmission(failingStore, sub1)).toBe(false);
  });

  it("never touches the network", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const store = memoryStore();
    await saveClaimLink(store, newClaimLink(ORIGIN, 1n, "A", SALT));
    await listClaimLinks(store);
    await exportClaimLinks(store);
    await removeClaimLink(store, "1");
    expect(fetchSpy).not.toHaveBeenCalled();
    // And the module has no network code to begin with.
    for (const file of ["./index.ts", "./at-rest.ts"]) {
      const source = readFileSync(new URL(file, import.meta.url), "utf8");
      for (const api of [
        "fetch(",
        "XMLHttpRequest",
        "sendBeacon",
        "WebSocket",
        "EventSource",
        "console.",
      ]) {
        expect(source, `${file}: ${api}`).not.toContain(api);
      }
    }
  });
});
