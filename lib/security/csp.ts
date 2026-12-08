/**
 * Content-Security-Policy for application pages (AGENTS.md §8.3, roadmap M3-14, M3-40).
 * Pages hold the reference and salt in the URL fragment (/claim/*) or in localStorage
 * (sender and dashboard pages), so we allow no third-party scripts at all: only our own
 * scripts carrying this request's nonce run. Network access is limited to our origin,
 * configured Stellar RPC/indexer servers, and wallet kit endpoints.
 */

function normalizeExactOrigin(raw: string, allowHttp: boolean): string | null {
  const trimmed = raw.trim();
  if (!trimmed || /\s/.test(trimmed)) return null;
  if (trimmed.includes("*") || /%2a/i.test(trimmed)) return null;
  try {
    const parsed = new URL(trimmed);
    const protocolAllowed =
      parsed.protocol === "https:" || (allowHttp && parsed.protocol === "http:");
    if (!protocolAllowed) return null;
    if (!parsed.hostname || parsed.hostname.includes("*") || parsed.origin === "null") {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

export function buildClaimCsp(opts: { nonce: string; rpcOrigins: string[]; dev: boolean }): string {
  const scriptSrc = ["'self'", `'nonce-${opts.nonce}'`, "'strict-dynamic'"];
  // Next.js dev mode needs eval for fast refresh; production never gets it.
  if (opts.dev) scriptSrc.push("'unsafe-eval'");

  // Exact origins only: a wildcard subdomain (or a subdomain takeover) could receive
  // wallet/RPC traffic from this page. In production, plain http: origins are also rejected.
  const safeRpcOrigins = opts.rpcOrigins
    .map((origin) => normalizeExactOrigin(origin, opts.dev))
    .filter((origin): origin is string => origin !== null);

  const connectOrigins = Array.from(
    new Set(["'self'", ...safeRpcOrigins, "https://albedo.link"]),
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
 * Exact origins (scheme://host[:port]) from a comma-separated URL list.
 * Wildcard hosts (e.g. https://*.stellar.org), non-HTTP(S) schemes, and invalid entries are dropped.
 */
export function originsOf(urls: string | undefined, opts?: { allowHttp?: boolean }): string[] {
  const allowHttp = opts?.allowHttp ?? true;
  return Array.from(
    new Set(
      (urls ?? "")
        .split(",")
        .map((u) => normalizeExactOrigin(u, allowHttp))
        .filter((origin): origin is string => origin !== null),
    ),
  );
}
