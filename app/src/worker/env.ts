import type { User } from "@cp/shared";

import type { GameRoom } from "./game-room.js";

export interface Env {
  DB: D1Database;
  GAME: DurableObjectNamespace<GameRoom>;
  ASSETS: Fetcher;
  GOOGLE_CLIENT_ID: string;
  GOOGLE_CLIENT_SECRET: string;
  /** "guest" (pick a display name, no password) or "google". */
  AUTH_MODE: string;
  /** Comma-separated allowlist of Google emails. Empty means anyone may sign in. */
  ALLOWED_EMAILS: string;
}

export interface AppVars {
  user: User | null;
}

export type AppEnv = { Bindings: Env; Variables: AppVars };
