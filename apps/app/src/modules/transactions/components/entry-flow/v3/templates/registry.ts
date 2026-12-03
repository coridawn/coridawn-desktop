import type { TemplateDefinition, PaperSpec } from "./schema";
import type { CanonicalTemplateId } from "../../types";

export type { CanonicalTemplateId };

export const A4_PAPER_SPEC: PaperSpec = {
  size: "A4",
  orientation: "portrait",
  widthMm: 210,
  heightMm: 297,
  widthPx: 794,
  heightPx: 1123,
  marginsMm: { top: 12, right: 12, bottom: 12, left: 12 },
};

export const THERMAL_80_PAPER_SPEC: PaperSpec = {
  size: "Thermal80",
  orientation: "portrait",
  widthMm: 80,
  heightMm: null, // continuous roll
  widthPx: 380,
  heightPx: null,
  marginsMm: { top: 4, right: 4, bottom: 4, left: 4 },
};

export const THERMAL_58_PAPER_SPEC: PaperSpec = {
  size: "Thermal58",
  orientation: "portrait",
  widthMm: 58,
  heightMm: null, // continuous roll
  widthPx: 276,
  heightPx: null,
  marginsMm: { top: 2, right: 2, bottom: 2, left: 2 },
};

export const BUILTIN_TEMPLATES: Record<
  CanonicalTemplateId,
  TemplateDefinition
