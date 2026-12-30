"use client";

import * as React from "react";
import { cn } from "@coridawn/ui/lib/utils";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  Popover,
  PopoverPopup,
  PopoverTrigger,
} from "@coridawn/ui/components/ui/popover";
import {
  ArrowDownIcon,
  ArrowLeftIcon,
  ArrowUpIcon,
  BookOpenIcon,
  EyeIcon,
  EyeOffIcon,
  ListTreeIcon,
  PaletteIcon,
  PlusIcon,
} from "@coridawn/ui/components/ui/icons";

export type StudioSidebarTab = "sections" | "theme" | "books";

export interface StudioSectionItem {
  id: string;
  label: string;
  visible: boolean;
  canHide?: boolean;
  canReorder?: boolean;
  description?: string;
}

export interface StudioSidebarProps {
  activeTab: StudioSidebarTab;
  onActiveTabChange: (tab: StudioSidebarTab) => void;
  sections: StudioSectionItem[];
  selectedSectionId: string | null;
  onSelectSection: (id: string | null) => void;
  onToggleSectionVisibility: (id: string) => void;
  onMoveSection?: (id: string, direction: "up" | "down") => void;
  renderSectionInspector?: (sectionId: string) => React.ReactNode;
  themeContent?: React.ReactNode;
  booksContent: React.ReactNode;
  className?: string;
}

/**
 * Shopify Store Customizer-style left panel:
 * - `48px` icon activity rail (`Sections`, `Theme & Style`, `Books & Compliance`).
 * - `300px` contextual inspector displaying the section outline tree (with eye toggles,
 *   reorder arrows, and `+ Add section`), drill-in block settings, Theme & Style, or Books.
 */
