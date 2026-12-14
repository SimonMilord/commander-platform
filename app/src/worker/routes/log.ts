import { Hono } from "hono";
import type { AppEnv } from "../env.js";

/**
 * Browser error reports (E10-1). Nothing is stored in D1 (row writes are the scarce free-tier
 * resource): each report becomes one structured log line in Workers Logs, kept 7 days.
 */
export const clientLog = new Hono<AppEnv>();

const MAX_BODY = 4096;
const clip = (v: unknown, n: number) => (typeof v === "string" ? v.slice(0, n) : undefined);

clientLog.post("/", async (c) => {
  const text = await c.req.text();
  if (text.length > MAX_BODY) return c.json({ error: "too_large" }, 413);
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(text) as Record<string, unknown>;
  } catch {
    return c.json({ error: "bad_json" }, 400);
  }
  console.error(
    JSON.stringify({
      kind: "client_error",
      user: c.var.user?.id ?? null,
      message: clip(body.message, 500),
      stack: clip(body.stack, 2000),
      url: clip(body.url, 300),
      source: clip(body.source, 40),
      ua: clip(c.req.header("user-agent"), 200),
    }),
  );
  return c.body(null, 204);
});
