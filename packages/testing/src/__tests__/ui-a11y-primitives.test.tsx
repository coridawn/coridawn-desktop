import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Alert, AlertDescription } from "@coridawn/ui/components/ui/alert";
import { Button } from "@coridawn/ui/components/ui/button";
import { Checkbox } from "@coridawn/ui/components/ui/checkbox";
import { DataTable } from "@coridawn/ui/components/ui/data-table";
import { Illustration } from "@coridawn/ui/components/ui/illustration";
import { ModuleBadgeIcon } from "@coridawn/ui/components/ui/module-badge-icon";
import { CheckIcon, InfoIcon, XIcon } from "@coridawn/ui/components/ui/icons";
import { LiveAnnouncerProvider } from "@coridawn/ui/components/ui/live-announcer";
import { PercentInput } from "@coridawn/ui/components/ui/percent-text";
import { SkipLink } from "@coridawn/ui/components/ui/skip-link";
import { Switch } from "@coridawn/ui/components/ui/switch";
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
});
