"use client";

import * as React from "react";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPopup,
  DialogTitle,
} from "@coridawn/ui/components/ui/dialog";
import { Kbd } from "@coridawn/ui/components/ui/kbd";
import { Switch } from "@coridawn/ui/components/ui/switch";
import { KeyboardIcon } from "@coridawn/ui/components/ui/icons";
import { GO_TO_SHORTCUTS } from "@/config/nav-manifest";
import { useFavorites } from "../favorites-context";
import { useShell } from "../shell-context";
import { TALLY_CA_PRO_SHORTCUTS } from "../workspace-mode";

const GLOBAL_SHORTCUTS: ReadonlyArray<{
  keys: readonly string[];
  label: string;
}> = [
  { keys: ["Ctrl", "K"], label: "Open command palette & search" },
  { keys: ["/"], label: "Quick search from anywhere" },
  { keys: ["["], label: "Collapse or expand primary sidebar" },
  { keys: ["]"], label: "Hide or show section sidebar" },
  {
    keys: ["Alt", "Shift", "S"],
    label: "Add or remove current page from Starred",
  },
  { keys: ["Alt", "↑ / ↓"], label: "Move focused Starred item up or down" },
  { keys: ["Ctrl", "J"], label: "Toggle Scout AI assistant panel" },
  { keys: ["?"], label: "Open this keyboard shortcuts guide" },
];

const A11Y_SHORTCUTS: ReadonlyArray<{
  keys: readonly string[];
  label: string;
}> = [
  { keys: ["Tab"], label: "Reveal Skip to main content link" },
  { keys: ["M"], label: "Mute or unmute mic in Voice Call" },
  { keys: ["Space"], label: "Push-to-talk when enabled in Voice Call" },
  { keys: ["←", "→"], label: "Resize focused DataGrid column" },
  { keys: ["Esc"], label: "Close dialogs, popovers, or stop Scout" },
];

export function KeyboardShortcutsModal(): React.ReactElement | null {
  const {
    preferences,
    updatePreferences,
    shortcutsModalOpen,
    setShortcutsModalOpen,
  } = useFavorites();
  const { workspaceMode, setWorkspaceMode } = useShell();

  return (
    <Dialog open={shortcutsModalOpen} onOpenChange={setShortcutsModalOpen}>
      <DialogPopup className="max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <KeyboardIcon
              className="size-4 text-foreground"
              aria-hidden="true"
            />
            <span>Keyboard shortcuts</span>
          </DialogTitle>
          <DialogDescription>
            Navigate across your books and create entries without leaving the
            keyboard. Shortcuts never fire while typing in an input or editor.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-5 py-2 max-h-96 overflow-y-auto">
          <div className="flex items-center justify-between rounded-lg border border-border bg-surface-secondary px-3.5 py-2.5">
            <div className="flex flex-col">
              <span className="text-sm font-medium text-foreground">
                Enable Go-to chord shortcuts (G then key)
              </span>
              <span className="text-xs text-muted-foreground">
                Press G followed by a letter within 1 second to jump to a page.
              </span>
            </div>
            <Switch
              aria-label="Enable Go-to chord shortcuts"
              checked={preferences.gotoShortcutsEnabled}
              onCheckedChange={(checked) => {
                void updatePreferences({
                  gotoShortcutsEnabled: Boolean(checked),
                });
              }}
            />
          </div>

          <div className="flex flex-col gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Workspace &amp; Navigation
            </h3>
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {GLOBAL_SHORTCUTS.map((item) => (
                <div
                  key={item.label}
                  className="flex items-center justify-between gap-2 rounded-md border border-border bg-card px-2.5 py-1.5 text-xs"
                >
                  <span className="text-foreground truncate">{item.label}</span>
                  <span className="flex items-center gap-1 shrink-0">
                    {item.keys.map((k) => (
                      <Kbd key={k}>{k}</Kbd>
                    ))}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between rounded-lg border border-border bg-surface-secondary px-3.5 py-2.5">
            <div className="flex flex-col">
              <span className="text-sm font-medium text-foreground">
                CA Pro mode (Tally F4–F9 shortcuts)
              </span>
              <span className="text-xs text-muted-foreground">
                Enables F4–F9 voucher shortcuts, Dr/Cr terms, and compact
                register density.
              </span>
            </div>
            <Switch
              aria-label="Enable CA Pro workspace mode"
              checked={workspaceMode === "ca_pro"}
              onCheckedChange={(checked) => {
                setWorkspaceMode(checked ? "ca_pro" : "founder");
              }}
            />
          </div>

          <div className="flex flex-col gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              CA Pro Tally Shortcuts (F4–F9)
            </h3>
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {TALLY_CA_PRO_SHORTCUTS.map((sc) => (
                <div
                  key={sc.key}
                  className="flex items-center justify-between gap-2 rounded-md border border-border bg-card px-2.5 py-1.5 text-xs"
                >
                  <span className="truncate text-foreground">
                    {workspaceMode === "ca_pro" ? sc.label : sc.founderLabel}
                  </span>
                  <Kbd>{sc.key}</Kbd>
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Accessibility &amp; Voice Call
            </h3>
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {A11Y_SHORTCUTS.map((item) => (
                <div
                  key={item.label}
                  className="flex items-center justify-between gap-2 rounded-md border border-border bg-card px-2.5 py-1.5 text-xs"
                >
                  <span className="text-foreground truncate">{item.label}</span>
                  <span className="flex items-center gap-1 shrink-0">
                    {item.keys.map((k) => (
                      <Kbd key={k}>{k}</Kbd>
                    ))}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Go-to Chords
            </h3>
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {GO_TO_SHORTCUTS.map((sc) => {
                const parts = sc.chord.split(" ");
                return (
                  <div
                    key={sc.entryId}
                    className="flex items-center justify-between gap-2 rounded-md border border-border bg-card px-2.5 py-1.5 text-xs"
                  >
                    <span className="text-foreground truncate">
                      Go to {sc.title}
                    </span>
                    <span className="flex items-center gap-1 shrink-0">
                      {parts.map((p) => (
                        <Kbd key={p}>{p}</Kbd>
                      ))}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="secondary"
            onClick={() => setShortcutsModalOpen(false)}
          >
            Close
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
