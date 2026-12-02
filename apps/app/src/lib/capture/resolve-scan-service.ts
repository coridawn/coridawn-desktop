import { and, eq, ilike } from "drizzle-orm";
import { createSql, schema, withTenantTx } from "@indisoftpro/db";
import {
  ASSISTANT_MODELS_CONFIG,
  createMaskingVault,
  maskText,
} from "@indisoftpro/ai";
import { createAiConfigStore } from "@indisoftpro/services/ai";
import { resolveBarcode } from "@indisoftpro/services/capture";
import {
  validateGstin,
  verifyGstEinvoiceQrWithNodeCrypto,
} from "@indisoftpro/tax";
import {
  classifyScanPayload,
  type BarcodeFormatLabel,
} from "@/lib/capture/scan-classifier";

const dbSql = createSql();
const AI_ENRICH_TIMEOUT_MS = 2500;

export interface SmartScanActionItem {
  id: string;
  label: string;
  variant: "primary" | "secondary" | "ai";
  href?: string;
  intent:
    "navigate" | "decode_einvoice" | "link_existing_item" | "ask_ai" | "copy";
}

export interface SmartScanResolutionResponse {
  kind:
    | "ignored_pairing_qr"
    | "einvoice_qr"
    | "upi_qr"
    | "gstin"
    | "matched_item"
    | "unmatched_barcode"
    | "url"
    | "unknown";
  rawValue: string;
  formatLabel: string;
  matched: boolean;
  title: string;
  subtitle: string;
  isAiSuggestion: boolean;
  aiNote: string | null;
  einvoice?: {
    irn: string;
    sellerGstin: string;
    buyerGstin: string;
    docNo: string;
    docDateIso: string | null;
    totalValue: string;
    itemCount: number;
    mainHsnCode: string;
    signature: string;
    signatureLabel: string;
  };
  upi?: {
    pa: string;
    pn: string | null;
    am: string | null;
    tn: string | null;
    tr: string | null;
    cu: string;
  };
  party?: {
    id: string | null;
    name: string | null;
    gstin: string;
    partyType: string | null;
    stateCode: string | null;
    stateName: string | null;
  };
  matchedItems?: Array<{
    stockItemId: string;
    name: string;
    sku: string | null;
    barcode: string | null;
    unitName: string | null;
    hsnSac: string | null;
    gstRate: string | null;
    standardCost: string | null;
    standardSellingPrice: string | null;
    mrp: string | null;
  }>;
  suggestion?: {
    suggestedName: string | null;
    suggestedCategory: string | null;
    suggestedHsn: string | null;
    suggestedGstRate: string | null;
    suggestedUnit: string;
    brand: string | null;
    packSize: string | null;
    mrp: string | null;
    countryHint: string | null;
    reason: string;
    attribution: string | null;
    source: "deterministic" | "open_food_facts" | "ai_fast" | "none";
  };
  actions: SmartScanActionItem[];
}

function indiaCalendarDate(): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kolkata",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

