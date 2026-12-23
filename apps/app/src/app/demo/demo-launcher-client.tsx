"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  TryLiveDemoCard,
  type DemoWorkspaceItem,
} from "@/features/demo";

export function DemoLauncherClient({
  nextResetAtIso,
}: {
  nextResetAtIso: string;
}) {
  const router = useRouter();
  const [isLaunching, setIsLaunching] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const handleLaunch = async (workspace: DemoWorkspaceItem) => {
    setIsLaunching(true);
    setError(null);
    try {
      const res = await fetch("/api/demo/enter", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspaceKey: workspace.key }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setError(data.error ?? "Could not start the demo sandbox.");
        setIsLaunching(false);
        return;
      }
      router.push("/dashboard");
    } catch {
      setError("Network error while starting the demo sandbox.");
      setIsLaunching(false);
    }
  };

  return (
    <TryLiveDemoCard
      nextResetAtIso={nextResetAtIso}
      isLaunching={isLaunching}
      error={error}
      onLaunch={(ws) => {
        void handleLaunch(ws);
      }}
      onRetry={() => setError(null)}
    />
  );
}
