"use client";

/**
 * Keyboard shortcuts overlay for DataGrid.
 * Opened with ? key, lists all available shortcuts.
 */

import React, { useState } from "react";
import {
  Dialog,
  DialogDescription,
  DialogHeader,
  DialogPopup,
  DialogTitle,
} from "@coridawn/ui/components/ui/dialog";
import { Input } from "@coridawn/ui/components/ui/input";
import { Kbd, KbdGroup } from "@coridawn/ui/components/ui/kbd";
import { SectionLabel } from "@coridawn/ui/components/ui/section-label";
import { SearchIcon } from "@coridawn/ui/components/ui/icons";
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
      <DialogPopup className="max-w-2xl overflow-hidden">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>

        <div className="flex max-h-120 flex-col gap-4 overflow-y-auto px-5 py-4">
          {/* Search */}
          <div className="relative">
            <SearchIcon
              className="pointer-events-none absolute start-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              size="sm"
              type="search"
              placeholder="Search shortcuts..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="ps-8"
              autoFocus
            />
          </div>

          {filteredShortcuts.length === 0 && (
            <div className="flex h-32 items-center justify-center text-sm text-muted-foreground">
              No shortcuts found
            </div>
          )}

          {Object.entries(groups).map(([groupName, groupShortcuts]) => {
            if (groupShortcuts.length === 0) return null;

            return (
              <div key={groupName} className="flex flex-col gap-2">
                <SectionLabel>{groupName}</SectionLabel>
                <div className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5">
                  {groupShortcuts.map((shortcut) => (
                    <div key={shortcut.action} className="contents">
                      <div className="flex items-center justify-end gap-2 pr-2 text-right text-sm text-muted-foreground">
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
      </DialogPopup>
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