export function StudioSidebar({
  activeTab,
  onActiveTabChange,
  sections,
  selectedSectionId,
  onSelectSection,
  onToggleSectionVisibility,
  onMoveSection,
  renderSectionInspector,
  themeContent,
  booksContent,
  className,
}: StudioSidebarProps) {
  const hiddenSections = sections.filter((s) => !s.visible && s.canHide);
  const selectedSection = selectedSectionId
    ? (sections.find((s) => s.id === selectedSectionId) ?? null)
    : null;

  return (
    <aside
      data-testid="studio-sidebar"
      aria-label="Document customizer sidebar"
      className={cn(
        "flex h-full shrink-0 border-r border-border-subdued bg-card voucher-no-print",
        className,
      )}
    >
      {/* 48px Icon Activity Rail */}
      <nav
        aria-label="Studio tools"
        className="flex w-12 shrink-0 flex-col items-center gap-1.5 border-r border-border-subdued bg-shell-bg py-2.5"
      >
        <Button
          type="button"
          variant={activeTab === "sections" ? "secondary" : "tertiary"}
          size="icon"
          shape="control"
          aria-label="Sections"
          title="Sections"
          onClick={() => onActiveTabChange("sections")}
          className={cn(
            "size-8",
            activeTab === "sections" && "bg-primary/12 text-primary",
          )}
        >
          <ListTreeIcon className="size-4" aria-hidden="true" />
        </Button>

        <Button
          type="button"
          variant={activeTab === "theme" ? "secondary" : "tertiary"}
          size="icon"
          shape="control"
          aria-label="Theme and document style"
          title="Theme & Style"
          onClick={() => onActiveTabChange("theme")}
          className={cn(
            "size-8",
            activeTab === "theme" && "bg-primary/12 text-primary",
          )}
        >
          <PaletteIcon className="size-4" aria-hidden="true" />
        </Button>

        <Button
          type="button"
          variant={activeTab === "books" ? "secondary" : "tertiary"}
          size="icon"
          shape="control"
          aria-label="Books and compliance"
          title="Books & Compliance"
          onClick={() => onActiveTabChange("books")}
          className={cn(
            "size-8",
            activeTab === "books" && "bg-primary/12 text-primary",
          )}
        >
          <BookOpenIcon className="size-4" aria-hidden="true" />
        </Button>
      </nav>

      {/* 300px Contextual Inspector Body */}
      <div className="flex w-[300px] min-w-0 flex-col overflow-hidden">
        {activeTab === "sections" && (
          <div className="flex h-full flex-col overflow-hidden">
            {selectedSection && renderSectionInspector ? (
              <>
                <div className="flex items-center gap-2 border-b border-border-subdued px-3 py-2.5">
                  <Button
                    type="button"
                    variant="tertiary"
                    size="icon"
                    shape="control"
                    aria-label="Back to sections"
                    className="size-7"
                    onClick={() => onSelectSection(null)}
                  >
                    <ArrowLeftIcon className="size-4" aria-hidden="true" />
                  </Button>
                  <span className="truncate text-sm font-semibold text-foreground">
                    {selectedSection.label}
                  </span>
                </div>
                <div className="flex-1 overflow-y-auto p-3">
                  {renderSectionInspector(selectedSection.id)}
                </div>
              </>
            ) : (
              <>
                <div className="flex items-center justify-between border-b border-border-subdued px-3 py-2.5">
                  <span className="text-sm font-semibold text-foreground">
                    Sections
                  </span>
                  {hiddenSections.length > 0 && (
                    <Popover>
                      <PopoverTrigger
                        render={
                          <Button
                            type="button"
                            size="sm"
                            variant="tertiary"
                            shape="control"
                            className="h-7 px-2 text-xs text-primary"
                          >
                            <PlusIcon className="size-3.5" aria-hidden="true" />
                            <span>Add section</span>
                          </Button>
                        }
                      />
                      <PopoverPopup align="end" className="w-56 p-1.5">
                        <div className="flex flex-col gap-0.5">
                          {hiddenSections.map((s) => (
                            <Button
                              key={s.id}
                              type="button"
                              variant="tertiary"
                              size="sm"
                              shape="control"
                              inlineSize="fill"
                              onClick={() => {
                                onToggleSectionVisibility(s.id);
                                onSelectSection(s.id);
                              }}
                              className="h-7 justify-between rounded-md px-2.5 py-1.5 text-left text-xs text-foreground hover:bg-surface-hover"
                            >
                              <span>{s.label}</span>
                              <PlusIcon
                                className="size-3.5 text-muted-foreground"
                                aria-hidden="true"
                              />
                            </Button>
                          ))}
                        </div>
                      </PopoverPopup>
                    </Popover>
                  )}
                </div>

                <div className="flex-1 overflow-y-auto p-2">
                  <ul className="flex flex-col gap-0.5">
                    {sections.map((section, idx) => {
                      const isSelected = section.id === selectedSectionId;
                      return (
                        <li
                          key={section.id}
                          className={cn(
                            "group flex items-center gap-1 rounded-md px-2 py-1.5 text-xs transition-colors",
                            isSelected
                              ? "bg-primary/10 font-medium text-primary"
                              : "text-foreground hover:bg-surface-hover",
                            !section.visible && "opacity-55",
                          )}
                        >
                          <Button
                            type="button"
                            variant="tertiary"
                            size="sm"
                            shape="control"
                            onClick={() => onSelectSection(section.id)}
                            className="h-6 min-w-0 flex-1 justify-start gap-2 px-0 text-left text-xs font-normal hover:bg-transparent"
                          >
                            <span className="truncate">{section.label}</span>
                          </Button>

                          {section.canReorder && onMoveSection && (
                            <div className="hidden items-center gap-0.5 group-hover:flex">
                              <Button
                                type="button"
                                variant="tertiary"
                                size="icon"
                                shape="control"
                                aria-label={`Move ${section.label} up`}
                                disabled={idx === 0}
                                onClick={() => onMoveSection(section.id, "up")}
                                className="size-5 rounded text-muted-foreground hover:bg-card hover:text-foreground disabled:opacity-30"
                              >
                                <ArrowUpIcon
                                  className="size-3"
                                  aria-hidden="true"
                                />
                              </Button>
                              <Button
                                type="button"
                                variant="tertiary"
                                size="icon"
                                shape="control"
                                aria-label={`Move ${section.label} down`}
                                disabled={idx === sections.length - 1}
                                onClick={() =>
                                  onMoveSection(section.id, "down")
                                }
                                className="size-5 rounded text-muted-foreground hover:bg-card hover:text-foreground disabled:opacity-30"
                              >
                                <ArrowDownIcon
                                  className="size-3"
                                  aria-hidden="true"
                                />
                              </Button>
                            </div>
                          )}

                          {section.canHide && (
                            <Button
                              type="button"
                              variant="tertiary"
                              size="icon"
                              shape="control"
                              aria-label={
                                section.visible
                                  ? `Hide ${section.label}`
                                  : `Show ${section.label}`
                              }
                              onClick={() =>
                                onToggleSectionVisibility(section.id)
                              }
                              className="size-6 rounded text-muted-foreground hover:bg-card hover:text-foreground"
                            >
                              {section.visible ? (
                                <EyeIcon
                                  className="size-3.5"
                                  aria-hidden="true"
                                />
                              ) : (
                                <EyeOffIcon
                                  className="size-3.5"
                                  aria-hidden="true"
                                />
                              )}
                            </Button>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              </>
            )}
          </div>
        )}

        {activeTab === "theme" && (
          <div className="flex h-full flex-col overflow-hidden">
            <div className="border-b border-border-subdued px-3 py-2.5">
              <span className="text-sm font-semibold text-foreground">
                Theme &amp; Document Style
              </span>
            </div>
            <div className="flex-1 overflow-y-auto p-3">
              {themeContent ?? (
                <p className="text-xs text-muted-foreground">
                  Choose a template, accent color, and paper density to
                  customize this document.
                </p>
              )}
            </div>
          </div>
        )}

        {activeTab === "books" && (
          <div className="flex h-full flex-col overflow-hidden">
            <div className="flex-1 overflow-y-auto">{booksContent}</div>
          </div>
        )}
      </div>
    </aside>
  );
}