async function tryFastAiBarcodeEnrichment(input: {
  scope: { companyId: string; userId: string };
  barcode: string;
  format: BarcodeFormatLabel;
  deterministicHint: string;
}): Promise<{
  suggestedName?: string | null;
  suggestedCategory?: string | null;
  suggestedHsn?: string | null;
  suggestedGstRate?: string | null;
  note?: string | null;
} | null> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;

  try {
    const configStore = createAiConfigStore();
    const reservation = await configStore.reserveHostedCall(
      {
        companyId: input.scope.companyId,
        userId: input.scope.userId,
        period: {
          key: "custom",
          from: indiaCalendarDate(),
          to: indiaCalendarDate(),
        },
      },
      indiaCalendarDate(),
    );
    if (reservation !== "allowed") return null;

    const vault = createMaskingVault();
    const maskedHint = maskText(
      `Barcode: ${input.barcode}, Format: ${input.format}, Hint: ${input.deterministicHint}`,
      vault,
    );
    const fastModel = ASSISTANT_MODELS_CONFIG.gemini.roles.fast;
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(fastModel)}:generateContent?key=${encodeURIComponent(apiKey)}`;

    const prompt = [
      "You assist an Indian SME accounting app (Coridawn) when a barcode is scanned.",
      "Do NOT invent a specific brand or product name if uncertain from the barcode digits alone.",
      "Based on barcode format and Indian GST conventions, return compact JSON only:",
      '{"suggestedCategory": string|null, "suggestedHsn": string|null, "suggestedGstRate": "0"|"5"|"12"|"18"|"28"|null, "note": string}',
      `Input: ${maskedHint}`,
    ].join("\n");

    const fetchPromise = fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(2200),
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: {
          responseMimeType: "application/json",
          temperature: 0,
        },
      }),
    }).then(async (res) => {
      if (!res.ok) return null;
      const body = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const text = body.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!text) return null;
      return JSON.parse(text) as {
        suggestedCategory?: string | null;
        suggestedHsn?: string | null;
        suggestedGstRate?: string | null;
        note?: string | null;
      };
    });

    const timeoutPromise = new Promise<null>((resolve) => {
      setTimeout(() => resolve(null), AI_ENRICH_TIMEOUT_MS);
    });

    return await Promise.race([fetchPromise, timeoutPromise]);
  } catch {
    return null;
  }
}

export async function resolveSmartScan(
  scope: { companyId: string; userId: string },
  input: {
    rawValue: string;
    kind?: "barcode" | "qr";
    allowAiEnrichment?: boolean;
  },
  deps?: {
    resolveBarcodeFn?: typeof resolveBarcode;
  },
): Promise<SmartScanResolutionResponse> {
  const rawValue = input.rawValue.trim();
  const classification = classifyScanPayload(rawValue, input.kind);

  // 1. Self-scan guard for Coridawn pairing QR URLs
  if (classification.scanClass === "pairing_qr") {
    return {
      kind: "ignored_pairing_qr",
      rawValue,
      formatLabel: classification.formatLabel,
      matched: false,
      title: "Coridawn pairing QR ignored",
      subtitle:
        "Point your phone at a product barcode, GSTIN, or e-Invoice QR.",
      isAiSuggestion: false,
      aiNote: null,
      actions: [],
    };
  }

  // 2. NIC GST e-Invoice signed JWT QR
  const einvoiceRes = verifyGstEinvoiceQrWithNodeCrypto(rawValue);
  if (einvoiceRes.ok && einvoiceRes.data) {
    const d = einvoiceRes.data;
    return {
      kind: "einvoice_qr",
      rawValue,
      formatLabel: "NIC GST e-Invoice QR",
      matched: true,
      title: `Invoice ${d.documentNumber}`,
      subtitle: `${d.sellerTaxRegistrationId} · ₹${d.totalValue}`,
      isAiSuggestion: false,
      aiNote: einvoiceRes.signatureLabel,
      einvoice: {
        irn: d.officialReferenceId,
        sellerGstin: d.sellerTaxRegistrationId,
        buyerGstin: d.buyerTaxRegistrationId,
        docNo: d.documentNumber,
        docDateIso: d.documentDateIso,
        totalValue: d.totalValue,
        itemCount: d.itemCount,
        mainHsnCode: d.primaryClassificationCode,
        signature: einvoiceRes.signature,
        signatureLabel: einvoiceRes.signatureLabel,
      },
      actions: [
        {
          id: "decode_einvoice",
          label: "Decode & Create Draft Bill",
          variant: "primary",
          intent: "decode_einvoice",
        },
        {
          id: "open_capture_inbox",
          label: "Open Capture Inbox",
          variant: "secondary",
          href: "/capture/inbox",
          intent: "navigate",
        },
      ],
    };
  }

  // 3. UPI QR (upi://pay?...)
  if (classification.scanClass === "upi_qr" && classification.upi) {
    const upi = classification.upi;
    const paidQuery = new URLSearchParams();
    paidQuery.set("reference", upi.tr || upi.pa);
    if (upi.am) paidQuery.set("amount", upi.am);
    if (upi.pn) paidQuery.set("narration", `UPI ${upi.pn} (${upi.pa})`);
    else paidQuery.set("narration", `UPI ${upi.pa}`);

    const summaryParts = [upi.pn, upi.pa, upi.am ? `₹${upi.am}` : null].filter(
      Boolean,
    );
    return {
      kind: "upi_qr",
      rawValue,
      formatLabel: "UPI Payment QR",
      matched: true,
      title: upi.pn || upi.pa,
      subtitle: summaryParts.join(" · "),
      isAiSuggestion: false,
      aiNote: upi.tn,
      upi,
      actions: [
        {
          id: "record_payment_made",
          label: "Record Payment Made",
          variant: "primary",
          href: `/purchases/payments-made/new?${paidQuery.toString()}`,
          intent: "navigate",
        },
        {
          id: "record_payment_received",
          label: "Record Receipt",
          variant: "secondary",
          href: `/sales/payments-received/new?${paidQuery.toString()}`,
          intent: "navigate",
        },
      ],
    };
  }

  // 4. Indian GSTIN lookup
  if (classification.scanClass === "gstin" && classification.gstin) {
    const gstinCheck = validateGstin(classification.gstin);
    if (gstinCheck.valid) {
      const partyMatch = await withTenantTx(
        dbSql,
        scope.companyId,
        scope.userId,
        async (tx) => {
          const rows = await tx
            .select({
              id: schema.account.id,
              name: schema.account.name,
              gstin: schema.account.gstin,
              partyType: schema.account.partyType,
              stateCode: schema.account.stateCode,
            })
            .from(schema.account)
            .where(
              and(
                eq(schema.account.companyId, scope.companyId),
                eq(schema.account.isParty, true),
                ilike(schema.account.gstin, classification.gstin!),
              ),
            )
            .limit(1);
          return rows[0] ?? null;
        },
      );

      if (partyMatch) {
        const listBase =
          partyMatch.partyType === "creditor"
            ? "/purchases/suppliers"
            : "/sales/customers";
        return {
          kind: "gstin",
          rawValue: classification.gstin,
          formatLabel: "Matched Party GSTIN",
          matched: true,
          title: partyMatch.name,
          subtitle: `${classification.gstin} · ${gstinCheck.stateName ?? "India"}`,
          isAiSuggestion: false,
          aiNote: null,
          party: {
            id: partyMatch.id,
            name: partyMatch.name,
            gstin: classification.gstin,
            partyType: partyMatch.partyType,
            stateCode: partyMatch.stateCode ?? gstinCheck.stateCode ?? null,
            stateName: gstinCheck.stateName ?? null,
          },
          actions: [
            {
              id: "open_party",
              label: "Open Party",
              variant: "primary",
              href: `${listBase}?q=${encodeURIComponent(partyMatch.name)}`,
              intent: "navigate",
            },
            {
              id: "new_sale_party",
              label: "New Sales Invoice",
              variant: "secondary",
              href: `/sales/invoices/new?partyId=${encodeURIComponent(partyMatch.id)}`,
              intent: "navigate",
            },
            {
              id: "new_purchase_party",
              label: "New Purchase Bill",
              variant: "secondary",
              href: `/purchases/bills/new?partyId=${encodeURIComponent(partyMatch.id)}`,
              intent: "navigate",
            },
          ],
        };
      }

      return {
        kind: "gstin",
        rawValue: classification.gstin,
        formatLabel: "Indian GSTIN (New Party)",
        matched: false,
        title: classification.gstin,
        subtitle: `Verified GSTIN format · ${gstinCheck.stateName ?? "India"}`,
        isAiSuggestion: false,
        aiNote: "Not yet in your Customers or Suppliers list.",
        party: {
          id: null,
          name: null,
          gstin: classification.gstin,
          partyType: null,
          stateCode: gstinCheck.stateCode ?? null,
          stateName: gstinCheck.stateName ?? null,
        },
        actions: [
          {
            id: "create_customer_gstin",
            label: "Create New Customer (prefilled GSTIN)",
            variant: "primary",
            href: `/sales/customers?new=1&gstin=${encodeURIComponent(classification.gstin)}`,
            intent: "navigate",
          },
          {
            id: "create_supplier_gstin",
            label: "Create New Supplier (prefilled GSTIN)",
            variant: "secondary",
            href: `/purchases/suppliers?new=1&gstin=${encodeURIComponent(classification.gstin)}`,
            intent: "navigate",
          },
        ],
      };
    }
  }

  // 5. Web URL QR (non-pairing)
  if (classification.scanClass === "url") {
    return {
      kind: "url",
      rawValue,
      formatLabel: "QR Link",
      matched: false,
      title: "Scanned web QR link",
      subtitle: rawValue,
      isAiSuggestion: false,
      aiNote: null,
      actions: [
        {
          id: "copy_url",
          label: "Copy Link",
          variant: "secondary",
          intent: "copy",
        },
        {
          id: "ask_ai_url",
          label: "Ask AI about this QR",
          variant: "ai",
          intent: "ask_ai",
        },
      ],
    };
  }

  // 6. Product barcode / SKU resolution
  const today = indiaCalendarDate();
  const resolveBarcodeImpl = deps?.resolveBarcodeFn ?? resolveBarcode;
  const resolved = await resolveBarcodeImpl(
    {
      companyId: scope.companyId,
      userId: scope.userId,
      period: { key: "custom", from: today, to: today },
    },
    rawValue,
    { allowExternalCatalog: true },
  );

  if (
    (resolved.matchType === "local" || resolved.matchType === "multiple") &&
    resolved.items.length > 0
  ) {
    const primary = resolved.items[0]!;
    return {
      kind: "matched_item",
      rawValue,
      formatLabel: classification.formatLabel,
      matched: true,
      title: primary.name,
      subtitle:
        [
          primary.hsnSac ? `HSN ${primary.hsnSac}` : null,
          primary.gstRate ? `${Number(primary.gstRate)}% GST` : null,
          primary.unitName ?? null,
        ]
          .filter(Boolean)
          .join(" · ") || `Matched via ${primary.matchedVia.replace("_", " ")}`,
      isAiSuggestion: false,
      aiNote:
        resolved.items.length > 1
          ? `${resolved.items.length} matching items found in your catalog.`
          : null,
      matchedItems: resolved.items.map((item) => ({
        stockItemId: item.stockItemId,
        name: item.name,
        sku: item.sku,
        barcode: item.barcode,
        unitName: item.unitName,
        hsnSac: item.hsnSac,
        gstRate: item.gstRate,
        standardCost: item.standardCost,
        standardSellingPrice: item.standardSellingPrice,
        mrp: item.mrp,
      })),
      actions: [
        {
          id: "add_to_sales_invoice",
          label: "Add to Sales Invoice",
          variant: "primary",
          href: `/sales/invoices/new?itemId=${encodeURIComponent(primary.stockItemId)}`,
          intent: "navigate",
        },
        {
          id: "add_to_purchase_bill",
          label: "Add to Purchase Bill",
          variant: "secondary",
          href: `/purchases/bills/new?itemId=${encodeURIComponent(primary.stockItemId)}`,
          intent: "navigate",
        },
        {
          id: "adjust_stock",
          label: "Adjust Stock",
          variant: "secondary",
          href: `/stock?itemId=${encodeURIComponent(primary.stockItemId)}`,
          intent: "navigate",
        },
        {
          id: "open_item",
          label: "Open Item",
          variant: "secondary",
          href: `/items/${encodeURIComponent(primary.stockItemId)}`,
          intent: "navigate",
        },
      ],
    };
  }

  // Unmatched barcode: combine deterministic rules + Open Food Facts + optional fast AI enrichment
  const det = classification.deterministic;
  const external = resolved.suggestion;
  let aiFast: Awaited<ReturnType<typeof tryFastAiBarcodeEnrichment>> = null;

  if (input.allowAiEnrichment !== false && !det?.isDeterministic && !external) {
    aiFast = await tryFastAiBarcodeEnrichment({
      scope,
      barcode: rawValue,
      format: classification.barcodeFormat ?? "SKU / Code-128",
      deterministicHint: det?.reason ?? classification.formatLabel,
    });
  }

  const suggestedName = external?.name
    ? [external.brand, external.name, external.packSize]
        .filter(Boolean)
        .join(" ")
    : det?.suggestedNamePrefix
      ? `${det.suggestedNamePrefix} (${rawValue})`
      : null;
  const suggestedCategory =
    det?.suggestedCategory ?? aiFast?.suggestedCategory ?? null;
  const suggestedHsn = det?.suggestedHsn ?? aiFast?.suggestedHsn ?? null;
  const suggestedGstRate =
    det?.suggestedGstRate ?? aiFast?.suggestedGstRate ?? null;
  const suggestedUnit = det?.suggestedUnit ?? "PCS";
  const reason =
    external?.attribution ??
    aiFast?.note ??
    det?.reason ??
    "Not found in your stock items yet.";

  const itemQuery = new URLSearchParams();
  itemQuery.set("barcode", rawValue);
  if (suggestedName) itemQuery.set("name", suggestedName);
  if (suggestedCategory) itemQuery.set("suggestedCategory", suggestedCategory);
  if (suggestedHsn) itemQuery.set("suggestedHsn", suggestedHsn);
  if (suggestedGstRate) itemQuery.set("suggestedGst", suggestedGstRate);
  if (suggestedUnit) itemQuery.set("suggestedUnit", suggestedUnit);

  const billQuery = new URLSearchParams();
  billQuery.set("scannedBarcode", rawValue);
  if (suggestedName) billQuery.set("suggestedName", suggestedName);

  const hasSuggestion = Boolean(
    suggestedCategory || suggestedHsn || suggestedGstRate || external,
  );
  const subtitleParts = [
    suggestedCategory,
    suggestedHsn ? `HSN ${suggestedHsn}` : null,
    suggestedGstRate !== null && suggestedGstRate !== undefined
      ? `${suggestedGstRate}% GST`
      : null,
    suggestedUnit,
  ].filter(Boolean);

  return {
    kind: "unmatched_barcode",
    rawValue,
    formatLabel: classification.formatLabel,
    matched: false,
    title:
      external?.name ??
      (det?.suggestedCategory
        ? `${det.suggestedCategory} · ${rawValue}`
        : `Unmatched ${classification.formatLabel}`),
    subtitle:
      subtitleParts.length > 0
        ? subtitleParts.join(" · ")
        : "Not yet linked to any stock item in your company",
    isAiSuggestion: Boolean(hasSuggestion),
    aiNote: reason,
    suggestion: {
      suggestedName,
      suggestedCategory,
      suggestedHsn,
      suggestedGstRate,
      suggestedUnit,
      brand: external?.brand ?? null,
      packSize: external?.packSize ?? null,
      mrp: null,
      countryHint: det?.countryHint ?? null,
      reason,
      attribution: external?.attribution ?? null,
      source: external
        ? "open_food_facts"
        : det?.isDeterministic
          ? "deterministic"
          : aiFast
            ? "ai_fast"
            : "none",
    },
    actions: [
      {
        id: "create_stock_item",
        label: "Create New Stock Item",
        variant: "primary",
        href: `/items/new?${itemQuery.toString()}`,
        intent: "navigate",
      },
      {
        id: "create_add_purchase_bill",
        label: "Create & Add to Purchase Bill",
        variant: "secondary",
        href: `/purchases/bills/new?${billQuery.toString()}`,
        intent: "navigate",
      },
      {
        id: "link_existing_item",
        label: "Link to Existing Stock Item",
        variant: "secondary",
        intent: "link_existing_item",
      },
      {
        id: "ask_ai_identify",
        label: "Ask AI to Identify & Draft",
        variant: "ai",
        intent: "ask_ai",
      },
    ],
  };
}
