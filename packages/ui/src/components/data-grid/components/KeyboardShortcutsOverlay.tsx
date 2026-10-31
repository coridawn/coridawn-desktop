"use client";

/**
 * Keyboard shortcuts overlay for DataGrid.
 * Opened with ? key, lists all available shortcuts.
 */

import React, { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@indisoftpro/ui/components/ui/dialog";
import { Kbd, KbdGroup } from "@indisoftpro/ui/components/ui/kbd";
import { SectionLabel } from "@indisoftpro/ui/components/ui/section-label";
import { SearchIcon, XIcon } from "@indisoftpro/ui/components/ui/icons";
import type { KeyboardShortcut } from "../types";

interface KeyboardShortcutsOverlayProps {
  /** Whether overlay is open */
  open: boolean;
  /** Close callback */
  onOpenChange: (open: boolean) => void;
  /** Custom shortcuts */
  shortcuts?: KeyboardShortcut[];
  /** Title */
  title?: string;
  /** Description */
  description?: string;
}

export function KeyboardShortcutsOverlay({
  open,
  onOpenChange,
  shortcuts = [],
  title = "Keyboard shortcuts",
  description = "Press ? to toggle this overlay",
}: KeyboardShortcutsOverlayProps) {
  const [search, setSearch] = useState("");

  // Filter shortcuts based on search
  const filteredShortcuts = shortcuts.filter(
    (s) =>
      s.action.toLowerCase().includes(search.toLowerCase()) ||
      s.description.toLowerCase().includes(search.toLowerCase()) ||
      s.key.toLowerCase().includes(search.toLowerCase()),
  );

  // Group shortcuts by category
  const groups = {
    Navigation: filteredShortcuts.filter((s) =>
      [
        "moveUp",
        "moveDown",
        "moveLeft",
        "moveRight",
        "moveToStart",
        "moveToEnd",
        "moveToFirstRow",
        "moveToLastRow",
        "pageUp",
        "pageDown",
      ].includes(s.action),
    ),
    Editing: filteredShortcuts.filter((s) =>
      [
        "startEdit",
        "cancelEdit",
        "commitAndMoveRight",
        "commitAndMoveLeft",
        "commitAndMoveDown",
        "clearCell",
        "fillDown",
        "fillRight",
      ].includes(s.action),
    ),
    "Clipboard & History": filteredShortcuts.filter((s) =>
      ["copy", "paste", "undo", "redo"].includes(s.action),
    ),
    Selection: filteredShortcuts.filter((s) =>
      ["selectAll"].includes(s.action),
    ),
    Other: filteredShortcuts.filter((s) =>
      ["showShortcuts"].includes(s.action),
    ),
  };

  const formatKey = (shortcut: KeyboardShortcut): React.ReactNode => {
    const keys: React.ReactNode[] = [];

    if (shortcut.ctrl || shortcut.meta) {
      keys.push(<Kbd key="ctrl">⌘</Kbd>);
    }
    if (shortcut.shift) {
      keys.push(<Kbd key="shift">⇧</Kbd>);
    }
    if (shortcut.alt) {
      keys.push(<Kbd key="alt">⌥</Kbd>);
    }

    const key = shortcut.key;
    const displayKey =
      key === " " ? "Space" : key.length === 1 ? key.toUpperCase() : key;
    keys.push(<Kbd key="main">{displayKey}</Kbd>);

    return <KbdGroup>{keys}</KbdGroup>;
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[80vh] overflow-hidden">
        <DialogHeader>
          <div className="flex items-center justify-between">
            <div>
              <DialogTitle>{title}</DialogTitle>
              <DialogDescription>{description}</DialogDescription>
            </div>
            <button
              className="p-1 hover:bg-accent rounded-md transition-colors"
              aria-label="Close"
              onClick={() => onOpenChange(false)}
            >
              <XIcon className="h-5 w-5" />
            </button>
          </div>
        </DialogHeader>

        <div className="flex flex-col h-[calc(100%-100px)] overflow-y-auto py-4">
          {/* Search */}
          <div className="px-4 mb-4">
            <div className="relative">
              <SearchIcon className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input
                type="text"
                placeholder="Search shortcuts..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full pl-9 pr-4 py-2 text-sm bg-input border border-input rounded-md focus:outline-none focus:ring-2 focus:ring-ring"
                autoFocus
              />
            </div>
          </div>

          {filteredShortcuts.length === 0 && (
            <div className="flex items-center justify-center h-32 text-muted-foreground">
              No shortcuts found
            </div>
          )}

          {Object.entries(groups).map(([groupName, groupShortcuts]) => {
            if (groupShortcuts.length === 0) return null;

            return (
              <div key={groupName} className="px-4">
                <SectionLabel className="mb-2">{groupName}</SectionLabel>
                <div className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5">
                  {groupShortcuts.map((shortcut) => (
                    <div key={shortcut.action} className="contents">
                      <div className="flex items-center gap-2 text-right pr-2 text-sm text-muted-foreground">
                        {formatKey(shortcut)}
                      </div>
                      <div className="text-sm text-foreground">
                        {shortcut.description}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </DialogContent>
    </Dialog>
  );
}

// Default shortcuts for DataGrid
export const DEFAULT_DATAGRID_SHORTCUTS: KeyboardShortcut[] = [
  // Navigation
  { key: "↑", action: "moveUp", description: "Move up" },
  { key: "↓", action: "moveDown", description: "Move down" },
  { key: "←", action: "moveLeft", description: "Move left" },
  { key: "→", action: "moveRight", description: "Move right" },
  { key: "Home", action: "moveToStart", description: "Move to row start" },
  { key: "End", action: "moveToEnd", description: "Move to row end" },
  {
    key: "Home",
    ctrl: true,
    action: "moveToFirstRow",
    description: "Move to first row",
  },
  {
    key: "End",
    ctrl: true,
    action: "moveToLastRow",
    description: "Move to last row",
  },
  { key: "PageUp", action: "pageUp", description: "Page up" },
  { key: "PageDown", action: "pageDown", description: "Page down" },

  // Editing
  { key: "Enter", action: "startEdit", description: "Start editing" },
  { key: "F2", action: "startEdit", description: "Start editing" },
  { key: "Escape", action: "cancelEdit", description: "Cancel editing" },
  {
    key: "Tab",
    action: "commitAndMoveRight",
    description: "Commit and move right",
  },
  {
    key: "Tab",
    shift: true,
    action: "commitAndMoveLeft",
    description: "Commit and move left",
  },
  {
    key: "Enter",
    shift: true,
    action: "commitAndMoveDown",
    description: "Commit and move down",
  },
  { key: "Delete", action: "clearCell", description: "Clear cell" },
  { key: "d", ctrl: true, action: "fillDown", description: "Fill down" },
  { key: "r", ctrl: true, action: "fillRight", description: "Fill right" },

  // Clipboard & History
  { key: "c", ctrl: true, action: "copy", description: "Copy selection" },
  { key: "v", ctrl: true, action: "paste", description: "Paste" },
  { key: "z", ctrl: true, action: "undo", description: "Undo" },
  { key: "z", ctrl: true, shift: true, action: "redo", description: "Redo" },

  // Selection
  { key: "a", ctrl: true, action: "selectAll", description: "Select all" },

  // Other
  {
    key: "?",
    shift: true,
    action: "showShortcuts",
    description: "Show shortcuts",
  },
];
