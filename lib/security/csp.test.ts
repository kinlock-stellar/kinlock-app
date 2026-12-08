import { describe, expect, it } from "vitest";
import { buildClaimCsp, originsOf } from "./csp";

const prod = buildClaimCsp({
  nonce: "abc123",
  rpcOrigins: ["https://soroban-testnet.stellar.org"],
  dev: false,
});

function extractDirective(policy: string, name: string): string {
  return (
    policy
      .split(";")
      .map((part) => part.trim())
      .find((part) => part.startsWith(`${name} `)) ?? ""
  );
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

  it("never allows a wildcard origin in connect-src", () => {
    const policy = buildClaimCsp({
      nonce: "xyz",
      rpcOrigins: [
        "https://indexer.example.com",
        "https://*.stellar.org",
        "https://sub.*.example.com",
        "https://%2a.stellar.org",
        "*",
      ],
      dev: false,
    });
    const connectSrc = extractDirective(policy, "connect-src");
    expect(connectSrc).toBe("connect-src 'self' https://indexer.example.com https://albedo.link");
    expect(connectSrc).not.toContain("*");
    expect(connectSrc).not.toContain("*.stellar.org");
  });

  it("rejects non-https remote origins and unexpected schemes in connect-src", () => {
    const policy = buildClaimCsp({
      nonce: "xyz",
      rpcOrigins: [
        "https://soroban-testnet.stellar.org/rpc?key=1#frag",
        "http://soroban-testnet.stellar.org",
        "ws://rpc.example.com",
        "wss://rpc.example.com",
        "data:text/plain;base64,SGVsbG8=",
        "javascript:alert(1)",
        "blob:https://example.com/123",
        "ftp://files.example.com",
        "https://evil.example; script-src 'unsafe-inline'",
      ],
      dev: false,
    });
    const connectSrc = extractDirective(policy, "connect-src");
    expect(connectSrc).toBe(
      "connect-src 'self' https://soroban-testnet.stellar.org https://albedo.link",
    );
    expect(connectSrc).not.toContain("http://");
    expect(connectSrc).not.toContain("ws:");
    expect(connectSrc).not.toContain("wss:");
    expect(connectSrc).not.toContain("data:");
    expect(connectSrc).not.toContain("javascript:");
    expect(connectSrc).not.toContain("null");
    expect(policy).not.toMatch(/script-src[^;]*unsafe-inline/);
  });

  it("preserves local loopback http origins for dev and local E2E runs", () => {
    const rpcOrigins = originsOf(
      "https://soroban-testnet.stellar.org, http://localhost:3001, http://127.0.0.1:8000/rpc",
    );
    expect(rpcOrigins).toEqual([
      "https://soroban-testnet.stellar.org",
      "http://localhost:3001",
      "http://127.0.0.1:8000",
    ]);
    const policy = buildClaimCsp({ nonce: "e2e", rpcOrigins, dev: false });
    expect(extractDirective(policy, "connect-src")).toBe(
      "connect-src 'self' https://soroban-testnet.stellar.org http://localhost:3001 http://127.0.0.1:8000 https://albedo.link",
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

  it("originsOf keeps exact origins, deduplicates, and drops wildcards and junk", () => {
    expect(
      originsOf(
        "https://a.example/rpc, nope, https://b.example:8443/x, https://*.stellar.org, http://remote.example, data:text/html,hi, https://a.example/other",
      ),
    ).toEqual(["https://a.example", "https://b.example:8443"]);
    expect(originsOf(undefined)).toEqual([]);
  });
});
