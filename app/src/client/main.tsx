import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router";
import { AuthProvider } from "./auth";
import { App } from "./App";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { installErrorReporting } from "./errorReport";
import "./index.css";

if (import.meta.env.PROD) installErrorReporting();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ErrorBoundary>
      <BrowserRouter>
        <AuthProvider>
          <App />
        </AuthProvider>
      </BrowserRouter>
    </ErrorBoundary>
  </StrictMode>,
);

// App shell cache so the decks page opens without a connection (E4-7). Production only:
// in development the service worker would serve stale modules.
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    void navigator.serviceWorker.register("/sw.js");
    // On the first visit the page loads before the service worker controls it, so nothing it
    // loaded is cached yet. Once it takes control, load the deck pages (separate chunks) and
    // request every asset again (served from the HTTP cache) so the worker stores them all.
    const warm = () => {
      void Promise.allSettled([import("./pages/DecksPage"), import("./pages/DeckPage")]).then(() => {
        const assets = performance
          .getEntriesByType("resource")
          .map((e) => new URL(e.name))
          .filter((u) => u.origin === location.origin && u.pathname.startsWith("/assets/"));
        for (const u of new Set(assets.map((a) => a.href))) void fetch(u).catch(() => {});
      });
    };
    if (navigator.serviceWorker.controller) setTimeout(warm, 3000);
    else navigator.serviceWorker.addEventListener("controllerchange", warm, { once: true });
  });
}
