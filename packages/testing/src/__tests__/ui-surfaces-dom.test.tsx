import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { Surface } from "@coridawn/ui/components/patterns/surface";
import { DetailPage } from "@coridawn/ui/components/patterns/surface";
import { TooltipProvider } from "@coridawn/ui/components/ui/tooltip";
import { Quantity } from "@coridawn/ui/components/ui/quantity";
import {
  cleanItemDescription,
  formatMovementTimelineSentence,
} from "@/lib/stock/item-display";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    refresh: vi.fn(),
    back: vi.fn(),
  }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string;
    children: React.ReactNode;
  }) => React.createElement("a", { href, ...rest }, children),
}));

vi.mock("@/components/shell/ai-panel-context", () => ({
  useAssistantPageContext: () => {},
  useAiPanel: () => ({
    ask: vi.fn(),
    clearPreset: vi.fn(),
    open: false,
    preset: null,
    setOpen: vi.fn(),
    pageContext: { pathname: "/", module: "items", pageTitle: "Item" },
    registerScreenContext: vi.fn(),
  }),
}));

vi.mock("@/components/shell/star-toggle", () => ({
  StarToggle: () => null,
}));

// Render real LocationCornerMap (vector fallback in SSR/DOM tests) so nested-surface checks include it.

vi.mock("@/components/billwise/opening-bill-breakup-editor", () => ({
  OpeningBillBreakupEditor: () => null,
}));

vi.mock("@/modules/parties/parties-screen", () => ({
  EditPartyDialog: () => null,
}));

vi.mock("@/components/patterns/allocation-editor-popover", () => ({
  AllocationEditorPopover: () => null,
  useCpcEntryContext: () => ({ enabled: false }),
}));

vi.mock("@/components/vouchers/voucher-entry-form", () => ({
  VoucherEntryForm: () => null,
}));

vi.mock("@/modules/transactions/entry-flow-form", () => ({
  EntryFlowForm: () => null,
}));

vi.mock("@coridawn/services/transactions/flows", () => ({
  resolveEntryFlow: () => null,
}));

vi.mock("@/components/vouchers/voucher-share-dialog", () => ({
  VoucherShareDialog: () => null,
}));

vi.mock("@/modules/transactions/tax-documents-panel", () => ({
  TaxDocumentsPanel: () => null,
}));

vi.mock("@/components/billwise/bill-drawer", () => ({
  BillDrawer: () => null,
}));

vi.mock("@/app/(shell)/parties/actions", () => ({
  mergePartiesAction: vi.fn(),
  saveReminderDraftAction: vi.fn(),
  trackPartyGstrComplianceAction: vi.fn(),
  verifyPartyGstinLiveAction: vi.fn(),
}));

vi.mock("@/app/(shell)/vouchers/actions", () => ({
  addVoucherCommentAction: vi.fn(),
  postVoucherAction: vi.fn(),
  reverseVoucherAction: vi.fn(),
}));

vi.mock("@/app/(shell)/accounting/cpc-actions", () => ({
  reclassifyVoucherLineAction: vi.fn(),
}));

const VOID_TAGS = new Set([
  "area",
  "base",
  "br",
  "col",
  "embed",
  "hr",
  "img",
  "input",
  "link",
  "meta",
  "param",
  "source",
  "track",
  "wbr",
]);

