"use client";

import {
  CONCEPT_ICONS,
  ICON_GROUP_CLASSES,
  type IconColorGroup,
} from "@coridawn/ui/components/ui/icons";
import { MODULE_BADGE_IDS, ModuleBadgeIcon } from "@coridawn/ui";
import { Code } from "@coridawn/ui/components/ui/code";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@coridawn/ui/components/ui/table";

const GROUP_ORDER: IconColorGroup[] = [
  "money",
  "business",
  "insights",
  "automate",
  "books",
  "ai",
  "shell",
  "action",
  "status",
];

export function IconContactSheet() {
  return (
    <div className="min-h-screen bg-background p-2">
      <main
        data-layer="l1-frame"
        className="mx-auto min-h-[calc(100vh-1rem)] max-w-[1400px] rounded-lg border border-border bg-surface p-6 max-md:p-4"
      >
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-4">
          <div className="space-y-1">
            <h1 className="text-title text-foreground">Icon contact sheet</h1>
            <p className="text-meta text-muted-foreground">
              One distinct icon per concept across{" "}
              <span
                data-qty=""
                className="tabular-nums font-medium text-foreground"
              >
                {CONCEPT_ICONS.length}
              </span>{" "}
              registered concepts. Nav icons render at 16px, header icons at
              20px, and empty states inside a 48px soft circle.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-meta text-muted-foreground">
              Stroke width:{" "}
              <span data-qty="" className="tabular-nums text-foreground">
                1.5
              </span>
            </span>
          </div>
        </header>

        <div className="mt-6 space-y-6">
          <section data-module-icons-sheet="true" className="space-y-3">
            <div className="flex items-center justify-between border-b border-border pb-2">
              <h2 className="text-section text-foreground">
                Module badge icons (128×128 WebP)
              </h2>
              <span
                data-qty=""
                className="text-meta tabular-nums text-muted-foreground"
              >
                {MODULE_BADGE_IDS.length} modules
              </span>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <div className="rounded-lg border border-border bg-card p-4">
                <p className="mb-3 text-xs font-medium text-muted-foreground">
                  Light theme (rail tile 36px / freestanding 20px)
                </p>
                <div className="grid grid-cols-4 gap-3 sm:grid-cols-6">
                  {MODULE_BADGE_IDS.map((id) => (
                    <div
                      key={id}
                      className="flex flex-col items-center gap-1.5 rounded-md p-2"
                    >
                      <div className="flex items-center gap-2">
                        <ModuleBadgeIcon
                          module={id}
                          variant="rail"
                          surface="card"
                          size="md"
                        />
                        <ModuleBadgeIcon
                          module={id}
                          variant="medallion"
                          surface="none"
                          size="sm"
                        />
                      </div>
                      <span className="truncate text-xs text-muted-foreground">
                        {id}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
              <div className="dark rounded-lg border border-border bg-background p-4 text-foreground">
                <p className="mb-3 text-xs font-medium text-muted-foreground">
                  Dark theme (rail tile 36px / freestanding 20px)
                </p>
                <div className="grid grid-cols-4 gap-3 sm:grid-cols-6">
                  {MODULE_BADGE_IDS.map((id) => (
                    <div
                      key={id}
                      className="flex flex-col items-center gap-1.5 rounded-md p-2"
                    >
                      <div className="flex items-center gap-2">
                        <ModuleBadgeIcon
                          module={id}
                          variant="rail"
                          surface="card"
                          size="md"
                        />
                        <ModuleBadgeIcon
                          module={id}
                          variant="medallion"
                          surface="none"
                          size="sm"
                        />
                      </div>
                      <span className="truncate text-xs text-muted-foreground">
                        {id}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </section>

          {GROUP_ORDER.map((groupKey) => {
            const groupMeta = ICON_GROUP_CLASSES[groupKey];
            const items = CONCEPT_ICONS.filter(
              (item) => item.group === groupKey,
            );
            if (items.length === 0) return null;

            return (
              <section key={groupKey} className="space-y-3">
                <div className="flex items-center justify-between border-b border-border pb-2">
                  <h2 className="text-section text-foreground">
                    {groupMeta.label}
                  </h2>
                  <span
                    data-qty=""
                    className="text-meta tabular-nums text-muted-foreground"
                  >
                    {items.length} concepts
                  </span>
                </div>

                <div className="overflow-x-auto rounded-md border border-border bg-card">
                  <Table>
                    <TableHeader>
                      <TableRow className="border-b border-border bg-tint hover:bg-tint">
                        <TableHead className="h-9 px-3 text-th">
                          Concept
                        </TableHead>
                        <TableHead className="h-9 px-3 text-th">
                          Nav (16px)
                        </TableHead>
                        <TableHead className="h-9 px-3 text-th">
                          Header (20px)
                        </TableHead>
                        <TableHead className="h-9 px-3 text-th">
                          Empty state (48px soft circle)
                        </TableHead>
                        <TableHead className="h-9 px-3 text-th">
                          Export name
                        </TableHead>
                        <TableHead className="h-9 px-3 text-th">
                          Source icon
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {items.map((entry) => {
                        const IconComponent = entry.Component;
                        return (
                          <TableRow
                            key={entry.id}
                            data-concept-icon={entry.id}
                            data-library-icon={entry.libraryIcon}
                            className="h-12 transition-colors hover:bg-tint"
                          >
                            <TableCell className="px-3 font-medium text-foreground">
                              {entry.concept}
                            </TableCell>
                            <TableCell className="px-3">
                              <span
                                className={`inline-flex items-center gap-2 ${groupMeta.text}`}
                              >
                                <IconComponent />
                                <span className="text-meta text-muted-foreground">
                                  16px
                                </span>
                              </span>
                            </TableCell>
                            <TableCell className="px-3">
                              <span
                                className={`inline-flex items-center gap-2 ${groupMeta.text}`}
                              >
                                <IconComponent className="size-5" />
                                <span className="text-meta text-muted-foreground">
                                  20px
                                </span>
                              </span>
                            </TableCell>
                            <TableCell className="px-3 py-1.5">
                              <span
                                className={`inline-flex size-10 items-center justify-center rounded-full ${groupMeta.bgSoft}`}
                              >
                                <IconComponent className="size-5" />
                              </span>
                            </TableCell>
                            <TableCell className="px-3">
                              <Code>{entry.exportName}</Code>
                            </TableCell>
                            <TableCell className="px-3">
                              <Code>{entry.libraryIcon}</Code>
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
              </section>
            );
          })}
        </div>
      </main>
    </div>
  );
}
