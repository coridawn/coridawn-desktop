import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Column } from "@tanstack/react-table";
import { DataGridColumnHeader } from "@coridawn/ui/components/reui/data-grid/data-grid-column-header";
import type { DataGridFeatures } from "@coridawn/ui/components/reui/data-grid/data-grid";
import { RecordDataGrid } from "@/components/patterns/record-data-grid";

const APPS_APP_SRC = path.resolve(__dirname, "../../../../apps/app/src");

function collectTsxFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const files: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "__tests__" || entry.name === "node_modules") continue;
      files.push(...collectTsxFiles(full));
    } else if (
      /\.tsx$/.test(entry.name) &&
      !/\.(test|spec)\.tsx$/.test(entry.name)
    ) {
      files.push(full);
    }
  }
  return files;
}

describe("DataGridProvider & RecordDataGrid regression suite", () => {
  it("renders RecordDataGrid cleanly with unified DataGridColumnDef headers", () => {
    const html = renderToStaticMarkup(
      <RecordDataGrid
        data={[{ id: "pl", name: "Profit & Loss", revenue: "12500.00" }]}
        getRowId={(r) => r.id}
        columns={[
          {
            id: "name",
            accessorFn: (r) => r.name,
            header: "Report",
            cell: ({ row }) => row.original.name,
          },
          {
            id: "revenue",
            accessorFn: (r) => Number(r.revenue),
            header: "Amount",
            meta: {
              headerClassName: "text-right",
              cellClassName: "text-right",
            },
            cell: ({ row }) => row.original.revenue,
          },
        ]}
      />,
    );

    expect(html).toContain("Profit &amp; Loss");
    expect(html).toContain("Report");
    expect(html).toContain("Amount");
    expect(html).not.toContain(
      "useDataGrid must be used within a DataGridProvider",
    );
  });

  it("never throws when ReUI DataGridColumnHeader renders outside DataGridProvider", () => {
    const fakeColumn = {
      id: "status",
      columnDef: { header: "Status", meta: { headerTitle: "Status" } },
    } as unknown as Column<DataGridFeatures, Record<string, unknown>, unknown>;

    const html = renderToStaticMarkup(
      <DataGridColumnHeader column={fakeColumn} title="Status" />,
    );

    expect(html).toContain("Status");
  });

  it("ensures every RecordDataGrid caller uses unified columns without ReUI DataGridColumnHeader", () => {
    const files = collectTsxFiles(APPS_APP_SRC);
    const offenders: string[] = [];

    for (const file of files) {
      const content = fs.readFileSync(file, "utf8");
      if (!content.includes("<RecordDataGrid")) continue;

      const usesReuiDataGrid = /<\s*DataGrid\b/.test(content);
      if (!usesReuiDataGrid && content.includes("DataGridColumnHeader")) {
        offenders.push(path.relative(APPS_APP_SRC, file));
      }
    }

    expect(offenders).toEqual([]);
  });
});
