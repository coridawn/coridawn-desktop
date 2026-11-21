"use client";

import { useEffect } from "react";
import { broadcastLogout } from "@indisoftpro/auth/client";

export function LogoutClient() {
  useEffect(() => {
    void fetch("/api/auth/logout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    }).finally(() => {
      broadcastLogout();
      window.location.replace("/sign-in");
    });
  }, []);

  return (
    <main className="flex min-h-dvh items-center justify-center bg-background px-4">
      <p className="text-muted-foreground text-sm">Signing you out…</p>
    </main>
  );
}
