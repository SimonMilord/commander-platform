import type { CardBatchResponse, CardDetailResponse, CardSyncStatus, MeResponse, SearchEntry } from "@cp/shared";

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function get<T>(path: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(path, { credentials: "same-origin", signal });
  if (!res.ok) throw new ApiError(res.status, `${path} failed (${res.status})`);
  return (await res.json()) as T;
}

export const api = {
  me: () => get<MeResponse>("/api/me"),
  logout: () => fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" }),
  cardStatus: () => get<CardSyncStatus>("/api/cards/status"),
  cardIndexChunk: (chunk: number, version: string) =>
    get<SearchEntry[]>(`/api/cards/index/${chunk}?v=${encodeURIComponent(version)}`),
  cardsByIds: (ids: string[], signal?: AbortSignal) =>
    get<CardBatchResponse>(`/api/cards?ids=${ids.map(encodeURIComponent).join(",")}`, signal),
  card: (oracleId: string) => get<CardDetailResponse>(`/api/cards/${encodeURIComponent(oracleId)}`),
};
