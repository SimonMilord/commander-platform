import { Hono } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import type { AppEnv } from "../env.js";
import { base64url, randomToken } from "../crypto.js";
import { buildAuthUrl, decodeJwtPayload, exchangeCode, isEmailAllowed, validateIdClaims } from "../google.js";
import { createSession, destroySession } from "../session.js";

const OAUTH_COOKIE = "cp_oauth";

function redirectUri(url: string): string {
  return new URL("/api/auth/google/callback", url).toString();
}

export const auth = new Hono<AppEnv>();

auth.get("/google/start", async (c) => {
  if (!c.env.GOOGLE_CLIENT_ID) return c.text("Google sign-in is not configured (GOOGLE_CLIENT_ID missing).", 500);
  const state = randomToken(16);
  const nonce = randomToken(16);
  const verifier = randomToken(32);
  const challenge = base64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));
  setCookie(c, OAUTH_COOKIE, `${state}.${nonce}.${verifier}`, {
    httpOnly: true,
    secure: new URL(c.req.url).protocol === "https:",
    sameSite: "Lax",
    path: "/api/auth",
    maxAge: 600,
  });
  return c.redirect(
    buildAuthUrl({
      clientId: c.env.GOOGLE_CLIENT_ID,
      redirectUri: redirectUri(c.req.url),
      state,
      nonce,
      codeChallenge: challenge,
    }),
  );
});

auth.get("/google/callback", async (c) => {
  const fail = (reason: string) => c.redirect(`/login?error=${encodeURIComponent(reason)}`);
  const stored = getCookie(c, OAUTH_COOKIE);
  deleteCookie(c, OAUTH_COOKIE, { path: "/api/auth" });
  const code = c.req.query("code");
  const state = c.req.query("state");
  if (c.req.query("error")) return fail("cancelled");
  if (!stored || !code || !state) return fail("expired");
  const [expectedState, nonce, verifier] = stored.split(".");
  if (!expectedState || !nonce || !verifier || state !== expectedState) return fail("state");

  let claims;
  try {
    const { id_token } = await exchangeCode({
      code,
      clientId: c.env.GOOGLE_CLIENT_ID,
      clientSecret: c.env.GOOGLE_CLIENT_SECRET,
      redirectUri: redirectUri(c.req.url),
      codeVerifier: verifier,
    });
    claims = validateIdClaims(decodeJwtPayload(id_token), {
      clientId: c.env.GOOGLE_CLIENT_ID,
      nonce,
      nowSeconds: Math.floor(Date.now() / 1000),
    });
  } catch (err) {
    console.error("Google sign-in failed", err);
    return fail("google");
  }

  const email = claims.email!;
  if (!isEmailAllowed(email, c.env.ALLOWED_EMAILS)) return fail("not_invited");

  const now = new Date().toISOString();
  const row = await c.env.DB.prepare(
    `INSERT INTO users (id, google_sub, email, name, avatar_url, last_login_at) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(google_sub) DO UPDATE SET email = excluded.email, name = excluded.name,
       avatar_url = excluded.avatar_url, last_login_at = excluded.last_login_at
     RETURNING id`,
  )
    .bind(crypto.randomUUID(), claims.sub, email, claims.name ?? email, claims.picture ?? null, now)
    .first<{ id: string }>();
  if (!row) return fail("db");

  await createSession(c, row.id);
  return c.redirect("/");
});

auth.post("/logout", async (c) => {
  await destroySession(c);
  return c.json({ ok: true });
});
