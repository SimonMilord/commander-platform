import { describe, expect, it } from "vitest";
import { app } from "../src/worker/app.js";
import { decodeJwtPayload, isEmailAllowed, validateIdClaims, buildAuthUrl } from "../src/worker/google.js";
import { base64url } from "../src/worker/crypto.js";

const env = { AUTH_MODE: "google", GOOGLE_CLIENT_ID: "client-123", GOOGLE_CLIENT_SECRET: "s", ALLOWED_EMAILS: "" } as never;

describe("API without a session", () => {
  it("reports no user", async () => {
    const res = await app.request("/api/me", {}, env);
    expect(await res.json()).toEqual({ user: null });
  });

  it("refuses card data", async () => {
    const res = await app.request("/api/cards/status", {}, env);
    expect(res.status).toBe(401);
  });

  it("starts Google sign-in with PKCE and sets a short-lived state cookie", async () => {
    const res = await app.request("https://example.test/api/auth/google/start", {}, env);
    expect(res.status).toBe(302);
    const url = new URL(res.headers.get("location")!);
    expect(url.origin + url.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(url.searchParams.get("scope")).toBe("openid email profile");
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("redirect_uri")).toBe("https://example.test/api/auth/google/callback");
    const cookie = res.headers.get("set-cookie")!;
    expect(cookie).toMatch(/cp_oauth=.*HttpOnly/);
    expect(cookie).toMatch(/Secure/);
  });

  it("rejects a callback whose state doesn't match", async () => {
    const res = await app.request(
      "https://example.test/api/auth/google/callback?code=x&state=wrong",
      { headers: { cookie: "cp_oauth=right.nonce.verifier" } },
      env,
    );
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/login?error=state");
  });
});

describe("Google ID token checks", () => {
  const good = {
    iss: "https://accounts.google.com",
    aud: "client-123",
    sub: "1234",
    exp: 2_000_000_000,
    email: "a@example.com",
    email_verified: true,
    nonce: "n1",
  };
  const expected = { clientId: "client-123", nonce: "n1", nowSeconds: 1_900_000_000 };

  it("accepts valid claims", () => {
    expect(validateIdClaims(good, expected).sub).toBe("1234");
  });

  it.each([
    ["issuer", { iss: "https://evil.example" }],
    ["audience", { aud: "other" }],
    ["expiry", { exp: 1 }],
    ["nonce", { nonce: "n2" }],
    ["unverified email", { email_verified: false }],
  ])("rejects bad %s", (_, patch) => {
    expect(() => validateIdClaims({ ...good, ...patch }, expected)).toThrow();
  });

  it("decodes a JWT payload", () => {
    const payload = base64url(new TextEncoder().encode(JSON.stringify(good)));
    expect(decodeJwtPayload(`h.${payload}.s`)).toEqual(good);
  });

  it("builds an auth URL with the right parameters", () => {
    const u = new URL(buildAuthUrl({ clientId: "c", redirectUri: "r", state: "s", nonce: "n", codeChallenge: "x" }));
    expect(u.searchParams.get("response_type")).toBe("code");
  });
});

describe("allowlist", () => {
  it("allows anyone when empty, otherwise only listed emails (case-insensitive)", () => {
    expect(isEmailAllowed("a@x.com", "")).toBe(true);
    expect(isEmailAllowed("A@x.com", "a@x.com, b@x.com")).toBe(true);
    expect(isEmailAllowed("c@x.com", "a@x.com,b@x.com")).toBe(false);
  });
});

describe("browser error reports", () => {
  it("logs a report as one JSON line and stores nothing", async () => {
    const lines: string[] = [];
    const orig = console.error;
    console.error = (s: string) => lines.push(s);
    try {
      const res = await app.request("/api/log", { method: "POST", body: JSON.stringify({ message: "boom", stack: "at x", url: "/decks", source: "window" }) }, env);
      expect(res.status).toBe(204);
    } finally {
      console.error = orig;
    }
    expect(JSON.parse(lines[0]!)).toMatchObject({ kind: "client_error", message: "boom", url: "/decks", source: "window", user: null });
  });

  it("rejects oversized and malformed reports", async () => {
    expect((await app.request("/api/log", { method: "POST", body: "x".repeat(5000) }, env)).status).toBe(413);
    expect((await app.request("/api/log", { method: "POST", body: "{nope" }, env)).status).toBe(400);
  });
});
