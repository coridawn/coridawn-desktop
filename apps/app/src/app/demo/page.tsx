import { computeNextHourlyResetIso } from "@/features/demo";
import { DemoLauncherClient } from "./demo-launcher-client";

export const dynamic = "force-dynamic";

export default function DemoPage() {
  const nextResetAtIso = computeNextHourlyResetIso();
  return (
    <main className="mx-auto flex min-h-screen max-w-5xl items-center justify-center px-4 py-10">
      <DemoLauncherClient nextResetAtIso={nextResetAtIso} />
    </main>
  );
}
