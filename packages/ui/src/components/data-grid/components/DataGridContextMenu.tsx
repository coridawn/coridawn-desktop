"use client";

/**
 * Context menu for DataGrid cells and rows.
 * Provides quick actions on right-click.
 */

import React, { useEffect, useState, useCallback } from "react";
import {
  Menu,
  MenuTrigger,
  MenuPopup,
  MenuItem,
  MenuSeparator,
  MenuGroupLabel,
  MenuShortcut,
  MenuGroup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuCheckboxItem,
  MenuArrow,
  MenuSubPopup,
  MenuSubTrigger,
  MenuSub,
} from "@indisoftpro/ui/components/ui/menu";
import {
  CopyIcon,
  PasteIcon,
  EditIcon,
  TrashIcon,
  PlusIcon,
  EyeIcon,
  FilterIcon,
  ColumnsIcon,
  PinIcon,
  ArrowUpDownIcon,
  CalculatorIcon,
  UndoIcon,
  RedoIcon,
} from "@indisoftpro/ui/components/ui/icons";
import type { RangeSelectionState } from "../types";

interface ContextMenuProps {
  /** Menu trigger element ref */
  triggerRef: React.RefObject<HTMLButtonElement | null>;
  /** Whether menu is open */
  open: boolean;
  /** Close menu callback */
  onClose: () => void;
  /** Current cell context */
  cellContext?: {
    rowId: string;
    columnId: string;
    value: unknown;
    row: Record<string, unknown>;
    column: {
      id: string;
      label?: string;
      dataType?: string;
      editable?: boolean;
    };
  } | null;
  /** Current row context */
  rowContext?: {
    rowId: string;
    row: Record<string, unknown>;
  } | null;
  /** Selected row IDs */
  selectedRowIds: string[];
  /** Selected cell range */
  selectedRange?: RangeSelectionState | null;
  /** Callbacks */
  onCopy?: () => Promise<void>;
  onPaste?: () => Promise<void>;
  onEdit?: () => void;
  onDelete?: () => void;
  onDuplicate?: () => void;
  onView?: () => void;
  onAddRow?: () => void;
  onFillDown?: () => void;
  onFillRight?: () => void;
  onUndo?: () => void;
  onRedo?: () => void;
  onFilter?: (columnId: string) => void;
  onSortAsc?: (columnId: string) => void;
  onSortDesc?: (columnId: string) => void;
  onClearSort?: (columnId: string) => void;
  onPinLeft?: (columnId: string) => void;
  onPinRight?: (columnId: string) => void;
  onUnpin?: (columnId: string) => void;
  onHideColumn?: (columnId: string) => void;
  onAutoSize?: (columnId: string) => void;
  /** State */
  showGridlines: boolean;
  showZebra: boolean;
  columnPinned?: "left" | "right" | null;
  canUndo: boolean;
  canRedo: boolean;
  isEditing: boolean;
  /** Callbacks with boolean parameter for checkbox integration */
  onToggleGridlines?: (checked: boolean) => void;
  onToggleZebra?: (checked: boolean) => void;
}

