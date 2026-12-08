/**
 * Content-Security-Policy for application pages (AGENTS.md §8.3, roadmap M3-14, M3-40).
 * Pages hold the reference and salt in the URL fragment (/claim/*) or in localStorage
 * (sender and dashboard pages), so we allow no third-party scripts at all: only our own
 * scripts carrying this request's nonce run. Network access is limited to our origin,
 * configured Stellar RPC/indexer servers, and wallet kit endpoints.
 */

const UNSAFE_CSP_CHARS = /[*;\s,'"]/;

/**
 * Validates and normalizes a single origin for `connect-src`.
 * Rejects wildcards, directive-injection characters, credentials, non-HTTP(S) schemes,
 * and plaintext `http:` unless `allowHttp` is true (development only).
 */
export function normalizeConnectOrigin(raw: string, allowHttp: boolean): string | null {
  const trimmed = raw.trim();
  if (!trimmed || UNSAFE_CSP_CHARS.test(trimmed)) return null;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  const allowedProtocol =
    parsed.protocol === "https:" || (allowHttp && parsed.protocol === "http:");
  if (!allowedProtocol) return null;
  if (parsed.username || parsed.password) return null;
  if (!parsed.hostname || parsed.hostname.includes("*")) return null;
  if (!parsed.origin || parsed.origin === "null") return null;
  return parsed.origin;
}

export function buildClaimCsp(opts: { nonce: string; rpcOrigins: string[]; dev: boolean }): string {
  const scriptSrc = ["'self'", `'nonce-${opts.nonce}'`, "'strict-dynamic'"];
  // Next.js dev mode needs eval for fast refresh; production never gets it.
  if (opts.dev) scriptSrc.push("'unsafe-eval'");

  // Exact origins only: a wildcard subdomain (or a subdomain takeover) could receive
  // wallet/RPC traffic from this page. Plaintext http: is rejected outside dev mode.
  const validatedRpcOrigins = opts.rpcOrigins
    .map((origin) => normalizeConnectOrigin(origin, opts.dev))
    .filter((origin): origin is string => origin !== null);

  const connectOrigins = Array.from(
    new Set(["'self'", ...validatedRpcOrigins, "https://albedo.link"]),
  );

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

/**
 * Origins (scheme://host[:port]) from a comma-separated URL list; wildcards, non-HTTP(S)
 * schemes, credentials, and invalid entries are dropped.
 */
export function originsOf(urls: string | undefined, opts?: { allowHttp?: boolean }): string[] {
  const allowHttp = opts?.allowHttp ?? true;
  return Array.from(
    new Set(
      (urls ?? "")
        .split(",")
        .map((u) => normalizeConnectOrigin(u, allowHttp))
        .filter((origin): origin is string => origin !== null),
    ),
  );
}
