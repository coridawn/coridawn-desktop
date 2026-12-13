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
import { useAiPanel } from "./ai-panel-context";

/**
 * Polaris v2.0-inspired floating bottom pill dock ("Work with Coridawn Copilot").
 * Visible whenever the right-hand Copilot side-panel is collapsed or closed.
 */
export function CopilotFloatingDock() {
  const { open, setOpen, ask, draftInput, setDraftInput } = useAiPanel();
  const [draft, setDraft] = React.useState(draftInput ?? "");

  React.useEffect(() => {
    if (!open && draftInput && !draft) {
      setDraft(draftInput);
    }
  }, [draft, draftInput, open]);

  if (open) return null;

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
      className="pointer-events-none fixed inset-x-0 bottom-4 z-30 flex justify-center px-4 print:hidden"
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submitDraft();
        }}
        className="pointer-events-auto flex w-full max-w-md items-center gap-1.5 rounded-full bg-card px-2 py-1.5 shadow-floating-pill transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
      >
        <Button
          type="button"
          size="icon"
          variant="tertiary"
          aria-label="Open Coridawn Copilot"
          onClick={dockToPanel}
          className="shrink-0 rounded-full bg-ai/10 text-ai hover:bg-ai/15"
        >
          <SparklesIcon className="size-4" weight="fill" aria-hidden="true" />
        </Button>

        <Input
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            setDraftInput?.(e.target.value);
          }}
          placeholder="Work with Coridawn Copilot"
          aria-label="Work with Coridawn Copilot"
          data-testid="copilot-floating-dock-input"
          className="h-8 min-w-0 flex-1 border-0 bg-transparent px-1 text-sm shadow-none focus-visible:ring-0"
        />

        <div className="flex shrink-0 items-center gap-0.5">
          <Button
            type="button"
            size="icon"
            variant="tertiary"
            aria-label="New Copilot task or attach"
            onClick={dockToPanel}
            className="rounded-full text-muted-foreground hover:text-foreground"
          >
            <PlusIcon className="size-4" aria-hidden="true" />
          </Button>
          <span className="h-4 w-px bg-border" aria-hidden="true" />
          <Button
            type="button"
            size="icon"
            variant="tertiary"
            aria-label="Open Copilot voice mode"
            onClick={dockToPanel}
            className="rounded-full text-muted-foreground hover:text-foreground"
          >
            <MicIcon className="size-4" aria-hidden="true" />
          </Button>
          <span className="h-4 w-px bg-border" aria-hidden="true" />
          <Button
            type="button"
            size="icon"
            variant="tertiary"
            aria-label="Dock Copilot side panel"
            data-testid="copilot-dock-open-btn"
            onClick={dockToPanel}
            className="rounded-full text-muted-foreground hover:text-foreground"
          >
            <PanelLeftIcon className="size-4" aria-hidden="true" />
          </Button>
        </div>
      </form>
    </div>
  );
}
