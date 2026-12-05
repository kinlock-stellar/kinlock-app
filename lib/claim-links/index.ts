/**
 * [sec] Browser-only storage and export of the sender's claim links. Roadmap M3-07.
 * Claim links contain the reference and salt in the URL fragment: they must NEVER be sent to a
 * server, logged, or passed to third-party scripts (hard rule 5). This module only touches the
 * Storage it is given (localStorage in the browser); it has no network code, and a test checks
 * that it stays that way. Values are sealed with WebCrypto before they touch storage, so a
 * leaked localStorage copy doesn't leak claim links (`./at-rest.ts`). If the browser's storage
 * is cleared, the links are gone: there is no server copy by design (ARCHITECTURE.md §5.2, E21),
 * which is why export exists.
 */
import { z } from "zod";
import { buildClaimLink, parseClaimLink } from "@/lib/sdk";
import { open, seal } from "./at-rest";

export interface SavedClaimLink {
  lockId: string;
  url: string;
  savedAt: string;
}

/** Versioned key: a format change gets a new key instead of misreading old data. */
export const STORAGE_KEY = "kinlock.claimLinks.v1";

/** Saved links older than this are dropped: a claim link that old has expired anyway. */
const MAX_SAVED_AGE_MS = 90 * 24 * 60 * 60 * 1000;

const Saved = z.array(
  z.object({ lockId: z.string().regex(/^[1-9]\d*$/), url: z.string(), savedAt: z.string() }),
);

/** The subset of the Web Storage API used here, so tests can pass an in-memory store. */
export type KeyValueStore = Pick<Storage, "getItem" | "setItem">;

/** localStorage, or null where it isn't available (server render, privacy modes). */
export function browserStore(): KeyValueStore | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

/** Build the claim link for a new lock. The reference and salt go only into the fragment. */
export function newClaimLink(
  origin: string,
  lockId: bigint,
  reference: string,
  salt: string,
): string {
  return buildClaimLink(origin, { lockId, reference, salt });
}

/** Decrypts a stored value. Data saved before encryption was plain JSON ("[" for a list). */
async function readJson(store: KeyValueStore, key: string): Promise<unknown | null> {
  const raw = store.getItem(key);
  if (raw === null) return null;
  const text = raw.startsWith("[") ? raw : await open(raw);
  if (text === null) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** Encrypts before writing. Returns false if storage refused or WebCrypto failed. */
async function writeJson(store: KeyValueStore, key: string, value: unknown): Promise<boolean> {
  const sealed = await seal(JSON.stringify(value));
  if (sealed === null) return false;
  try {
    store.setItem(key, sealed);
    return true;
  } catch {
    return false;
  }
}

function isFresh(savedAt: string, now: Date): boolean {
  const at = Date.parse(savedAt);
  return Number.isFinite(at) && now.getTime() - at <= MAX_SAVED_AGE_MS;
}

/** All saved links, newest first. Entries that aren't valid claim links are ignored. */
export async function listClaimLinks(
  store: KeyValueStore,
  now = new Date(),
): Promise<SavedClaimLink[]> {
  const parsed = Saved.safeParse(await readJson(store, STORAGE_KEY));
  if (!parsed.success) return [];
  return parsed.data
    .filter((l) => {
      if (!isFresh(l.savedAt, now)) return false;
      try {
        return parseClaimLink(l.url).lockId.toString() === l.lockId;
      } catch {
        return false;
      }
    })
    .sort((a, b) => (a.savedAt < b.savedAt ? 1 : -1));
}

/** Save (or replace) the link for a lock. Returns false if storage refused (e.g. full). */
export async function saveClaimLink(
  store: KeyValueStore,
  url: string,
  now = new Date(),
): Promise<boolean> {
  const { lockId } = parseClaimLink(url);
  const others = (await listClaimLinks(store, now)).filter((l) => l.lockId !== lockId.toString());
  const next: SavedClaimLink[] = [
    { lockId: lockId.toString(), url, savedAt: now.toISOString() },
    ...others,
  ];
  return writeJson(store, STORAGE_KEY, next);
}

export async function removeClaimLink(store: KeyValueStore, lockId: string): Promise<void> {
  const remaining = (await listClaimLinks(store)).filter((l) => l.lockId !== lockId);
  await writeJson(store, STORAGE_KEY, remaining);
}

/** The export file's contents: the sender keeps this file; it is never uploaded. */
export async function exportClaimLinks(store: KeyValueStore, now = new Date()): Promise<string> {
  return `${JSON.stringify(
    {
      kind: "kinlock-claim-links",
      version: 1,
      exportedAt: now.toISOString(),
      links: await listClaimLinks(store, now),
    },
    null,
    2,
  )}\n`;
}

export interface PendingSubmission {
  id: string;
  reference: string;
  salt: string;
  mode: "verified" | "direct";
  recipientOrPayee: string;
  txHash?: string;
  createdAt: string;
}

export const PENDING_STORAGE_KEY = "kinlock.pendingSubmissions.v1";

const PendingSchema = z.array(
  z.object({
    id: z.string(),
    reference: z.string(),
    salt: z.string(),
    mode: z.enum(["verified", "direct"]),
    recipientOrPayee: z.string(),
    txHash: z.string().optional(),
    createdAt: z.string(),
  }),
);

export async function listPendingSubmissions(store: KeyValueStore): Promise<PendingSubmission[]> {
  const parsed = PendingSchema.safeParse(await readJson(store, PENDING_STORAGE_KEY));
  if (!parsed.success) return [];
  return parsed.data.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
}

export async function savePendingSubmission(
  store: KeyValueStore,
  submission: PendingSubmission,
): Promise<boolean> {
  const others = (await listPendingSubmissions(store)).filter(
    (s) => s.id !== submission.id && (!submission.txHash || s.txHash !== submission.txHash),
  );
  return writeJson(store, PENDING_STORAGE_KEY, [submission, ...others]);
}

export async function getPendingSubmission(
  store: KeyValueStore,
  id?: string,
): Promise<PendingSubmission | null> {
  const all = await listPendingSubmissions(store);
  if (id) {
    return all.find((s) => s.id === id || s.txHash === id) ?? null;
  }
  return all[0] ?? null;
}

export async function removePendingSubmission(store: KeyValueStore, id: string): Promise<void> {
  const remaining = (await listPendingSubmissions(store)).filter(
    (s) => s.id !== id && s.txHash !== id,
  );
  await writeJson(store, PENDING_STORAGE_KEY, remaining);
}
