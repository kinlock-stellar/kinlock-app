/**
 * Encryption at rest for the saved claim links and pending submissions. [sec]
 *
 * A claim link carries the reference and the salt that authorize a claim, so a plain
 * localStorage value would leak every pending claim link to any XSS or extension that
 * can read browser storage. Values are sealed with AES-GCM under a non-extractable key
 * kept in IndexedDB: the browser never hands that key back out, so a copy of
 * localStorage alone is useless. The salt still lives only in this browser; there is no
 * server copy by design (ARCHITECTURE.md §5.2, E21).
 */

/** Envelope stored in localStorage. `v` lets a future format change be detected. */
interface Sealed {
  v: 1;
  iv: string;
  ct: string;
}

const DB_NAME = "kinlock-claim-links";
const STORE_NAME = "keys";
const KEY_ID = "v1";

function b64(bytes: Uint8Array<ArrayBufferLike>): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function unb64(text: string): Uint8Array<ArrayBuffer> {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** The key database, or null where IndexedDB isn't available (e.g. unit tests). */
function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE_NAME);
    request.onsuccess = () => resolve(request.result);
    // Private modes can refuse the database; fall back to an in-memory key.
    request.onerror = () => resolve(null);
  });
}

async function readStoredKey(): Promise<CryptoKey | null> {
  const db = await openDb();
  if (!db) return null;
  try {
    return await new Promise((resolve) => {
      const request = db.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).get(KEY_ID);
      request.onsuccess = () => resolve((request.result as CryptoKey | undefined) ?? null);
      request.onerror = () => resolve(null);
    });
  } finally {
    db.close();
  }
}

async function storeKey(key: CryptoKey): Promise<void> {
  const db = await openDb();
  if (!db) return;
  try {
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(key, KEY_ID);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } finally {
    db.close();
  }
}

/** One key per page load: a re-generated key would make existing entries unreadable. */
let keyPromise: Promise<CryptoKey> | undefined;

function key(): Promise<CryptoKey> {
  keyPromise ??= (async () => {
    const stored = await readStoredKey();
    if (stored) return stored;
    const created = (await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, [
      "encrypt",
      "decrypt",
    ])) as CryptoKey;
    await storeKey(created);
    return created;
  })();
  return keyPromise;
}

/** Seals `text`, or returns null if WebCrypto isn't available (never stores plaintext). */
export async function seal(text: string): Promise<string | null> {
  try {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv },
      await key(),
      new TextEncoder().encode(text),
    );
    return JSON.stringify({ v: 1, iv: b64(iv), ct: b64(new Uint8Array(ct)) } satisfies Sealed);
  } catch {
    return null;
  }
}

/** Opens a value sealed by `seal`; null if it can't be decrypted (wrong or lost key). */
export async function open(sealed: string): Promise<string | null> {
  try {
    const parsed = JSON.parse(sealed) as Sealed;
    if (parsed.v !== 1 || typeof parsed.iv !== "string" || typeof parsed.ct !== "string") {
      return null;
    }
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: unb64(parsed.iv) },
      await key(),
      unb64(parsed.ct),
    );
    return new TextDecoder().decode(plain);
  } catch {
    return null;
  }
}
