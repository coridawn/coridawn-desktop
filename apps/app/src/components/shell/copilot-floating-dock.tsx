"use client";

import * as React from "react";
import { Button } from "@coridawn/ui/components/ui/button";
import { Input } from "@coridawn/ui/components/ui/input";
import {
  MicIcon,
  PanelLeftIcon,
  PlusIcon,
  SparklesIcon,
} from "@coridawn/ui/components/ui/icons";
import { useCompanyPathname } from "@/lib/company-urls";
import { cn } from "@coridawn/ui/lib/utils";
import { useAiPanel } from "./ai-panel-context";

/**
 * Floating bottom pill dock ("Work with Coridawn Scout").
 * Visible whenever the right-hand Scout side panel is collapsed and not on /assistant.
 */
export function CopilotFloatingDock({
  hiddenByHero = false,
}: {
  hiddenByHero?: boolean;
}) {
  const { open, setOpen, ask, draftInput, setDraftInput } = useAiPanel();
  const companyPathname = useCompanyPathname();
  const [draft, setDraft] = React.useState(draftInput ?? "");

  React.useEffect(() => {
    if (!open && draftInput && !draft) {
      setDraft(draftInput);
    }
  }, [draft, draftInput, open]);

  if (open || companyPathname.startsWith("/assistant")) return null;

  const dockToPanel = () => {
    if (draft.trim()) {
      setDraftInput?.(draft);
    }
    setOpen(true);
  };

  const submitDraft = () => {
    const clean = draft.trim();
    if (!clean) {
      dockToPanel();
      return;
    }
    setDraft("");
    setDraftInput?.("");
    ask(clean);
  };

  return (
    <div
      data-testid="copilot-floating-dock"
      aria-hidden={hiddenByHero || undefined}
      inert={hiddenByHero || undefined}
      className={cn(
        "pointer-events-none fixed inset-x-0 bottom-4 z-30 flex justify-center px-4 transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none print:hidden",
        hiddenByHero
          ? "translate-y-8 opacity-0"
          : "translate-y-0 opacity-100",
      )}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submitDraft();
        }}
        className={cn(
          "flex w-full max-w-md items-center gap-1.5 rounded-full bg-card px-2 py-1.5 shadow-floating-pill transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
          hiddenByHero ? "pointer-events-none" : "pointer-events-auto",
        )}
      >
        <Button
          type="button"
          size="icon"
          variant="tertiary"
          aria-label="Open Coridawn Scout"
          onClick={dockToPanel}
          className="shrink-0 rounded-full bg-ai/10 text-ai hover:bg-ai/15"
        >
          <SparklesIcon weight="fill" aria-hidden="true" />
        </Button>

        <Input
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            setDraftInput?.(e.target.value);
          }}
          placeholder="Work with Coridawn Scout"
          aria-label="Work with Coridawn Scout"
          data-testid="copilot-floating-dock-input"
          className="h-8 min-w-0 flex-1 border-0 bg-transparent px-1 text-sm shadow-none focus-visible:ring-0"
        />

        <div className="flex shrink-0 items-center gap-0.5">
          <Button
            type="button"
            size="icon"
            variant="tertiary"
            aria-label="New Scout task or attach"
            onClick={dockToPanel}
          >
            <PlusIcon aria-hidden="true" />
          </Button>
          <span className="h-4 w-px bg-border" aria-hidden="true" />
          <Button
            type="button"
            size="icon"
            variant="tertiary"
            aria-label="Open Scout voice mode"
            onClick={dockToPanel}
          >
            <MicIcon aria-hidden="true" />
          </Button>
          <span className="h-4 w-px bg-border" aria-hidden="true" />
          <Button
            type="button"
            size="icon"
            variant="tertiary"
            aria-label="Dock Scout side panel"
            data-testid="copilot-dock-open-btn"
            onClick={dockToPanel}
          >
            <PanelLeftIcon aria-hidden="true" />
          </Button>
        </div>
      </form>
    </div>
  );
}
