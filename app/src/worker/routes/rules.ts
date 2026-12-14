import { Hono } from "hono";
import type { AppEnv } from "../env.js";

export const rules = new Hono<AppEnv>();

rules.get("/status", async (c) => {
  const { results } = await c.env.DB.prepare("SELECT key, value FROM meta WHERE key LIKE 'rules_%'").all<{ key: string; value: string }>();
  const m = Object.fromEntries(results.map((r) => [r.key, r.value]));
  return c.json({ version: m.rules_version ?? null, chunks: Number(m.rules_chunks ?? 0), effective: m.rules_effective ?? null });
});

rules.get("/chunk/:n{[0-9]+}", async (c) => {
  const row = await c.env.DB.prepare("SELECT data FROM rules_chunks WHERE chunk = ?").bind(Number(c.req.param("n"))).first<{ data: string }>();
  if (!row) return c.json({ error: "not_found" }, 404);
  c.header("Cache-Control", c.req.query("v") ? "private, max-age=31536000, immutable" : "private, no-cache");
  c.header("Content-Type", "application/json");
  return c.body(row.data);
});
