/**
 * Sends uncaught browser errors to /api/log so they show up in Workers Logs (E10-1).
 * At most MAX_REPORTS per page load, duplicates skipped, never throws.
 */
const MAX_REPORTS = 5;
let sent = 0;
const seen = new Set<string>();

export function reportError(error: unknown, source: string): void {
  const err = error instanceof Error ? error : new Error(String(error));
  const key = `${source}:${err.message}`;
  if (sent >= MAX_REPORTS || seen.has(key)) return;
  seen.add(key);
  sent++;
  const body = JSON.stringify({ message: err.message, stack: err.stack, url: location.pathname, source });
  try {
    if (!navigator.sendBeacon?.("/api/log", new Blob([body], { type: "application/json" }))) {
      void fetch("/api/log", { method: "POST", body, headers: { "Content-Type": "application/json" }, keepalive: true }).catch(() => {});
    }
  } catch {
    // Reporting must never break the page.
  }
}

export function installErrorReporting(): void {
  window.addEventListener("error", (e) => reportError(e.error ?? e.message, "window"));
  window.addEventListener("unhandledrejection", (e) => reportError(e.reason, "promise"));
}