> = {
  "modern-gst-a4": {
    version: 1,
    id: "modern-gst-a4",
    name: "Modern GST A4",
    category: "gst",
    description:
      "FreshBooks-inspired borderless A4 GST invoice with 2-tier header, 4-column metadata strip, clean inline line table, and HSN summary.",
    paperSpec: A4_PAPER_SPEC,
    headerVariant: "logoLeft",
    partyLayout: "twoColumn",
    tableStyle: "lines",
    density: "comfortable",
    columns: [
      {
        id: "index",
        label: "#",
        visible: true,
        width: "28px",
        align: "center",
      },
      {
        id: "description",
        label: "Item & Description",
        visible: true,
        align: "left",
      },
      {
        id: "hsn",
        label: "HSN/SAC",
        visible: true,
        width: "88px",
        align: "left",
      },
      {
        id: "quantity",
        label: "Qty",
        visible: true,
        width: "68px",
        align: "right",
      },
      {
        id: "rate",
        label: "Rate",
        visible: true,
        width: "104px",
        align: "right",
      },
      {
        id: "tax",
        label: "GST %",
        visible: true,
        width: "76px",
        align: "center",
      },
      {
        id: "amount",
        label: "Line Total",
        visible: true,
        width: "112px",
        align: "right",
      },
    ],
    showHsnSummary: true,
    showBankDetails: true,
    showUpiQr: true,
    showSignature: true,
    showTerms: true,
    showNotes: true,
    accentToken: "default",
  },
  "thermal-pos-80mm": {
    version: 1,
    id: "thermal-pos-80mm",
    name: "80mm Thermal POS Receipt",
    category: "pos",
    description:
      "Condensed 80mm continuous roll receipt with tabular alignment, dashed dividers, 2-line items, and scan-to-pay UPI QR.",
    paperSpec: THERMAL_80_PAPER_SPEC,
    headerVariant: "compact",
    partyLayout: "minimal",
    tableStyle: "lines",
    density: "compact",
    columns: [
      { id: "description", label: "Item", visible: true, align: "left" },
      {
        id: "quantity",
        label: "Qty",
        visible: true,
        width: "44px",
        align: "right",
      },
      {
        id: "rate",
        label: "Rate",
        visible: true,
        width: "68px",
        align: "right",
      },
      {
        id: "amount",
        label: "Total",
        visible: true,
        width: "76px",
        align: "right",
      },
    ],
    showHsnSummary: false,
    showBankDetails: false,
    showUpiQr: true,
    showSignature: false,
    showTerms: false,
    showNotes: true,
    accentToken: "default",
  },
  "classic-tally-gst": {
    version: 1,
    id: "classic-tally-gst",
    name: "Classic / Statutory GST Grid",
    category: "gst",
    description:
      "Traditional bordered Indian accounting grid with split Seller/Buyer/Consignee boxes, e-Way & vehicle metadata, vertical column borders, and declaration.",
    paperSpec: A4_PAPER_SPEC,
    headerVariant: "compact",
    partyLayout: "twoColumn",
    tableStyle: "grid",
    density: "compact",
    columns: [
      {
        id: "index",
        label: "Sl",
        visible: true,
        width: "28px",
        align: "center",
      },
      {
        id: "description",
        label: "Description of Goods / Services",
        visible: true,
        align: "left",
      },
      {
        id: "hsn",
        label: "HSN/SAC",
        visible: true,
        width: "84px",
        align: "left",
      },
      {
        id: "quantity",
        label: "Qty",
        visible: true,
        width: "64px",
        align: "right",
      },
      {
        id: "rate",
        label: "Rate",
        visible: true,
        width: "96px",
        align: "right",
      },
      {
        id: "tax",
        label: "GST %",
        visible: true,
        width: "72px",
        align: "center",
      },
      {
        id: "amount",
        label: "Amount (₹)",
        visible: true,
        width: "110px",
        align: "right",
      },
    ],
    showHsnSummary: true,
    showBankDetails: true,
    showUpiQr: true,
    showSignature: true,
    showTerms: true,
    showNotes: true,
    accentToken: "indigo",
  },
  "minimal-service-proforma": {
    version: 1,
    id: "minimal-service-proforma",
    name: "Minimalist Service / Proforma Quote",
    category: "service",
    description:
      "Editorial layout for agencies, consultants, and service quotes — emphasizes Prepared For, Valid Until, scope rows, and deposit milestones.",
    paperSpec: A4_PAPER_SPEC,
    headerVariant: "minimal",
    partyLayout: "inline",
    tableStyle: "lines",
    density: "spacious",
    columns: [
      {
        id: "index",
        label: "#",
        visible: true,
        width: "28px",
        align: "center",
      },
      {
        id: "description",
        label: "Service Scope & Deliverables",
        visible: true,
        align: "left",
      },
      {
        id: "quantity",
        label: "Units / Hrs",
        visible: true,
        width: "78px",
        align: "right",
      },
      {
        id: "rate",
        label: "Fee / Rate",
        visible: true,
        width: "108px",
        align: "right",
      },
      {
        id: "tax",
        label: "GST %",
        visible: true,
        width: "72px",
        align: "center",
      },
      {
        id: "amount",
        label: "Total (₹)",
        visible: true,
        width: "114px",
        align: "right",
      },
    ],
    showHsnSummary: false,
    showBankDetails: true,
    showUpiQr: true,
    showSignature: true,
    showTerms: true,
    showNotes: true,
    accentToken: "slate",
  },
  "thermal-pos-58mm": {
    version: 1,
    id: "thermal-pos-58mm",
    name: "58mm Thermal POS Receipt",
    category: "pos",
    description:
      "Ultra-compact 58mm handheld POS roll receipt with stacked item lines and compact totals.",
    paperSpec: THERMAL_58_PAPER_SPEC,
    headerVariant: "compact",
    partyLayout: "minimal",
    tableStyle: "lines",
    density: "compact",
    columns: [
      { id: "description", label: "Item", visible: true, align: "left" },
      {
        id: "quantity",
        label: "Qty",
        visible: true,
        width: "36px",
        align: "right",
      },
      {
        id: "amount",
        label: "Amt",
        visible: true,
        width: "64px",
        align: "right",
      },
    ],
    showHsnSummary: false,
    showBankDetails: false,
    showUpiQr: true,
    showSignature: false,
    showTerms: false,
    showNotes: true,
    accentToken: "slate",
  },
};

export function normalizeTemplateId(templateId?: string): CanonicalTemplateId {
  switch (templateId) {
    case "thermal-pos-58mm":
    case "thermal58":
      return "thermal-pos-58mm";
    case "thermal-pos-80mm":
    case "thermal80":
    case "thermal":
    case "retail":
      return "thermal-pos-80mm";
    case "classic-tally-gst":
    case "classic":
    case "detailed":
      return "classic-tally-gst";
    case "minimal-service-proforma":
    case "minimal":
      return "minimal-service-proforma";
    case "modern-gst-a4":
    case "modern":
    default:
      return "modern-gst-a4";
  }
}

export function getTemplateDefinition(templateId?: string): TemplateDefinition {
  const canonical = normalizeTemplateId(templateId);
  return BUILTIN_TEMPLATES[canonical];
}

export function isThermalTemplate(templateId?: string | null): boolean {
  const canonical = normalizeTemplateId(templateId ?? undefined);
  return canonical === "thermal-pos-80mm" || canonical === "thermal-pos-58mm";
}
