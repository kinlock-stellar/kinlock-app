import { describe, expect, it } from "vitest";
import { buildClaimCsp, originsOf } from "./csp";

const prod = buildClaimCsp({
  nonce: "abc123",
  rpcOrigins: ["https://soroban-testnet.stellar.org"],
  dev: false,
});

describe("claim page CSP", () => {
  it("only runs our own nonce-tagged scripts", () => {
    expect(prod).toContain("script-src 'self' 'nonce-abc123' 'strict-dynamic'");
    expect(prod).not.toContain("unsafe-eval");
    expect(prod).not.toMatch(/script-src[^;]*unsafe-inline/);
    expect(prod).not.toMatch(/script-src[^;]*https?:/);
  });

  it("limits network access to our origin and the configured RPC and indexer servers", () => {
    const rpcOrigins = [
      ...originsOf("https://soroban-testnet.stellar.org/rpc, https://rpc2.stellar.org:8443/v1"),
      ...originsOf("https://indexer.kinlock.example/locks"),
    ];
    const policy = buildClaimCsp({ nonce: "abc123", rpcOrigins, dev: false });
    expect(policy).toContain(
      "connect-src 'self' https://soroban-testnet.stellar.org https://rpc2.stellar.org:8443 https://indexer.kinlock.example https://albedo.link",
    );
  });

  it("never allows wildcard origins in originsOf or buildClaimCsp", () => {
    expect(
      originsOf(
        "https://*.stellar.org, https://%2a.stellar.org, *, https://soroban-testnet.stellar.org/rpc",
      ),
    ).toEqual(["https://soroban-testnet.stellar.org"]);

    const policy = buildClaimCsp({
      nonce: "xyz",
      rpcOrigins: [
        "https://*.stellar.org",
        "https://*.example.com",
        "*",
        "https://%2A.stellar.org",
        "https://indexer.example.com",
      ],
      dev: false,
    });
    expect(policy).toContain("connect-src 'self' https://indexer.example.com https://albedo.link");
    expect(policy).not.toContain("*");
  });

  it("rejects plain http: origins in production while allowing them in development", () => {
    const prodPolicy = buildClaimCsp({
      nonce: "prod-nonce",
      rpcOrigins: ["http://localhost:8000", "http://rpc.example.com", "https://rpc.example.com"],
      dev: false,
    });
    expect(prodPolicy).toContain("connect-src 'self' https://rpc.example.com https://albedo.link");
    expect(prodPolicy).not.toContain("http://localhost:8000");
    expect(prodPolicy).not.toContain("http://rpc.example.com");

    const devPolicy = buildClaimCsp({
      nonce: "dev-nonce",
      rpcOrigins: ["http://localhost:8000", "http://127.0.0.1:4000"],
      dev: true,
    });
    expect(devPolicy).toContain(
      "connect-src 'self' http://localhost:8000 http://127.0.0.1:4000 https://albedo.link",
    );
  });

  it("drops non-HTTP(S) schemes and malformed or whitespace-injected origins", () => {
    const bad = [
      "javascript:alert(1)",
      "data:text/html,hi",
      "wss://rpc.example.com",
      "ftp://files.example.com",
      "file:///etc/passwd",
      "https://ok.example 'unsafe-inline'",
      "not-a-url",
      "",
    ];
    expect(originsOf(bad.join(", "))).toEqual([]);
    expect(originsOf("http://localhost:8000, https://rpc.example.com", { allowHttp: false })).toEqual(
      ["https://rpc.example.com"],
    );

    const policy = buildClaimCsp({ nonce: "n", rpcOrigins: bad, dev: false });
    expect(policy).toContain("connect-src 'self' https://albedo.link");
  });

  it("blocks framing, plugins, and base-tag tricks", () => {
    expect(prod).toContain("frame-ancestors 'none'");
    expect(prod).toContain("object-src 'none'");
    expect(prod).toContain("base-uri 'none'");
    expect(prod).toContain("form-action 'self'");
  });

  it("allows eval only in development", () => {
    expect(buildClaimCsp({ nonce: "n", rpcOrigins: [], dev: true })).toContain("'unsafe-eval'");
  });

  it("originsOf keeps exact origins, deduplicates, and drops junk", () => {
    expect(
      originsOf(
        "https://a.example/rpc, nope, https://b.example:8443/x, https://a.example/other",
      ),
    ).toEqual(["https://a.example", "https://b.example:8443"]);
    expect(originsOf(undefined)).toEqual([]);
  });
});
