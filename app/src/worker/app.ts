import { Hono } from "hono";
import type { MeResponse } from "@cp/shared";
import type { AppEnv } from "./env.js";
import { loadUser, requireUser } from "./session.js";
import { auth } from "./routes/auth.js";
import { cards } from "./routes/cards.js";
import { decks } from "./routes/decks.js";
import { games } from "./routes/games.js";
import { rules } from "./routes/rules.js";

export const app = new Hono<AppEnv>().basePath("/api");

app.use("*", loadUser);
app.route("/auth", auth);
// Card data is only served to signed-in players (private app; Scryfall data is not re-published).
app.use("/cards/*", requireUser);
app.route("/cards", cards);
app.use("/decks/*", requireUser);
app.route("/decks", decks);
app.use("/games/*", requireUser);
app.route("/games", games);
app.use("/rules/*", requireUser);
app.route("/rules", rules);
app.get("/me", (c) => c.json<MeResponse>({ user: c.var.user }));
app.notFound((c) => c.json({ error: "not_found" }, 404));
app.onError((err, c) => {
  console.error(err);
  return c.json({ error: "internal_error" }, 500);
});
