"use client";

import { useEffect } from "react";
import { broadcastLogout } from "@indisoftpro/auth/client";

export function LogoutClient() {
  useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/auth/logout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
      signal: controller.signal,
    })
      .catch(() => {})
      .finally(() => {
        if (controller.signal.aborted) return;
        broadcastLogout();
        window.location.replace("/sign-in");
      });
    return () => {
      controller.abort();
    };
  }, []);

  return (
    <main className="flex min-h-dvh items-center justify-center bg-background px-4">
      <p className="text-muted-foreground text-sm">Signing you out…</p>
    </main>
  );
}
