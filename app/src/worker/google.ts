import { base64urlDecode } from "./crypto.js";

/**
 * Google OpenID Connect helpers.
 * Endpoints from Google's discovery document: https://accounts.google.com/.well-known/openid-configuration
 * Flow: https://developers.google.com/identity/openid-connect/openid-connect
 */
export const GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
export const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
export const GOOGLE_ISSUERS = ["https://accounts.google.com", "accounts.google.com"];

export interface GoogleIdClaims {
  iss: string;
  aud: string;
  sub: string;
  exp: number;
  email?: string;
  email_verified?: boolean;
  name?: string;
  picture?: string;
  nonce?: string;
}

export function buildAuthUrl(opts: {
  clientId: string;
  redirectUri: string;
  state: string;
  nonce: string;
  codeChallenge: string;
}): string {
  const u = new URL(GOOGLE_AUTH_URL);
  u.searchParams.set("client_id", opts.clientId);
  u.searchParams.set("redirect_uri", opts.redirectUri);
  u.searchParams.set("response_type", "code");
  u.searchParams.set("scope", "openid email profile");
  u.searchParams.set("state", opts.state);
  u.searchParams.set("nonce", opts.nonce);
  u.searchParams.set("code_challenge", opts.codeChallenge);
  u.searchParams.set("code_challenge_method", "S256");
  u.searchParams.set("prompt", "select_account");
  return u.toString();
}

export function decodeJwtPayload(jwt: string): Record<string, unknown> {
  const parts = jwt.split(".");
  if (parts.length !== 3 || !parts[1]) throw new Error("Malformed ID token");
  return JSON.parse(new TextDecoder().decode(base64urlDecode(parts[1]))) as Record<string, unknown>;
}

/**
 * Validate the claims of an ID token received directly from Google's token endpoint over TLS.
 * OpenID Connect Core 3.1.3.7 allows TLS server validation in place of a signature check
 * in this case; Google's guide says the same for tokens fetched straight from its token endpoint.
 */
export function validateIdClaims(
  payload: Record<string, unknown>,
  expected: { clientId: string; nonce: string; nowSeconds: number },
): GoogleIdClaims {
  const c = payload as unknown as GoogleIdClaims;
  if (!GOOGLE_ISSUERS.includes(c.iss)) throw new Error("Bad issuer");
  if (c.aud !== expected.clientId) throw new Error("Bad audience");
  if (typeof c.exp !== "number" || c.exp < expected.nowSeconds) throw new Error("Token expired");
  if (c.nonce !== expected.nonce) throw new Error("Bad nonce");
  if (typeof c.sub !== "string" || !c.sub) throw new Error("Missing subject");
  if (!c.email || c.email_verified !== true) throw new Error("Email not verified");
  return c;
}

export async function exchangeCode(opts: {
  code: string;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  codeVerifier: string;
}): Promise<{ id_token: string }> {
  const res = await fetch(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code: opts.code,
      client_id: opts.clientId,
      client_secret: opts.clientSecret,
      redirect_uri: opts.redirectUri,
      grant_type: "authorization_code",
      code_verifier: opts.codeVerifier,
    }),
  });
  if (!res.ok) throw new Error(`Token exchange failed (${res.status})`);
  const body = (await res.json()) as { id_token?: string };
  if (!body.id_token) throw new Error("No ID token in response");
  return { id_token: body.id_token };
}

export function isEmailAllowed(email: string, allowlist: string | undefined): boolean {
  const list = (allowlist ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return list.length === 0 || list.includes(email.toLowerCase());
}