function inspectSurfaces(html: string): {
  totalSurfaces: number;
  nestedSurfaces: number;
} {
  const tagStack: Array<{ tag: string; isSurface: boolean }> = [];
  let totalSurfaces = 0;
  let nestedSurfaces = 0;
  const tagRe = /<\/?([a-zA-Z0-9:-]+)([^>]*)>/g;
  let match: RegExpExecArray | null;

  while ((match = tagRe.exec(html)) !== null) {
    const raw = match[0];
    const tag = match[1]!.toLowerCase();
    const attrs = match[2] ?? "";
    const isClosing = raw.startsWith("</");

    if (isClosing) {
      for (let i = tagStack.length - 1; i >= 0; i--) {
        if (tagStack[i]!.tag === tag) {
          tagStack.splice(i);
          break;
        }
      }
      continue;
    }

    const isSelfClosing = raw.endsWith("/>") || VOID_TAGS.has(tag);
    const isSurface = /\bdata-surface=["']true["']/.test(attrs);
    if (isSurface) {
      totalSurfaces += 1;
      if (tagStack.some((entry) => entry.isSurface)) {
        nestedSurfaces += 1;
      }
    }
    if (!isSelfClosing) {
      tagStack.push({ tag, isSurface });
    }
  }

  return { totalSurfaces, nestedSurfaces };
}

describe("Polaris 2.0 Surface & Detail Page DOM Invariants", () => {
  it("throws when <Surface> is nested inside another <Surface> in dev/test", () => {
    expect(() =>
      renderToStaticMarkup(
        React.createElement(
          Surface,
          null,
          React.createElement(Surface, null, "nested"),
        ),
      ),
    ).toThrow(/Nested <Surface>/);
  });

  it("formats 0-decimal units without .0000 trailing zeros", () => {
    const html = renderToStaticMarkup(
      React.createElement(Quantity, {
        value: "90.0000",
        decimals: 0,
        unit: "NOS",
      }),
    );
    expect(html).toContain("90");
    expect(html).toContain("Nos");
    expect(html).not.toContain("90.0000");
  });

  it("strips internal HSN basis reasoning text and formats human timeline sentences", () => {
    expect(
      cleanItemDescription(
        "Steel hex bolts M10 | HSN basis: 7318 screws & bolts",
      ),
    ).toBe("Steel hex bolts M10");
    expect(cleanItemDescription("Copper tape (HSN basis: 7410)")).toBe(
      "Copper tape",
    );

    const sentence = formatMovementTimelineSentence(
      {
        kind: "count",
        direction: "out",
        quantity: "110.0000",
        godownName: "Main Warehouse & Dispatch",
        voucherNumber: null,
        grnNumber: null,
      },
      0,
      "Nos",
    );
    expect(sentence).toBe(
      "Stock count: 110 Nos removed from Main Warehouse & Dispatch",
    );
  });

  it("renders PartyProfileView with multiple Surfaces and ZERO nested [data-surface] ancestors", async () => {
    const { PartyProfileView } =
      await import("@/modules/parties/party-profile");
    const html = renderToStaticMarkup(
      React.createElement(PartyProfileView, {
        canWrite: true,
        others: [],
        drafts: [
          {
            id: "draft-1",
            channel: "whatsapp",
            subject: "Friendly reminder",
            body: "Invoice due soon.",
            amountDue: "12500.00",
            createdAt: "2026-10-01T10:00:00Z",
          } as never,
        ],
        profile: {
          balanceCleared: false,
          party: {
            accountId: "acc-1",
            name: "Apex Traders Pvt Ltd",
            side: "creditor",
            groupPath: "Sundry Creditors",
            outstanding: "45000.00",
            overdue: "5000.00",
            creditLimit: "100000.00",
            creditPeriodDays: 30,
            openingBalance: "0.00",
            openBillCount: 2,
            gstin: "27SYNTH0000A1Z5",
            gstinStatus: "Active",
            gstRegistrationType: "Regular",
            gstTaxpayerType: "Regular",
            gstReturnStatus: {
              itcRiskStatus: "itc_safe",
              latestGstr1Period: "Sep 2026",
            },
            aadhaarSeedingStatus: "Y",
            msmeCategory: "small",
            msmeNumber: "UDYAM-MH-01-0001234",
            pan: "SYNTH0000A",
            stateCode: "27",
            city: "Mumbai",
            pincode: "400001",
            address: "12 Nariman Point",
            email: "accounts@example.com",
            phone: "+91 90000 00000",
            contactPerson: "Rohan Mehta",
            lastEntryDate: "2026-10-10",
            notes: "Always verify weighbridge slip before payment.",
            bankName: "HDFC Bank",
            bankBranch: "Fort",
            bankAccountNumber: "50200012345678",
            bankIfsc: "HDFC0000001",
            bankBeneficiaryName: "Apex Traders Pvt Ltd",
          } as never,
          entries: [
            {
              voucherId: "v-1",
              voucherNumber: "PUR/26-27/0012",
              date: "2026-10-10",
              narration: "Raw steel rods batch dispatch",
              debit: "0.00",
              credit: "45000.00",
              balance: "45000.00 Cr",
            },
          ] as never,
        } as never,
      }),
    );

    const stats = inspectSurfaces(html);
    expect(stats.totalSurfaces).toBeGreaterThanOrEqual(3);
    expect(stats.nestedSurfaces).toBe(0);
    // 1-row table suppresses pagination & "Rows per page"
    expect(html).not.toContain('data-slot="data-grid-pagination"');
    expect(html).not.toContain("Rows per page");
    // Header status chips capped at <= 3 even with multiple statutory flags present
    expect(html).toContain("ITC Safe");
    expect(html).toContain("PUR/26-27/0012");
    expect(html).toContain('data-testid="location-corner-map"');
    expect(html).not.toContain('data-testid="vector-pseudo-map"');
    expect(html).toContain('data-map-mode="hidden"');
    expect(html).not.toContain('class="map-corner-layer"');
    expect(html).toContain("Open in Google Maps");
  });

  it("renders ItemDetailView with unit decimals, cleaned description, human timeline, and zero nested Surfaces", async () => {
    const { ItemDetailView } =
      await import("@/app/(shell)/items/[itemId]/item-detail-view");
    const html = renderToStaticMarkup(
      React.createElement(ItemDetailView, {
        item: {
          id: "item-1",
          name: "Hexagon Industrial Bolt",
          sku: "HEX-M10",
          alias: null,
          description: "High tensile bolt | HSN basis: 7318 metal fasteners",
          stockGroupId: "grp-1",
          stockGroupName: "Fasteners",
          stockCategoryId: null,
          stockCategoryName: null,
          defaultGodownId: "gd-1",
          unitId: "unit-1",
          unitName: "Numbers",
          unitSymbol: "Nos",
          decimalPlaces: 0,
          baseUnit: "Nos",
          altUnit: null,
          alternateUnitId: null,
          altConversion: null,
          altUnitNumerator: null,
          altUnitDenominator: null,
          hsnSac: "7318",
          hsnDescription: null,
          taxCalculationType: "on_value",
          sellingPrice: "45.00",
          buyingPrice: "32.00",
          mrp: null,
          reorderLevel: "120.0000",
          reorderQty: "30.0000",
          minStockLevel: null,
          maxStockLevel: null,
          minimumOrderQty: "30.0000",
          reorderMinOrderQty: "30.0000",
          reorderMaxOrderQty: null,
          openingQuantity: "0.0000",
          openingRate: "0.00",
          openingValue: "0.00",
          openingDate: null,
          isBatchWise: false,
          trackExpiry: false,
          shelfLifeDays: null,
          expiryAlertDays: 30,
          isSerialWise: false,
          isActive: true,
        } as never,
        levels: [
          {
            godownId: "gd-1",
            godownName: "Main Warehouse & Dispatch",
            quantity: "90.0000",
            valuationRate: "32.0000",
            value: "2880.00",
          } as never,
        ],
        movements: [
          {
            id: "mv-1",
            occurredOn: "2026-10-08",
            kind: "count",
            direction: "out",
            quantity: "110.0000",
            rate: "32.0000",
            runningQuantity: "90.0000",
            runningValue: "2880.00",
            godownName: "Main Warehouse & Dispatch",
            voucherId: "v-9",
            voucherNumber: "AIOS/26-27/0001",
            grnId: null,
            grnNumber: null,
            purchaseOrderId: null,
            poNumber: null,
            displayLabel: "AIOS/26-27/0001 · OUT",
            referenceNote: "Cycle count",
          } as never,
        ],
        batches: [],
      }),
    );

    const stats = inspectSurfaces(html);
    expect(stats.totalSurfaces).toBeGreaterThanOrEqual(4);
    expect(stats.nestedSurfaces).toBe(0);
    expect(html).not.toContain('data-slot="data-grid-pagination"');
    expect(html).not.toContain("HSN basis");
    expect(html).not.toContain("90.0000");
    expect(html).not.toContain("110.0000");
    expect(html).not.toContain("30.0000");
    expect(html).toContain("Create PO (30 Nos)");
    expect(html).toContain(
      "Stock count: 110 Nos removed from Main Warehouse &amp; Dispatch",
    );
  });

  it("renders VoucherDetailClient with DetailPage, flat rail, and ZERO nested [data-surface] ancestors", async () => {
    const { VoucherDetailClient } =
      await import("@/app/(shell)/vouchers/[id]/voucher-detail-client");
    const html = renderToStaticMarkup(
      React.createElement(VoucherDetailClient, {
        voucher: {
          id: "v-100",
          companyId: "c-1",
          voucherType: "sales",
          voucherNumber: "INV/26-27/0042",
          date: "2026-10-12",
          narration: "Delivered via express carrier",
          status: "posted",
          isCancelled: false,
          isOptional: false,
          referenceNo: "PO-889",
          totalAmount: "1180.00",
        } as never,
        lines: [
          {
            id: "line-1",
            accountId: "acc-party",
            ledgerName: "Zenith Distributors",
            debit: "1180.00",
            credit: "0.00",
            narration: null,
            profitCentreId: null,
          },
          {
            id: "line-2",
            accountId: "acc-sales",
            ledgerName: "Sales GST",
            debit: "0.00",
            credit: "1000.00",
            narration: null,
            profitCentreId: null,
          },
          {
            id: "line-3",
            accountId: "acc-gst",
            ledgerName: "Output IGST 18%",
            debit: "0.00",
            credit: "180.00",
            narration: null,
            profitCentreId: null,
          },
        ] as never,
        stockLines: [
          {
            id: "sl-1",
            stockItemId: "item-1",
            stockItemName: "Hexagon Industrial Bolt",
            godownId: "gd-1",
            godownName: "Main Warehouse",
            unitSymbol: "Nos",
            quantity: "10.0000",
            rate: "100.00",
            amount: "1000.00",
            batchName: null,
            expiryDate: null,
          },
        ] as never,
        billAllocations: [
          {
            id: "ba-1",
            voucherLineId: "line-1",
            billType: "new_ref",
            billName: "INV/26-27/0042",
            amount: "1180.00",
            dueDate: "2026-11-11",
          },
        ] as never,
        accounts: [
          { id: "acc-party", name: "Zenith Distributors", isParty: true },
          { id: "acc-sales", name: "Sales GST", isParty: false },
          { id: "acc-gst", name: "Output IGST 18%", isParty: false },
        ] as never,
        stockItems: [] as never,
        godowns: [] as never,
        timeline: [],
        taxDocuments: null,
        companyName: "Coridawn Demo Enterprise",
        partyMeta: {
          email: "billing@example.com",
          phone: null,
          gstin: "27DUMMY0000A1Z5",
          stateCode: "27",
          gstRegistrationType: "Regular",
          address: "Andheri East, Mumbai",
        },
      }),
    );

    const stats = inspectSurfaces(html);
    expect(stats.totalSurfaces).toBeGreaterThanOrEqual(3);
    expect(stats.nestedSurfaces).toBe(0);
    expect(html).toContain('data-slot="detail-page"');
    expect(html).toContain('data-slot="detail-rail"');
    expect(html).not.toContain("10.0000");
    expect(html).toContain('data-testid="location-corner-map"');
    expect(html).toContain("Open in Google Maps");
  });

  it("DetailPage container layout renders header, main, and flat rail", () => {
    const html = renderToStaticMarkup(
      React.createElement(DetailPage, {
        header: React.createElement("div", null, "Header"),
        main: React.createElement(Surface, null, "Body"),
        rail: React.createElement("div", null, "Rail"),
      }),
    );
    expect(inspectSurfaces(html)).toEqual({
      totalSurfaces: 1,
      nestedSurfaces: 0,
    });
  });

  it("never leaks UUIDs in FrameHeader breadcrumbs, history titles, or Scout SSR markup", async () => {
    const consoleErrSpy = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    try {
      const { resolveBreadcrumbs } =
        await import("@/components/shell/frame-header");
      const rawUuid = "2d28d753-00bd-4ae1-800f-3d309336addf";
      const scoutCrumb = resolveBreadcrumbs(`/assistant/${rawUuid}`, false);
      expect(scoutCrumb.title).toBe("Coridawn Scout");
      expect(scoutCrumb.title).not.toContain("2d28d753");

      const detailFallback = resolveBreadcrumbs(
        `/vouchers/custom/${rawUuid}`,
        false,
      );
      expect(detailFallback.title).not.toContain("2d28d753");

      const { ScoutHistorySidebar, formatThreadTitleForDisplay } =
        await import("@/components/assistant/scout-history-sidebar");
      expect(formatThreadTitleForDisplay(rawUuid)).toBe("New conversation");

      const fixedNow = Date.UTC(2026, 11, 14, 18, 0, 0);
      const sidebarProps = {
        items: [
          {
            id: rawUuid,
            title: "Q3 GST Reconciliation",
            scope: "company" as const,
            updatedAt: "2026-12-14T17:45:00.000Z",
          },
          {
            id: "11111111-1111-1111-1111-111111111111",
            title: rawUuid,
            scope: "company" as const,
            updatedAt: "2026-12-01T10:00:00.000Z",
          },
        ],
        activeChatId: rawUuid,
        isStreaming: false,
        loading: false,
        error: null,
        search: "",
        onSearchChange: () => {},
        renamingId: null,
        renameDraft: "",
        onRenameDraftChange: () => {},
        onStartRename: () => {},
        onSaveRename: () => {},
        onCancelRename: () => {},
        onDeleteRequest: () => {},
        onSelectThread: () => {},
        onNewChat: () => {},
        onRetryLoad: () => {},
        onOpenMemory: () => {},
        effortLevel: "auto" as const,
        onCycleEffortLevel: () => {},
        initialNowMs: fixedNow,
      };
      const sidebarHtml1 = renderToStaticMarkup(
        React.createElement(ScoutHistorySidebar, sidebarProps),
      );
      const sidebarHtml2 = renderToStaticMarkup(
        React.createElement(ScoutHistorySidebar, sidebarProps),
      );
      expect(sidebarHtml1).toBe(sidebarHtml2);
      expect(sidebarHtml1).toContain("Q3 GST Reconciliation");
      expect(sidebarHtml1).toContain('aria-current="page"');
      expect(sidebarHtml1).not.toContain(rawUuid);
      expect(sidebarHtml1).not.toContain("Back to workspace");

      const { AssistantScreen } = await import("@/modules/ai/assistant-screen");
      const pageProps = {
        canWrite: true,
        chat: {
          id: rawUuid,
          title: "Q3 GST Reconciliation",
          scope: "company" as const,
        },
        history: sidebarProps.items.map((h) => ({
          id: h.id,
          title: h.title,
          updatedAt: h.updatedAt,
        })),
        initialNowMs: fixedNow,
        messages: [
          {
            id: "msg-1",
            role: "user" as const,
            content: "Summarize Q3 GST liability",
            envelope: null,
            parts: [{ type: "text", text: "Summarize Q3 GST liability" }],
            traces: [],
          },
          {
            id: "msg-2",
            role: "assistant" as const,
            content: "Outward GST is ₹1,14,000.00.",
            envelope: null,
            parts: [{ type: "text", text: "Outward GST is ₹1,14,000.00." }],
            traces: [],
          },
        ],
      };
      const screenHtml1 = renderToStaticMarkup(
        React.createElement(
          TooltipProvider,
          null,
          React.createElement(AssistantScreen, pageProps),
        ),
      );
      const screenHtml2 = renderToStaticMarkup(
        React.createElement(
          TooltipProvider,
          null,
          React.createElement(AssistantScreen, pageProps),
        ),
      );
      expect(screenHtml1).toBe(screenHtml2);
      expect(screenHtml1).not.toContain(rawUuid);
      expect(screenHtml1).not.toContain("2d28d753");
      expect(consoleErrSpy).not.toHaveBeenCalled();
    } finally {
      consoleErrSpy.mockRestore();
    }
  }, 90_000);
});