export function DataGridContextMenu({
  triggerRef,
  open,
  onClose,
  cellContext,
  rowContext,
  selectedRowIds,
  selectedRange,
  onCopy,
  onPaste,
  onEdit,
  onDelete,
  onDuplicate,
  onView,
  onAddRow,
  onFillDown,
  onFillRight,
  onUndo,
  onRedo,
  onFilter,
  onSortAsc,
  onSortDesc,
  onClearSort,
  onPinLeft,
  onPinRight,
  onUnpin,
  onHideColumn,
  onAutoSize,
  onToggleGridlines,
  onToggleZebra,
  showGridlines,
  showZebra,
  columnPinned,
  canUndo,
  canRedo,
  isEditing,
}: ContextMenuProps) {
  const [subMenuOpen, setSubMenuOpen] = useState<string | null>(null);

  const handleAction = useCallback(
    (action: () => void | Promise<void>) => {
      onClose();
      action();
    },
    [onClose],
  );

  // Handle click outside
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };

    if (open) {
      document.addEventListener("keydown", handleKeyDown);
    }
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const hasSelection = selectedRowIds.length > 0 || !!selectedRange;
  const hasCellContext = !!cellContext;
  const hasRowContext = !!rowContext;
  const columnId = cellContext?.column.id;

  return (
    <Menu open={open} onOpenChange={onClose}>
      <MenuTrigger ref={triggerRef} />
      <MenuPopup className="w-56 min-w-[220px]" sideOffset={4} alignOffset={-4}>
        {/* Cell/Row Actions */}
        {(hasCellContext || hasRowContext) && (
          <>
            <MenuGroup>
              {hasCellContext && !isEditing && (
                <MenuItem
                  onSelect={() => handleAction(() => onEdit?.())}
                  disabled={!cellContext?.column.editable}
                >
                  <EditIcon className="h-4 w-4" />
                  Edit cell
                  <MenuShortcut>Enter</MenuShortcut>
                </MenuItem>
              )}

              {hasCellContext && isEditing && (
                <>
                  <MenuItem
                    onSelect={() => handleAction(() => onPaste?.())}
                    disabled={!onPaste}
                  >
                    <PasteIcon className="h-4 w-4" />
                    Paste
                    <MenuShortcut>Ctrl+V</MenuShortcut>
                  </MenuItem>
                  <MenuSeparator />
                </>
              )}

              {hasRowContext && (
                <>
                  <MenuItem onSelect={() => handleAction(() => onView?.())}>
                    <EyeIcon className="h-4 w-4" />
                    View row
                  </MenuItem>
                  <MenuItem
                    onSelect={() => handleAction(() => onDuplicate?.())}
                  >
                    <PlusIcon className="h-4 w-4" />
                    Duplicate row
                  </MenuItem>
                  <MenuItem
                    onSelect={() => handleAction(() => onDelete?.())}
                    className="text-destructive focus:text-destructive"
                  >
                    <TrashIcon className="h-4 w-4" />
                    Delete row
                  </MenuItem>
                  <MenuSeparator />
                </>
              )}

              <MenuItem onSelect={() => handleAction(() => onAddRow?.())}>
                <PlusIcon className="h-4 w-4" />
                Add new row
              </MenuItem>
            </MenuGroup>

            {/* Selection actions */}
            {hasSelection && (
              <MenuGroup>
                <MenuItem
                  onSelect={() => handleAction(() => onCopy?.())}
                  disabled={!onCopy}
                >
                  <CopyIcon className="h-4 w-4" />
                  Copy selection
                  <MenuShortcut>Ctrl+C</MenuShortcut>
                </MenuItem>
                {!isEditing && onPaste && (
                  <MenuItem onSelect={() => handleAction(() => onPaste?.())}>
                    <PasteIcon className="h-4 w-4" />
                    Paste
                    <MenuShortcut>Ctrl+V</MenuShortcut>
                  </MenuItem>
                )}
                {selectedRange &&
                  selectedRange.startRowId &&
                  selectedRange.startColumnId &&
                  selectedRange.endRowId &&
                  selectedRange.endColumnId && (
                    <>
                      <MenuSeparator />
                      <MenuItem
                        onSelect={() => handleAction(() => onFillDown?.())}
                      >
                        <ArrowUpDownIcon className="h-4 w-4" />
                        Fill down
                        <MenuShortcut>Ctrl+D</MenuShortcut>
                      </MenuItem>
                      <MenuItem
                        onSelect={() => handleAction(() => onFillRight?.())}
                      >
                        <ArrowUpDownIcon className="h-4 w-4 rotate-90" />
                        Fill right
                        <MenuShortcut>Ctrl+R</MenuShortcut>
                      </MenuItem>
                    </>
                  )}
              </MenuGroup>
            )}

            {/* History */}
            <MenuGroup>
              <MenuItem
                onSelect={() => handleAction(() => onUndo?.())}
                disabled={!canUndo}
              >
                <UndoIcon className="h-4 w-4" />
                Undo
                <MenuShortcut>Ctrl+Z</MenuShortcut>
              </MenuItem>
              <MenuItem
                onSelect={() => handleAction(() => onRedo?.())}
                disabled={!canRedo}
              >
                <RedoIcon className="h-4 w-4" />
                Redo
                <MenuShortcut>Ctrl+Shift+Z</MenuShortcut>
              </MenuItem>
            </MenuGroup>

            {/* Column actions */}
            {columnId && (
              <>
                <MenuSeparator />
                <MenuGroupLabel className="px-2 py-1 text-xs font-medium text-muted-foreground">
                  Column: {cellContext?.column.label ?? columnId}
                </MenuGroupLabel>
                <MenuGroup>
                  <MenuItem
                    onSelect={() => handleAction(() => onSortAsc?.(columnId))}
                    disabled={!onSortAsc}
                  >
                    <ArrowUpDownIcon className="h-4 w-4" />
                    Sort ascending
                  </MenuItem>
                  <MenuItem
                    onSelect={() => handleAction(() => onSortDesc?.(columnId))}
                    disabled={!onSortDesc}
                  >
                    <ArrowUpDownIcon className="h-4 w-4 rotate-180" />
                    Sort descending
                  </MenuItem>
                  <MenuItem
                    onSelect={() => handleAction(() => onClearSort?.(columnId))}
                    disabled={!onClearSort}
                  >
                    <CalculatorIcon className="h-4 w-4" />
                    Clear sort
                  </MenuItem>
                  <MenuSeparator />
                  <MenuItem
                    onSelect={() => handleAction(() => onFilter?.(columnId))}
                    disabled={!onFilter}
                  >
                    <FilterIcon className="h-4 w-4" />
                    Filter this column
                  </MenuItem>
                  <MenuSeparator />
                  <MenuSub
                    open={subMenuOpen === "pin"}
                    onOpenChange={(open: boolean) =>
                      setSubMenuOpen(open ? "pin" : null)
                    }
                  >
                    <MenuSubTrigger>
                      <PinIcon className="h-4 w-4" />
                      Pin column
                      <MenuArrow />
                    </MenuSubTrigger>
                    <MenuSubPopup>
                      <MenuRadioGroup
                        value={columnPinned ?? "none"}
                        onValueChange={(value) => {
                          handleAction(() => {
                            if (value === "none") onUnpin?.(columnId);
                            else if (value === "left") onPinLeft?.(columnId);
                            else if (value === "right") onPinRight?.(columnId);
                          });
                          setSubMenuOpen(null);
                        }}
                      >
                        <MenuRadioItem value="none">None</MenuRadioItem>
                        <MenuRadioItem value="left">Pin left</MenuRadioItem>
                        <MenuRadioItem value="right">Pin right</MenuRadioItem>
                      </MenuRadioGroup>
                    </MenuSubPopup>
                  </MenuSub>
                  <MenuItem
                    onSelect={() => handleAction(() => onAutoSize?.(columnId))}
                    disabled={!onAutoSize}
                  >
                    <ColumnsIcon className="h-4 w-4" />
                    Auto-size column
                  </MenuItem>
                  <MenuItem
                    onSelect={() =>
                      handleAction(() => onHideColumn?.(columnId))
                    }
                    disabled={!onHideColumn}
                  >
                    <EyeIcon className="h-4 w-4" />
                    Hide column
                  </MenuItem>
                </MenuGroup>
              </>
            )}

            {/* View options */}
            <MenuSeparator />
            <MenuGroupLabel className="px-2 py-1 text-xs font-medium text-muted-foreground">
              View options
            </MenuGroupLabel>
            <MenuGroup>
              <MenuCheckboxItem
                checked={showGridlines}
                onCheckedChange={(checked: boolean) =>
                  handleAction(() => onToggleGridlines?.(checked))
                }
              >
                Show gridlines
              </MenuCheckboxItem>
              <MenuCheckboxItem
                checked={showZebra}
                onCheckedChange={(checked: boolean) =>
                  handleAction(() => onToggleZebra?.(checked))
                }
              >
                Zebra striping
              </MenuCheckboxItem>
            </MenuGroup>
          </>
        )}

        {/* Empty state */}
        {!hasCellContext && !hasRowContext && !hasSelection && (
          <MenuGroup>
            <MenuItem onSelect={() => handleAction(() => onAddRow?.())}>
              <PlusIcon className="h-4 w-4" />
              Add new row
            </MenuItem>
            <MenuItem
              onSelect={() => handleAction(() => onUndo?.())}
              disabled={!canUndo}
            >
              <UndoIcon className="h-4 w-4" />
              Undo
              <MenuShortcut>Ctrl+Z</MenuShortcut>
            </MenuItem>
            <MenuItem
              onSelect={() => handleAction(() => onRedo?.())}
              disabled={!canRedo}
            >
              <RedoIcon className="h-4 w-4" />
              Redo
              <MenuShortcut>Ctrl+Shift+Z</MenuShortcut>
            </MenuItem>
          </MenuGroup>
        )}
      </MenuPopup>
    </Menu>
  );
}
