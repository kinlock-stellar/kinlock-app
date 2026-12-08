/**
 * Content-Security-Policy for application pages (AGENTS.md §8.3, roadmap M3-14, M3-40, H-09).
 * Pages hold the reference and salt in the URL fragment (/claim/*) or in localStorage
 * (sender and dashboard pages), so we allow no third-party scripts at all: only our own
 * scripts carrying this request's nonce run. Network access is limited to our origin,
 * configured Stellar RPC/indexer servers, and wallet kit endpoints.
 */

const LOCAL_LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/**
 * Validates and normalizes a single connect-src URL/origin.
 * Rejects wildcard hosts (`*` or encoded `%2a`), opaque `"null"` origins (`data:`,
 * `javascript:`, `blob:`, `file:`), non-HTTP(S) schemes (`ws:`, `wss:`, `ftp:`),
 * and plaintext `http:` for non-loopback hosts. Loopback `http://localhost` and
 * `http://127.0.0.1` remain permitted for local dev and E2E runs.
 */
function sanitizeConnectOrigin(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed || /[*;\s]/.test(trimmed) || /%2a/i.test(trimmed)) return "";
  try {
    const parsed = new URL(trimmed);
    if (parsed.origin === "null") return "";
    const host = parsed.hostname.toLowerCase();
    if (!host || host.includes("*")) return "";
    if (parsed.protocol === "https:") return parsed.origin;
    if (parsed.protocol === "http:" && LOCAL_LOOPBACK_HOSTS.has(host)) return parsed.origin;
    return "";
  } catch {
    return "";
  }
}

export function buildClaimCsp(opts: { nonce: string; rpcOrigins: string[]; dev: boolean }): string {
  const scriptSrc = ["'self'", `'nonce-${opts.nonce}'`, "'strict-dynamic'"];
  // Next.js dev mode needs eval for fast refresh; production never gets it.
  if (opts.dev) scriptSrc.push("'unsafe-eval'");

  // Exact origins only: a wildcard subdomain (or a subdomain takeover) could receive
  // wallet/RPC traffic from this page.
  const sanitizedRpcOrigins = opts.rpcOrigins.map(sanitizeConnectOrigin).filter(Boolean);
  const connectOrigins = Array.from(
    new Set(["'self'", ...sanitizedRpcOrigins, "https://albedo.link"]),
  ).filter(Boolean);

  return [
    "default-src 'self'",
    `script-src ${scriptSrc.join(" ")}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    `connect-src ${connectOrigins.join(" ")}`,
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}

/** Exact origins (scheme://host[:port]) from a comma-separated URL list; wildcards and invalid entries are dropped. */
export function originsOf(urls: string | undefined): string[] {
  return Array.from(new Set((urls ?? "").split(",").map(sanitizeConnectOrigin).filter(Boolean)));
}
