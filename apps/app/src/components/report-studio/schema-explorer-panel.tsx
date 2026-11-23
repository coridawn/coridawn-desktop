"use client";

import * as React from "react";
import type { ReportingSchemaPayload } from "@indisoftpro/services/reports/sql-engine";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@indisoftpro/ui/components/ui/collapsible";
import {
  Frame,
  FrameDescription,
  FrameHeader,
  FramePanel,
  FrameTitle,
} from "@indisoftpro/ui/components/ui/frame";
import {
  ChevronDownIcon,
  ChevronRightIcon,
  ColumnsIcon,
  PlusIcon,
  SearchIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { Input } from "@indisoftpro/ui/components/ui/input";

export interface SchemaExplorerPanelProps {
  schema: ReportingSchemaPayload;
  starterExamples: Array<{ id: string; title: string; sql: string }>;
  onInsertText: (text: string) => void;
  onSelectStarter: (sql: string) => void;
}

export function SchemaExplorerPanel({
  schema,
  starterExamples,
  onInsertText,
  onSelectStarter,
}: SchemaExplorerPanelProps) {
  const [search, setSearch] = React.useState("");
  const [openViews, setOpenViews] = React.useState<Record<string, boolean>>({
    "reporting.rpt_invoices": true,
  });

  const q = search.trim().toLowerCase();

  const filteredViews = React.useMemo(() => {
    if (!q) return schema.views;
    return schema.views
      .map((v) => {
        const viewMatches =
          v.viewName.toLowerCase().includes(q) ||
          v.label.toLowerCase().includes(q);
        const matchingCols = v.columns.filter(
          (c) =>
            c.key.toLowerCase().includes(q) ||
            c.label.toLowerCase().includes(q),
        );
        if (viewMatches) return v;
        if (matchingCols.length > 0) return { ...v, columns: matchingCols };
        return null;
      })
      .filter((v): v is NonNullable<typeof v> => v !== null);
  }, [q, schema.views]);

  const toggleView = (viewName: string) => {
    setOpenViews((prev) => ({ ...prev, [viewName]: !prev[viewName] }));
  };

  return (
    <Frame data-testid="schema-explorer-panel">
      <FrameHeader className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <ColumnsIcon
              className="size-4 text-muted-foreground"
              aria-hidden="true"
            />
            <FrameTitle>Schema explorer</FrameTitle>
          </div>
          <Badge variant="outline">{schema.views.length} views</Badge>
        </div>
        <FrameDescription>
          Click any view or column to insert at cursor.
        </FrameDescription>
        <div className="relative">
          <SearchIcon
            className="pointer-events-none absolute top-2 left-2.5 size-3.5 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            size="sm"
            data-testid="schema-search-input"
            aria-label="Search schema views and columns"
            placeholder="Search views or columns…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-8"
          />
        </div>
      </FrameHeader>

      <FramePanel className="flex max-h-96 flex-col gap-2 overflow-y-auto">
        {filteredViews.length === 0 ? (
          <p className="py-4 text-center text-xs text-muted-foreground">
            No matching views or columns.
          </p>
        ) : (
          filteredViews.map((v) => {
            const isOpen = Boolean(q || openViews[v.viewName]);
            return (
              <Collapsible
                key={v.viewName}
                open={isOpen}
                onOpenChange={() => toggleView(v.viewName)}
              >
                <div className="flex items-center justify-between gap-1">
                  <CollapsibleTrigger
                    render={
                      <Button
                        type="button"
                        size="sm"
                        variant="tertiary"
                        className="flex-1 justify-start gap-1.5 tabular-nums text-xs"
                      />
                    }
                  >
                    {isOpen ? (
                      <ChevronDownIcon
                        className="size-3.5 shrink-0"
                        aria-hidden="true"
                      />
                    ) : (
                      <ChevronRightIcon
                        className="size-3.5 shrink-0"
                        aria-hidden="true"
                      />
                    )}
                    <span className="truncate">{v.shortName}</span>
                  </CollapsibleTrigger>
                  <Button
                    type="button"
                    size="icon"
                    variant="tertiary"
                    aria-label={`Insert ${v.viewName}`}
                    data-testid={`schema-insert-${v.shortName}`}
                    onClick={() => onInsertText(v.viewName)}
                  >
                    <PlusIcon className="size-3" aria-hidden="true" />
                  </Button>
                </div>

                <CollapsibleContent className="flex flex-col gap-0.5 pl-4 pt-1">
                  <p className="pb-1 text-xs text-muted-foreground">
                    {v.description}
                  </p>
                  {v.columns.map((col) => (
                    <Button
                      key={`${v.viewName}.${col.key}`}
                      type="button"
                      size="sm"
                      variant="tertiary"
                      data-testid={`schema-col-${v.shortName}-${col.key}`}
                      onClick={() => onInsertText(col.key)}
                      className="h-auto justify-between py-1 tabular-nums text-xs"
                    >
                      <span className="truncate">{col.key}</span>
                      <span className="text-xs text-muted-foreground">
                        {col.type}
                      </span>
                    </Button>
                  ))}
                </CollapsibleContent>
              </Collapsible>
            );
          })
        )}

        <div className="mt-2 border-t border-border/60 pt-2">
          <div className="mb-1.5 text-xs font-semibold text-muted-foreground">
            Starter examples
          </div>
          <div className="flex flex-col gap-1">
            {starterExamples.map((ex) => (
              <Button
                key={ex.id}
                type="button"
                size="sm"
                variant="secondary"
                data-testid={`starter-example-${ex.id}`}
                onClick={() => onSelectStarter(ex.sql)}
                className="justify-start text-left"
              >
                <span className="truncate">{ex.title}</span>
              </Button>
            ))}
          </div>
        </div>
      </FramePanel>
    </Frame>
  );
}
