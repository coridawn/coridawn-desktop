"use client";

import * as React from "react";
import { subscribeLogoutEvents } from "@indisoftpro/auth/client";

export async function unregisterCaptureServiceWorkersAndCaches(): Promise<void> {
  if (typeof window === "undefined") return;
  try {
    if ("serviceWorker" in navigator) {
      const registrations = await navigator.serviceWorker.getRegistrations();
      await Promise.all(
        registrations.map(async (reg) => {
          try {
            reg.active?.postMessage({ type: "CLEAR_CACHES" });
          } catch {
            // ignore postMessage errors on teardown
          }
          await reg.unregister();
        }),
      );
    }
  } catch {
    // best-effort teardown on logout
  }
  try {
    if ("caches" in window) {
      const keys = await window.caches.keys();
      await Promise.all(keys.map((key) => window.caches.delete(key)));
    }
  } catch {
    // best-effort cache cleanup on logout
  }
}

export function PwaRegister() {
  React.useEffect(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) {
      return;
    }
    navigator.serviceWorker.register("/sw.js").catch(() => {
      // Service worker registration is best-effort for Android Web Share Target.
    });
    const unsubscribe = subscribeLogoutEvents(() => {
      void unregisterCaptureServiceWorkersAndCaches();
    });
    return () => {
      unsubscribe();
    };
  }, []);

  return null;
}
