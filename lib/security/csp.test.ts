import { describe, expect, it } from "vitest";
import { buildClaimCsp, normalizeConnectOrigin, originsOf } from "./csp";

const prod = buildClaimCsp({
  nonce: "abc123",
  rpcOrigins: ["https://soroban-testnet.stellar.org"],
  dev: false,
});

function connectSrcOf(policy: string): string {
  return policy.split("; ").find((d) => d.startsWith("connect-src ")) ?? "";
}

describe("claim page CSP", () => {
  it("only runs our own nonce-tagged scripts", () => {
    expect(prod).toContain("script-src 'self' 'nonce-abc123' 'strict-dynamic'");
    expect(prod).not.toContain("unsafe-eval");
    expect(prod).not.toMatch(/script-src[^;]*unsafe-inline/);
    expect(prod).not.toMatch(/script-src[^;]*https?:/);
  });

  it("limits network access to our origin and the configured RPC servers", () => {
    expect(prod).toContain("connect-src 'self' https://soroban-testnet.stellar.org");
    expect(prod).toContain("https://albedo.link");
  });

  it("enforces exact configured RPC and indexer origins and never allows wildcards", () => {
    const policy = buildClaimCsp({
      nonce: "xyz",
      rpcOrigins: [
        "https://soroban-testnet.stellar.org/rpc",
        "https://indexer.example.com/v1",
        "https://*.stellar.org",
        "*.stellar.org",
        "*",
        "https://*.example.com",
      ],
      dev: false,
    });
    expect(connectSrcOf(policy)).toBe(
      "connect-src 'self' https://soroban-testnet.stellar.org https://indexer.example.com https://albedo.link",
    );
    expect(policy).not.toContain("*");
  });

  it("rejects plaintext http: origins in production while allowing them in dev", () => {
    const prodPolicy = buildClaimCsp({
      nonce: "prod-nonce",
      rpcOrigins: [
        "http://localhost:8000",
        "http://indexer.insecure.example",
        "https://soroban-testnet.stellar.org",
      ],
      dev: false,
    });
    expect(connectSrcOf(prodPolicy)).toBe(
      "connect-src 'self' https://soroban-testnet.stellar.org https://albedo.link",
    );

    const devPolicy = buildClaimCsp({
      nonce: "dev-nonce",
      rpcOrigins: ["http://localhost:8000/rpc", "https://*.stellar.org"],
      dev: true,
    });
    expect(connectSrcOf(devPolicy)).toBe(
      "connect-src 'self' http://localhost:8000 https://albedo.link",
    );
    expect(devPolicy).not.toContain("*");
  });

  it("rejects non-HTTP(S) schemes, credentials, and directive-injection payloads", () => {
    const policy = buildClaimCsp({
      nonce: "inj",
      rpcOrigins: [
        "javascript:alert(1)",
        "data:text/html,hi",
        "wss://rpc.example.com",
        "https://user:pass@rpc.example.com",
        "https://rpc.example.com; script-src 'unsafe-inline'",
        "https://good.example.com",
      ],
      dev: false,
    });
    expect(connectSrcOf(policy)).toBe(
      "connect-src 'self' https://good.example.com https://albedo.link",
    );
  });

  it("blocks framing, plugins, and base-tag tricks", () => {
    expect(prod).toContain("frame-ancestors 'none'");
    expect(prod).toContain("object-src 'none'");
    expect(prod).toContain("base-uri 'none'");
  });

  it("allows eval only in development", () => {
    expect(buildClaimCsp({ nonce: "n", rpcOrigins: [], dev: true })).toContain("'unsafe-eval'");
  });

  it("originsOf keeps exact origins and drops wildcards, junk, and duplicates", () => {
    expect(
      originsOf(
        "https://a.example/rpc, nope, https://*.stellar.org, *, https://b.example:8443/x, https://a.example/other",
      ),
    ).toEqual(["https://a.example", "https://b.example:8443"]);
    expect(originsOf("http://localhost:8000, https://rpc.example", { allowHttp: false })).toEqual([
      "https://rpc.example",
    ]);
    expect(originsOf(undefined)).toEqual([]);
  });

  it("normalizeConnectOrigin enforces protocol and syntax constraints", () => {
    expect(normalizeConnectOrigin("https://rpc.example.com/path?q=1", false)).toBe(
      "https://rpc.example.com",
    );
    expect(normalizeConnectOrigin("http://localhost:8000", false)).toBeNull();
    expect(normalizeConnectOrigin("http://localhost:8000", true)).toBe("http://localhost:8000");
    expect(normalizeConnectOrigin("https://*.stellar.org", true)).toBeNull();
  });
});
