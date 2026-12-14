import type { User } from "@cp/shared";

export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  GOOGLE_CLIENT_ID: string;
  GOOGLE_CLIENT_SECRET: string;
  /** Comma-separated allowlist of Google emails. Empty means anyone may sign in. */
  ALLOWED_EMAILS: string;
}

export interface AppVars {
  user: User | null;
}

export type AppEnv = { Bindings: Env; Variables: AppVars };
