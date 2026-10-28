"use client";

import { Button } from "@indisoftpro/ui/components/ui/button";
import { Card } from "@indisoftpro/ui/components/ui/card";
import { Checkbox } from "@indisoftpro/ui/components/ui/checkbox";
import { Input } from "@indisoftpro/ui/components/ui/input";
import {
  Menu,
  MenuItem,
  MenuPopup,
  MenuSeparator,
  MenuTrigger,
} from "@indisoftpro/ui/components/ui/menu";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@indisoftpro/ui/components/ui/table";
import { Tabs, TabsList, TabsTab } from "@indisoftpro/ui/components/ui/tabs";
import { toastManager } from "@indisoftpro/ui/components/ui/toast";
import {
  BarChart3Icon,
  ChevronDownIcon,
  HeartIcon,
  LayoutGridIcon,
  MoreHorizontalIcon,
  PlusIcon,
  SearchIcon,
  TableIcon,
  TrendingUpIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { useMemo, useState } from "react";
import { SampleBadge } from "@/components/patterns/sample-badge";
import { SceneHeader } from "@/components/shell/scene-header";
import { type ReportRow, reports } from "@/lib/mock";

const kindIcon = {
  trend: TrendingUpIcon,
  table: TableIcon,
  bar: BarChart3Icon,
} as const;

export function ReportsIndex() {
  const [view, setView] = useState("all");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const rows = useMemo(
    () =>
      reports.filter(
        (r: ReportRow) =>
          (view === "all" ||
            (view === "mine" && r.mine) ||
            (view === "starred" && r.starred)) &&
          r.name.toLowerCase().includes(query.toLowerCase()),
      ),
    [view, query],
  );
  const toggle = (id: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const allChecked = rows.length > 0 && rows.every((r) => selected.has(r.id));
  return (
    <main className="flex flex-col gap-4 px-5 py-4">
      <SceneHeader
        actions={
          <Button size="sm">
            <PlusIcon aria-hidden="true" />
            New report
            <ChevronDownIcon aria-hidden="true" />
          </Button>
        }
        description="Statements, registers and insights from your books."
        icon={
          <BarChart3Icon aria-hidden="true" className="size-5 text-chart-1" />
        }
        title="Reports"
      />
      <Tabs onValueChange={(v) => setView(String(v))} value={view}>
        <TabsList variant="underline">
          <TabsTab value="all">All reports</TabsTab>
          <TabsTab value="mine">My reports</TabsTab>
          <TabsTab value="starred">Starred</TabsTab>
        </TabsList>
      </Tabs>
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full max-w-xs">
          <SearchIcon
            aria-hidden="true"
            className="pointer-events-none absolute start-2.5 top-1/2 z-10 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            aria-label="Search reports"
            className="ps-8"
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search for reports"
            value={query}
          />
        </div>
        <SampleBadge />
        <div className="ms-auto flex flex-wrap gap-2">
          <Button size="sm" variant="chunky">
            <LayoutGridIcon aria-hidden="true" />
            All types
            <ChevronDownIcon aria-hidden="true" />
          </Button>
          <Button size="sm" variant="chunky">
            Created by
            <ChevronDownIcon aria-hidden="true" />
          </Button>
          <Button size="sm" variant="chunky">
            <HeartIcon aria-hidden="true" />
            Favorites
          </Button>
        </div>
      </div>
      {selected.size > 0 && (
        <div
          className="flex items-center gap-2 text-sm"
          role="toolbar"
          aria-label="Selection"
        >
          <span className="font-medium">{selected.size} selected</span>
          <Button
            onClick={() => setSelected(new Set())}
            size="sm"
            variant="ghost"
          >
            Clear
          </Button>
          <Button
            onClick={() =>
              toastManager.add({ title: "Added to dashboard (sample)" })
            }
            size="sm"
            variant="chunky"
          >
            Add to dashboard
          </Button>
          <Button
            onClick={() => setSelected(new Set())}
            size="sm"
            variant="destructive-outline"
          >
            Delete selected
          </Button>
        </div>
      )}
      <Card className="py-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-px">
                <Checkbox
                  aria-label="Select all"
                  checked={allChecked}
                  onCheckedChange={(c) =>
                    setSelected(c ? new Set(rows.map((r) => r.id)) : new Set())
                  }
                />
              </TableHead>
              <TableHead className="w-px" />
              <TableHead>Name</TableHead>
              <TableHead>Type</TableHead>
              <TableHead>Created by</TableHead>
              <TableHead>Created</TableHead>
              <TableHead>Last modified</TableHead>
              <TableHead className="w-px" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => {
              const Icon = kindIcon[r.kind];
              return (
                <TableRow
                  data-state={selected.has(r.id) ? "selected" : undefined}
                  key={r.id}
                >
                  <TableCell>
                    <Checkbox
                      aria-label={`Select ${r.name}`}
                      checked={selected.has(r.id)}
                      onCheckedChange={() => toggle(r.id)}
                    />
                  </TableCell>
                  <TableCell>
                    <Icon aria-hidden="true" className="size-5 text-chart-1" />
                  </TableCell>
                  <TableCell className="whitespace-normal">
                    <p className="font-semibold">{r.name}</p>
                    <p className="text-muted-foreground text-xs">
                      {r.description}
                    </p>
                  </TableCell>
                  <TableCell>{r.type}</TableCell>
                  <TableCell>{r.createdBy}</TableCell>
                  <TableCell className="text-muted-foreground">
                    {r.created}
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {r.modified}
                  </TableCell>
                  <TableCell>
                    <Menu>
                      <MenuTrigger
                        render={
                          <Button
                            aria-label={`Actions for ${r.name}`}
                            size="icon-sm"
                            variant="ghost"
                          />
                        }
                      >
                        <MoreHorizontalIcon aria-hidden="true" />
                      </MenuTrigger>
                      <MenuPopup align="end">
                        <MenuItem>Open</MenuItem>
                        <MenuItem>Duplicate</MenuItem>
                        <MenuSeparator />
                        <MenuItem variant="destructive">Delete</MenuItem>
                      </MenuPopup>
                    </Menu>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </Card>
    </main>
  );
}
