import { Hono } from "hono";
import { cleanSettings, type GameSettings } from "@cp/shared";
import type { AppEnv } from "../env.js";

export const games = new Hono<AppEnv>();

// No 0/O/1/I/L to keep codes easy to read out loud.
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
function gameCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return [...bytes].map((b) => ALPHABET[b % ALPHABET.length]).join("");
}
const CODE = /^[2-9A-HJ-KM-NP-Z]{6}$/;

/** POST /api/games { settings } → { code } */
games.post("/", async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as { settings?: Partial<GameSettings> };
  const settings = cleanSettings(body.settings);
  const user = c.var.user!;
  let code = gameCode();
  for (let i = 0; i < 5; i++) {
    const taken = await c.env.DB.prepare("SELECT 1 FROM games WHERE code = ?").bind(code).first();
    if (!taken) break;
    code = gameCode();
  }
  await c.env.DB.prepare("INSERT INTO games (code, host_id, name, status, created_at) VALUES (?, ?, ?, 'lobby', ?)")
    .bind(code, user.id, settings.name, new Date().toISOString())
    .run();
  const stub = c.env.GAME.get(c.env.GAME.idFromName(code));
  await stub.init(code, { id: user.id, name: user.name }, settings);
  return c.json({ code }, 201);
});

/** GET /api/games: games I joined, newest first (rejoin after a refresh, E5-4). */
games.get("/", async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT g.code, g.name, g.status, g.created_at, g.host_id FROM game_players p JOIN games g ON g.code = p.code
     WHERE p.user_id = ? ORDER BY g.created_at DESC LIMIT 20`,
  )
    .bind(c.var.user!.id)
    .all();
  return c.json({ games: results });
});

/** GET /api/games/:code/ws: WebSocket into the game's Durable Object. */
games.get("/:code/ws", async (c) => {
  const code = c.req.param("code").toUpperCase();
  if (!CODE.test(code)) return c.json({ error: "not_found" }, 404);
  if (c.req.header("Upgrade") !== "websocket") return c.json({ error: "expected_websocket" }, 426);
  const stub = c.env.GAME.get(c.env.GAME.idFromName(code));
  const headers = new Headers(c.req.raw.headers);
  headers.set("x-user-id", c.var.user!.id);
  headers.set("x-user-name", encodeURIComponent(c.var.user!.name));
  return stub.fetch(new Request(c.req.raw.url, { headers }));
});
