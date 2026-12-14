import type { DeckContent, DeckDetail, DeckSummary, GameSettings } from "@cp/shared";
import type { CardBatchResponse, CardDetailResponse, CardSyncStatus, MeResponse, SearchEntry } from "@cp/shared";

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export async function get<T>(path: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(path, { credentials: "same-origin", signal });
  if (!res.ok) throw new ApiError(res.status, `${path} failed (${res.status})`);
  return (await res.json()) as T;
}

export async function send<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(path, {
    method,
    credentials: "same-origin",
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string; message?: string };
    throw new ApiError(res.status, err.message ?? err.error ?? `${path} failed (${res.status})`);
  }
  return (await res.json()) as T;
}

export const api = {
  me: () => get<MeResponse>("/api/me"),
  authConfig: () => get<{ mode: "guest" | "google" }>("/api/auth/config"),
  guestLogin: (name: string) => send<MeResponse>("POST", "/api/auth/guest", { name }),
  logout: () => fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" }),
  cardStatus: () => get<CardSyncStatus>("/api/cards/status"),
  cardIndexChunk: (chunk: number, version: string) =>
    get<SearchEntry[]>(`/api/cards/index/${chunk}?v=${encodeURIComponent(version)}`),
  cardsByIds: (ids: string[], signal?: AbortSignal) =>
    get<CardBatchResponse>(`/api/cards?ids=${ids.map(encodeURIComponent).join(",")}`, signal),
  decks: () => get<{ decks: DeckSummary[] }>("/api/decks"),
  deck: (id: string) => get<DeckDetail>(`/api/decks/${id}`),
  deckVersion: (id: string, v: number) =>
    get<{ version: number; note: string; created_at: string; content: DeckContent }>(`/api/decks/${id}/versions/${v}`),
  createDeck: (body: { name: string; content: DeckContent; color_identity: string; note?: string }) =>
    send<{ id: string }>("POST", "/api/decks", body),
  saveDeck: (id: string, body: { name?: string; content?: DeckContent; color_identity?: string; note?: string }) =>
    send<{ id: string; version: number }>("PUT", `/api/decks/${id}`, body),
  deleteDeck: (id: string) => send<{ ok: true }>("DELETE", `/api/decks/${id}`),
  createGame: (settings: GameSettings) => send<{ code: string }>("POST", "/api/games", { settings }),
  myGames: () => get<{ games: { code: string; name: string; status: string; created_at: string; host_id: string }[] }>("/api/games"),
  rulesStatus: () => get<{ version: string | null; chunks: number; effective: string | null }>("/api/rules/status"),
  rulesChunk: (n: number, v: string) => get<{ rules?: unknown[]; glossary?: unknown[]; effective?: string }>(`/api/rules/chunk/${n}?v=${encodeURIComponent(v)}`),
  card: (oracleId: string) => get<CardDetailResponse>(`/api/cards/${encodeURIComponent(oracleId)}`),
};
