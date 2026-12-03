"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@indisoftpro/ui/components/ui/button";

export default function DemoEntryPage() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  const enterDemo = async () => {
    setError(null);
    try {
      const res = await fetch("/api/demo/enter", { method: "POST" });
      const data = (await res.json()) as {
        ok: boolean;
        redirectTo?: string;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.redirectTo) {
        setError(data.error ?? "Unable to start demo workspace.");
        return;
      }
      router.replace(data.redirectTo);
    } catch {
      setError("Network error while starting demo workspace.");
    }
  };

  useEffect(() => {
    void enterDemo();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-background p-6 text-center">
      <div className="max-w-md space-y-2">
        <h1 className="text-lg font-semibold text-foreground">
          Preparing Live Demo Workspace
        </h1>
        <p className="text-sm text-muted-foreground">
          Loading Kaveri Industrial &amp; Hardware Supplies Pvt. Ltd. (FY
          2026-27)…
        </p>
      </div>
      {error && (
        <div className="space-y-3">
          <p className="text-sm text-destructive">{error}</p>
          <Button type="button" size="sm" onClick={() => void enterDemo()}>
            Retry
          </Button>
        </div>
      )}
    </div>
  );
}
