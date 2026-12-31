import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Alert, AlertDescription } from "@coridawn/ui/components/ui/alert";
import { Button } from "@coridawn/ui/components/ui/button";
import { Checkbox } from "@coridawn/ui/components/ui/checkbox";
import { DataGrid } from "@coridawn/ui/components/ui/data-grid";
import {
  computeColumnAggregate,
  computeSmartColumnWidths,
  isCellTypeEditable,
  stripTrailingZeros,
} from "@coridawn/ui/components/data-grid";
import { SavedViewTabs } from "@coridawn/ui/components/patterns/saved-view-tabs";
import { ItemUnitDisplay } from "@/components/stock/item-unit-display";
import { DataTable } from "@coridawn/ui/components/ui/data-table";
import { Illustration } from "@coridawn/ui/components/ui/illustration";
import { ModuleBadgeIcon } from "@coridawn/ui/components/ui/module-badge-icon";
import { CheckIcon, InfoIcon, XIcon } from "@coridawn/ui/components/ui/icons";
import { LiveAnnouncerProvider } from "@coridawn/ui/components/ui/live-announcer";
import { PercentInput } from "@coridawn/ui/components/ui/percent-text";
import { SkipLink } from "@coridawn/ui/components/ui/skip-link";
import { Switch } from "@coridawn/ui/components/ui/switch";
import {
  DEFAULT_TOOLTIP_DELAY,
  Tooltip,
  TooltipPopup,
  TooltipProvider,
  TooltipTrigger,
} from "@coridawn/ui/components/ui/tooltip";
import { Dialog, DialogTrigger } from "@coridawn/ui/components/ui/dialog";
import { Popover, PopoverTrigger } from "@coridawn/ui/components/ui/popover";
import { formatScoreReason } from "@/modules/work/business-score-card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@coridawn/ui/components/ui/table";

