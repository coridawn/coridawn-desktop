"use client";

import * as React from "react";
import { subscribeLogoutEvents } from "@coridawn/auth/client";
import { unregisterCaptureServiceWorkersAndCaches } from "@/components/pwa-register";

export function AuthSessionSyncGuard({ signInUrl }: { signInUrl: string }) {
  React.useEffect(() => {
    const redirectOut = () => {
      void unregisterCaptureServiceWorkersAndCaches().finally(() => {
        window.location.replace(signInUrl);
      });
    };

    const lastVerifiedAtRef = { current: 0 };

    const verifySession = async () => {
      lastVerifiedAtRef.current = Date.now();
      try {
        const res = await fetch("/api/auth/session-status", {
          cache: "no-store",
        });
        if (!res.ok) {
          redirectOut();
          return;
        }
        const data = (await res.json()) as { authenticated?: boolean };
        if (!data.authenticated) {
          redirectOut();
        }
      } catch {
        // leave current view if offline
      }
    };

    const unsub = subscribeLogoutEvents(redirectOut);

    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted) {
        void verifySession();
      }
    };
    const onFocusOrVisible = () => {
      if (document.visibilityState === "visible") {
        if (Date.now() - lastVerifiedAtRef.current < 10_000) return;
        void verifySession();
      }
    };

    window.addEventListener("pageshow", onPageShow);
    window.addEventListener("focus", onFocusOrVisible);
    document.addEventListener("visibilitychange", onFocusOrVisible);

    return () => {
      unsub();
      window.removeEventListener("pageshow", onPageShow);
      window.removeEventListener("focus", onFocusOrVisible);
      document.removeEventListener("visibilitychange", onFocusOrVisible);
    };
  }, [signInUrl]);

  return null;
}
