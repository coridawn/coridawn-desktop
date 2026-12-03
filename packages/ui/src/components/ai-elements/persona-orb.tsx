"use client";

import { MicIcon, SparklesIcon } from "@indisoftpro/ui/components/ui/icons";
import { Spinner } from "@indisoftpro/ui/components/ui/spinner";
import { cn } from "@indisoftpro/ui/lib/utils";

export type VoiceOrbState = "idle" | "listening" | "thinking" | "speaking";

export function PersonaOrb({
  state,
  className,
}: {
  state: VoiceOrbState;
  className?: string;
}) {
  return (
    <div
      data-slot="ai-persona-orb"
      data-state={state}
      className={cn(
        "relative flex size-16 items-center justify-center rounded-full bg-card shadow-card transition-colors",
        state === "listening" && "bg-primary/10",
        state === "speaking" && "bg-ai/10",
        className,
      )}
    >
      {state === "thinking" ? (
        <Spinner className="size-6 text-primary" aria-hidden="true" />
      ) : state === "listening" ? (
        <MicIcon className="size-6 text-primary" aria-hidden="true" />
      ) : (
        <SparklesIcon
          className="size-6 text-ai"
          weight="fill"
          aria-hidden="true"
        />
      )}
    </div>
  );
}
