// GitHub Pages entry point.
//
// Ported from the Muse space's client/src/main.tsx. Host adaptations
// only: the SDK's shared QueryClient is replaced by an own
// QueryClient (same defaults the app relied on), the generated-space
// root wrapper by a plain #root mount, and there is no widget target
// on GitHub (App only, no Widget/spaceTarget). The PWA service
// worker is registered here. App.tsx and the card/panel/tool modules
// are the Muse v2026.12.31-12 code; see README.md.

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./theme.css";

const queryClient = new QueryClient();

const rootEl = document.getElementById("root");
if (!rootEl) {
  throw new Error("missing root element");
}

createRoot(rootEl).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </StrictMode>,
);

// PWA service worker (GitHub-only platform addition): register, check
// for updates on load, and reload once when an updated worker takes
// control of a page that already had a controller — never on first
// install, and guarded by a namespaced session flag so it cannot
// loop. The worker itself deletes only hk-live-dashboard-* caches
// (see sw.js), so sibling apps on the shared dixonary-muse.github.io
// origin are safe, and live open-data responses are never cached.
if ("serviceWorker" in navigator) {
  const hadController = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!hadController) return;
    try {
      if (sessionStorage.getItem("hk-live-dashboard:sw-reloaded")) return;
      sessionStorage.setItem("hk-live-dashboard:sw-reloaded", "1");
    } catch {
      /* session storage unavailable; still reload once below */
    }
    window.location.reload();
  });
  window.addEventListener("load", () => {
    navigator.serviceWorker
      .register("./sw.js")
      .then((registration) => registration.update())
      .catch(() => {
        /* offline shell is best-effort; the app itself still runs */
      });
  });
}