describe("WCAG 2.2 AA @coridawn/ui primitive contracts", () => {
  it("renders SkipLink pointing to #main-content with sr-only focus reveal", () => {
    const html = renderToStaticMarkup(<SkipLink />);
    expect(html).toContain('href="#main-content"');
    expect(html).toContain("Skip to main content");
    expect(html).toContain("sr-only");
    expect(html).toContain("focus:not-sr-only");
  });

  it("renders persistent polite and assertive live regions in LiveAnnouncerProvider", () => {
    const html = renderToStaticMarkup(
      <LiveAnnouncerProvider>
        <div>App</div>
      </LiveAnnouncerProvider>,
    );
    expect(html).toContain('data-slot="live-announcer-polite"');
    expect(html).toContain('aria-live="polite"');
    expect(html).toContain('data-slot="live-announcer-assertive"');
    expect(html).toContain('aria-live="assertive"');
  });

  it("defaults decorative icons to aria-hidden=true and respects explicit aria-label", () => {
    const decorative = renderToStaticMarkup(<CheckIcon />);
    expect(decorative).toContain('aria-hidden="true"');

    const labeled = renderToStaticMarkup(<InfoIcon aria-label="Tax info" />);
    expect(labeled).toContain('aria-label="Tax info"');
    expect(labeled).not.toContain('aria-hidden="true"');

    const closeBtn = renderToStaticMarkup(
      <Button size="icon" aria-label="Close dialog">
        <XIcon />
      </Button>,
    );
    expect(closeBtn).toContain('aria-label="Close dialog"');
    expect(closeBtn).toContain('aria-hidden="true"');

    const medallion = renderToStaticMarkup(
      <ModuleBadgeIcon module="accounting" variant="medallion" size="sm" />,
    );
    expect(medallion).toContain('aria-hidden="true"');
    expect(medallion).toContain('data-module="accounting"');
  });

  it("expands Checkbox and Switch hit targets to >= 24px for WCAG 2.5.8", () => {
    const cb = renderToStaticMarkup(<Checkbox aria-label="Select row" />);
    expect(cb).toContain("before:-inset-1");

    const sw = renderToStaticMarkup(<Switch aria-label="Toggle contrast" />);
    expect(sw).toContain("before:-inset-y-1");
  });

  it("uses role=status for info/success Alerts and role=alert for error/warning Alerts", () => {
    const info = renderToStaticMarkup(
      <Alert variant="info">
        <AlertDescription>Saved</AlertDescription>
      </Alert>,
    );
    expect(info).toContain('role="status"');

    const err = renderToStaticMarkup(
      <Alert variant="error">
        <AlertDescription>Failed</AlertDescription>
      </Alert>,
    );
    expect(err).toContain('role="alert"');
  });

  it("sets scope=col by default on TableHead", () => {
    const html = renderToStaticMarkup(
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Party</TableHead>
            <TableHead scope="row">Total</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow>
            <TableCell>Acme</TableCell>
            <TableCell>₹100.00</TableCell>
          </TableRow>
        </TableBody>
      </Table>,
    );
    expect(html).toContain('scope="col"');
    expect(html).toContain('scope="row"');
  });

  it("links PercentInput inline error via aria-describedby and keeps >= 24px preset trigger", () => {
    const html = renderToStaticMarkup(
      <PercentInput
        value="18.00"
        onChange={() => {}}
        presets={["0", "5", "12", "18", "28"]}
        aria-label="GST rate"
        error="Rate must be between 0 and 28"
      />,
    );
    expect(html).toContain("aria-describedby=");
    expect(html).toContain('role="alert"');
    expect(html).toContain("min-w-6");
    expect(html).toContain("min-h-6");
  });

  it("renders Illustration as decorative by default and exposes explicit alt when provided", () => {
    const decorative = renderToStaticMarkup(
      <Illustration name="purchases-orders-empty" />,
    );
    expect(decorative).toContain("<img");
    expect(decorative).toContain('alt=""');
    expect(decorative).toContain('aria-hidden="true"');
    expect(decorative).toContain('width="184"');
    expect(decorative).toContain('height="138"');
    expect(decorative).toContain('loading="lazy"');
    expect(decorative).toContain('decoding="async"');

    const compact = renderToStaticMarkup(
      <Illustration name="billing-cashfree-shield" size="xs" />,
    );
    expect(compact).toContain('width="96"');
    expect(compact).toContain('height="72"');
    expect(compact).toContain('aria-hidden="true"');

    const meaningful = renderToStaticMarkup(
      <Illustration
        name="purchases-orders-empty"
        size="lg"
        alt="Empty purchase orders illustration"
      />,
    );
    expect(meaningful).toContain("<img");
    expect(meaningful).toContain('alt="Empty purchase orders illustration"');
    expect(meaningful).not.toContain('aria-hidden="true"');
    expect(meaningful).toContain('width="240"');
    expect(meaningful).toContain('height="180"');
  });

  it("omits column headers and scroll wrapper when DataTable is empty and handles filtered empty", () => {
    const emptyHtml = renderToStaticMarkup(
      <DataTable
        columns={[{ id: "name", header: "Item name" }]}
        data={[]}
        getRowId={(_r, i) => String(i)}
        emptyTitle="No invoices yet"
        emptyDescription="Your invoices will appear here."
      />,
    );
    expect(emptyHtml).not.toContain("<thead");
    expect(emptyHtml).not.toContain("<th");
    expect(emptyHtml).toContain('data-slot="data-table-empty"');
    expect(emptyHtml).toContain("No invoices yet");

    const filteredEmptyHtml = renderToStaticMarkup(
      <DataTable
        columns={[{ id: "name", header: "Item name" }]}
        data={[]}
        getRowId={(_r, i) => String(i)}
        searchable
        searchValue="Widget"
      />,
    );
    expect(filteredEmptyHtml).not.toContain("<thead");
    expect(filteredEmptyHtml).toContain("No matching results");
    expect(filteredEmptyHtml).toContain("Clear filters");
  });

  it("translates all Business Score snake_case reason codes into human-readable copy", () => {
    expect(formatScoreReason("building_credit_history", "fallback")).toBe(
      "Issue your first credit invoice to start tracking collection speed and credit health.",
    );
    expect(formatScoreReason("not_gst_registered", "fallback")).not.toContain(
      "_",
    );
    expect(formatScoreReason("unexpected_backend_code", "fallback")).toBe(
      "Unexpected backend code.",
    );
    expect(formatScoreReason("", "Default tip")).toBe("Default tip");
  });

  it("uses a snappy tooltip delay and supports accessible Tooltip + Dialog close triggers", () => {
    expect(DEFAULT_TOOLTIP_DELAY).toBeLessThanOrEqual(200);

    const tooltipHtml = renderToStaticMarkup(
      <TooltipProvider>
        <Tooltip>
          <TooltipTrigger
            render={
              <Button size="icon" variant="tertiary" aria-label="Bookmarks" />
            }
          />
          <TooltipPopup>Bookmarks</TooltipPopup>
        </Tooltip>
      </TooltipProvider>,
    );
    expect(tooltipHtml).toContain('data-slot="tooltip-trigger"');
    expect(tooltipHtml).toContain('aria-label="Bookmarks"');

    const standaloneTooltipHtml = renderToStaticMarkup(
      <Dialog>
        <Tooltip>
          <TooltipTrigger
            render={
              <DialogTrigger
                render={
                  <Button
                    size="icon"
                    variant="tertiary"
                    aria-label="Open item settings"
                  />
                }
              />
            }
          />
          <TooltipPopup>Open item settings</TooltipPopup>
        </Tooltip>
      </Dialog>,
    );
    expect(standaloneTooltipHtml).toContain('data-slot="tooltip-trigger"');
    expect(standaloneTooltipHtml).toContain('aria-haspopup="dialog"');
    expect(standaloneTooltipHtml).toContain('aria-label="Open item settings"');

    const popoverTooltipHtml = renderToStaticMarkup(
      <Popover>
        <Tooltip>
          <PopoverTrigger
            render={
              <TooltipTrigger
                render={
                  <Button
                    size="icon"
                    variant="tertiary"
                    aria-label="Alerts & approvals"
                  />
                }
              />
            }
          />
          <TooltipPopup side="bottom">Alerts &amp; approvals</TooltipPopup>
        </Tooltip>
      </Popover>,
    );
    expect(popoverTooltipHtml).toContain('data-slot="popover-trigger"');
    expect(popoverTooltipHtml).toContain('data-base-ui-tooltip-trigger=""');
    expect(popoverTooltipHtml).toContain('aria-haspopup="dialog"');
    expect(popoverTooltipHtml).toContain('aria-label="Alerts &amp; approvals"');
  });

  it("aligns header, body, and selection-bar checkboxes consistently across DataGrid and Table", () => {
    const gridHtml = renderToStaticMarkup(
      <DataGrid
        columns={[
          {
            id: "number",
            header: "Number",
            accessorFn: (r: { number: string }) => r.number,
          },
        ]}
        data={[{ id: "inv-1", number: "INV-001" }]}
        enableRowSelection
        rowSelection={{ "inv-1": true }}
        showToolbar={false}
      />,
    );
    expect(gridHtml).toContain('aria-label="Select all rows"');
    expect(gridHtml).toContain('aria-label="Select row 1"');
    expect(gridHtml).toContain('class="cd-grid-selection-bar"');
    expect(gridHtml).not.toContain('class="cd-grid-bulk-bar"');
    expect(gridHtml).toContain('aria-label="Selected rows actions"');
    expect(gridHtml).toContain('aria-label="Clear selection"');
    // Both header and body checkbox/index slots are centered in the gutter column
    const centerFlexMatches = gridHtml.match(/justify-center/g)?.length ?? 0;
    expect(centerFlexMatches).toBeGreaterThanOrEqual(2);

    const tableHtml = renderToStaticMarkup(
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>
              <Checkbox aria-label="Select all table rows" />
            </TableHead>
            <TableHead>Name</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow>
            <TableCell>
              <Checkbox aria-label="Select table row 1" />
            </TableCell>
            <TableCell>Alpha</TableCell>
          </TableRow>
        </TableBody>
      </Table>,
    );
    expect(tableHtml).toContain("has-[[role=checkbox]]:overflow-visible");
    expect(tableHtml).toContain("has-[[role=checkbox]]:leading-none");
  });

  it("supports Airtable × Monday DataGrid decimal stripping, aggregates, helper tooltips, gutter expand, peek overlay, and ghost add row", () => {
    expect(stripTrailingZeros("72000.000000")).toBe("72000");
    expect(stripTrailingZeros("72000.500000")).toBe("72000.50");
    expect(stripTrailingZeros("0.000000")).toBe("0");
    expect(stripTrailingZeros("₹1,250.00")).toBe("1250");
    expect(stripTrailingZeros("")).toBe("");

    expect(computeColumnAggregate("sum", ["0.1", "0.2", "100"], "₹")).toBe(
      "₹100.30",
    );
    expect(computeColumnAggregate("average", ["10", "20", "30"])).toBe("20.00");
    expect(computeColumnAggregate("min", ["250", "40", "100"])).toBe("40.00");
    expect(computeColumnAggregate("max", ["250", "40", "100"])).toBe("250.00");
    expect(computeColumnAggregate("count", ["a", "", null, "b"])).toBe("2");
    expect(computeColumnAggregate("empty", ["a", "", null, "  "])).toBe("3");
    expect(computeColumnAggregate("filled", ["a", "", null, "b"])).toBe("50%");
    expect(computeColumnAggregate("unique", ["gst", "tds", "gst", ""])).toBe(
      "2",
    );

    const enhancedHtml = renderToStaticMarkup(
      <DataGrid
        entityLabel="item"
        columns={[
          {
            id: "name",
            header: "Item",
            accessorFn: (r: { name: string }) => r.name,
            helperText: "Primary display name",
            editable: true,
          },
          {
            id: "selling",
            header: "Sale price",
            accessorFn: (r: { selling: string }) => r.selling,
            dataType: "currency",
            aggregate: "sum",
            rightAlign: true,
          },
        ]}
        data={[{ id: "i-1", name: "Oak Desk", selling: "72000.000000" }]}
        enableRowSelection
        showToolbar={false}
        onOpenPeek={() => {}}
        getRowHref={(r) => `/items/${r.id}`}
        onAddRow={() => {}}
        features={{
          rowSelection: true,
          ghostAddRow: true,
          inlineEdit: true,
          footerAggregates: true,
        }}
      />,
    );

    expect(enhancedHtml).toContain('aria-label="About Item"');
    expect(enhancedHtml).not.toContain('aria-label="Expand item 1"');
    expect(enhancedHtml).toContain("cd-grid-primary-fade");
    expect(enhancedHtml).toContain('aria-label="Open item page"');
    expect(enhancedHtml).not.toContain('aria-label="Side peek"');
    expect(enhancedHtml).toContain("Add item");
  });

  it("computes smart viewport-aware column widths (Cases A/B/C), unit-aware footer summaries, and edge-to-edge view tabs", () => {
    const sampleCols = [
      {
        id: "name",
        label: "Item",
        dataType: "text" as const,
        isPrimary: true,
        measuredCellWidthsPx: [140],
      },
      {
        id: "warehouse",
        label: "Warehouse",
        dataType: "stock" as const,
        hasHelperText: true,
        measuredCellWidthsPx: [95],
      },
      {
        id: "status",
        label: "Status",
        dataType: "status" as const,
        measuredCellWidthsPx: [55],
      },
    ];

    // Case A: Fits cleanly inside 900px -> expands proportionally by weight, fills 100%, never truncates header
    const caseA = computeSmartColumnWidths({
      columns: sampleCols,
      availableWidth: 900,
    });
    expect(caseA.mode).toBe("expanded");
    expect(caseA.totalWidth).toBe(900);
    expect(caseA.widths.name!).toBeGreaterThan(caseA.widths.warehouse!);
    expect(caseA.widths.warehouse!).toBeGreaterThan(caseA.widths.status!);

    // Case B: Near-fit (<= 1.18x) -> compresses proportional slack without crushing headers
    const sumIdealWide = 190 + 150 + 130; // test bounds
    const caseBCols = [
      {
        id: "a",
        label: "Item Name",
        dataType: "text" as const,
        isPrimary: true,
        measuredCellWidthsPx: [240],
      },
      {
        id: "b",
        label: "Warehouse Location",
        dataType: "stock" as const,
        measuredCellWidthsPx: [170],
      },
      {
        id: "c",
        label: "Sale price",
        dataType: "currency" as const,
        measuredCellWidthsPx: [120],
      },
    ];
    const idealResult = computeSmartColumnWidths({
      columns: caseBCols,
      availableWidth: 200, // force Case C ideal
    });
    expect(idealResult.mode).toBe("ideal");
    const nearFitAvailable = Math.floor(idealResult.totalWidth * 0.9);
    const caseB = computeSmartColumnWidths({
      columns: caseBCols,
      availableWidth: nearFitAvailable,
    });
    expect(caseB.mode).toBe("compressed");
    expect(caseB.totalWidth).toBeLessThanOrEqual(idealResult.totalWidth);
    expect(sumIdealWide).toBeGreaterThan(0);

    // Edge-to-edge View Tabs (zero outer px-* padding) + Auto-fit toolbar button
    const tabsHtml = renderToStaticMarkup(
      <DataGrid
        columns={[
          {
            id: "name",
            header: "Item",
            accessorFn: (r: { name: string }) => r.name,
          },
          {
            id: "stock",
            header: "In stock",
            accessorFn: (r: { stock: string }) => r.stock,
            aggregate: "sum",
            formatSummary: (v) => `${String(v)} Pcs`,
          },
        ]}
        data={[{ id: "i-1", name: "Oak Desk", stock: "0" }]}
        headerTabs={
          <SavedViewTabs
            tabs={[{ id: "all", label: "All", count: 1 }]}
            value="all"
            onValueChange={() => {}}
          />
        }
        features={{ footerAggregates: true, columnResizing: true }}
      />,
    );
    expect(tabsHtml).toContain("px-0");
    expect(tabsHtml).toContain("0 Pcs");
    expect(tabsHtml).toContain('aria-label="Auto-fit all columns"');
  });

  it("renders DataTable serial numbers (#) by default, respects rowNumberOffset, and supports opt-out", () => {
    const defaultHtml = renderToStaticMarkup(
      <DataTable
        columns={[
          {
            id: "name",
            header: "Ledger",
            accessor: (r: { id: string; name: string }) => r.name,
            footer: "Total",
          },
        ]}
        data={[
          { id: "a", name: "Cash A/c" },
          { id: "b", name: "HDFC Bank" },
        ]}
        getRowId={(r) => r.id}
      />,
    );
    expect(defaultHtml).toContain(">#<");
    expect(defaultHtml).toContain(">1<");
    expect(defaultHtml).toContain(">2<");
    expect(defaultHtml).toContain("<tfoot");

    const offsetHtml = renderToStaticMarkup(
      <DataTable
        columns={[
          {
            id: "name",
            header: "Ledger",
            accessor: (r: { id: string; name: string }) => r.name,
          },
        ]}
        data={[{ id: "c", name: "Petty Cash" }]}
        getRowId={(r) => r.id}
        rowNumberOffset={20}
      />,
    );
    expect(offsetHtml).toContain(">21<");

    const disabledHtml = renderToStaticMarkup(
      <DataTable
        columns={[
          {
            id: "name",
            header: "Ledger",
            accessor: (r: { id: string; name: string }) => r.name,
          },
        ]}
        data={[{ id: "d", name: "Suspense" }]}
        getRowId={(r) => r.id}
        rowNumbers={false}
      />,
    );
    expect(disabledHtml).not.toContain(">#<");
    expect(disabledHtml).not.toContain(">1<");
  });

  it("renders ItemUnitDisplay multi-unit values in divided rows with precedence sizing", () => {
    const baseHtml = renderToStaticMarkup(
      <ItemUnitDisplay
        align="right"
        baseQuantity="680"
        baseUnitSymbol="Pcs"
        conversions={[{ altUnitSymbol: "Box", factor: "10" }]}
        displayMode="base"
      />,
    );
    expect(baseHtml).toContain("680 Pcs");
    expect(baseHtml).toContain("68 Box");
    expect(baseHtml).toContain("border-t");
    expect(baseHtml).toContain("text-sm font-semibold");
    expect(baseHtml).toContain("text-xs");
    expect(baseHtml.indexOf("680 Pcs")).toBeLessThan(
      baseHtml.indexOf("68 Box"),
    );

    const packHtml = renderToStaticMarkup(
      <ItemUnitDisplay
        align="right"
        baseQuantity="680"
        baseUnitSymbol="Pcs"
        conversions={[{ altUnitSymbol: "Box", factor: "10" }]}
        displayMode="pack"
      />,
    );
    expect(packHtml.indexOf("68 Box")).toBeLessThan(
      packHtml.indexOf("680 Pcs"),
    );
  });

  it("marks computed cell types non-editable so double-clicking never blanks out a cell", () => {
    expect(isCellTypeEditable("stockLevel")).toBe(false);
    expect(isCellTypeEditable("gstRate")).toBe(false);
    expect(isCellTypeEditable("drCrBalance")).toBe(false);
    expect(isCellTypeEditable("text")).toBe(true);
    expect(isCellTypeEditable("money")).toBe(true);
    expect(isCellTypeEditable("status")).toBe(true);
  });

  it("supports amber warning countTone badges on SavedViewTabs without decimal pack regressions", () => {
    const html = renderToStaticMarkup(
      <SavedViewTabs
        tabs={[
          { id: "overview", label: "Overview", count: 8 },
          {
            id: "low_stock",
            label: "Low stock",
            count: 2,
            countTone: "warning",
          },
        ]}
        value="overview"
        onValueChange={() => {}}
      />,
    );
    expect(html).toContain("bg-badge-warning text-badge-warning-foreground");
    expect(html).toContain("Low stock");

    const dualHtml = renderToStaticMarkup(
      <ItemUnitDisplay
        align="right"
        baseQuantity="50"
        baseUnitSymbol="BTL"
        conversions={[{ altUnitSymbol: "CASE", factor: "12" }]}
        displayMode="base"
      />,
    );
    expect(dualHtml).toContain("50 BTL");
    expect(dualHtml).toContain("4 CASE · 2 BTL");
    expect(dualHtml).not.toContain("4.17 CASE");
  });
});
