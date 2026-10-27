"use client";

import { authClient } from "@indisoftpro/auth/client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

export default function LogoutPage() {
  const router = useRouter();

  useEffect(() => {
    void authClient.signOut().finally(() => {
      router.replace("/");
      router.refresh();
    });
  }, [router]);

  return (
    <main className="flex min-h-dvh items-center justify-center bg-background px-4">
      <p className="text-muted-foreground text-sm">Signing you out…</p>
    </main>
  );
}
