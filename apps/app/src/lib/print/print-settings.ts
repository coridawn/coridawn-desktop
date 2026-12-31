"use client";

import type { PrintPaperId } from "@coridawn/ui/print";

export type PrintableDocType =
  | "sales_invoice"
  | "purchase_bill"
  | "purchase_order"
  | "grn"
  | "credit_note"
  | "debit_note"
  | "payment_receipt"
  | "item_master"
  | "party_master"
  | "financial_report";

export type VoucherPrintTemplateId =
  | "modern-chalkhill"
  | "gst-classic"
  | "compact-business"
  | "thermal-80"
  | "thermal-58";

export interface PrintSectionToggles {
  showLogo: boolean;
  showBankAndQr: boolean;
  showHsnSummary: boolean;
  showSignature: boolean;
}

export interface DocumentPrintPreference {
  paperId: PrintPaperId;
  templateId: VoucherPrintTemplateId;
  copies: number;
  sections: PrintSectionToggles;
}

const STORAGE_KEY = "coridawn_print_defaults_v1";

export const DEFAULT_PRINT_PREFS: Record<
  PrintableDocType,
  DocumentPrintPreference
> = {
  sales_invoice: {
    paperId: "a4-portrait",
    templateId: "modern-chalkhill",
    copies: 1,
    sections: {
      showLogo: true,
      showBankAndQr: true,
      showHsnSummary: true,
      showSignature: true,
    },
  },
  purchase_bill: {
    paperId: "a4-portrait",
    templateId: "gst-classic",
    copies: 1,
    sections: {
      showLogo: true,
      showBankAndQr: false,
      showHsnSummary: true,
      showSignature: true,
    },
  },
  purchase_order: {
    paperId: "a4-portrait",
    templateId: "modern-chalkhill",
    copies: 1,
    sections: {
      showLogo: true,
      showBankAndQr: false,
      showHsnSummary: true,
      showSignature: true,
    },
  },
  grn: {
    paperId: "a4-portrait",
    templateId: "compact-business",
    copies: 1,
    sections: {
      showLogo: true,
      showBankAndQr: false,
      showHsnSummary: false,
      showSignature: true,
    },
  },
  credit_note: {
    paperId: "a4-portrait",
    templateId: "gst-classic",
    copies: 1,
    sections: {
      showLogo: true,
      showBankAndQr: false,
      showHsnSummary: true,
      showSignature: true,
    },
  },
  debit_note: {
    paperId: "a4-portrait",
    templateId: "gst-classic",
    copies: 1,
    sections: {
      showLogo: true,
      showBankAndQr: false,
      showHsnSummary: true,
      showSignature: true,
    },
  },
  payment_receipt: {
    paperId: "a5-landscape",
    templateId: "compact-business",
    copies: 1,
    sections: {
      showLogo: true,
      showBankAndQr: true,
      showHsnSummary: false,
      showSignature: true,
    },
  },
  item_master: {
    paperId: "a4-portrait",
    templateId: "compact-business",
    copies: 1,
    sections: {
      showLogo: true,
      showBankAndQr: false,
      showHsnSummary: false,
      showSignature: false,
    },
  },
  party_master: {
    paperId: "a4-portrait",
    templateId: "modern-chalkhill",
    copies: 1,
    sections: {
      showLogo: true,
      showBankAndQr: false,
      showHsnSummary: false,
      showSignature: false,
    },
  },
  financial_report: {
    paperId: "a4-landscape",
    templateId: "compact-business",
    copies: 1,
    sections: {
      showLogo: true,
      showBankAndQr: false,
      showHsnSummary: false,
      showSignature: false,
    },
  },
};

export function readDocumentPrintPreference(
  docType: PrintableDocType,
): DocumentPrintPreference {
  const fallback = DEFAULT_PRINT_PREFS[docType];
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<
      Record<PrintableDocType, Partial<DocumentPrintPreference>>
    >;
    const saved = parsed[docType];
    if (!saved) return fallback;
    return {
      paperId: saved.paperId ?? fallback.paperId,
      templateId: saved.templateId ?? fallback.templateId,
      copies:
        typeof saved.copies === "number" && saved.copies >= 1
          ? Math.min(saved.copies, 10)
          : fallback.copies,
      sections: {
        ...fallback.sections,
        ...(saved.sections ?? {}),
      },
    };
  } catch {
    return fallback;
  }
}

export function saveDocumentPrintPreference(
  docType: PrintableDocType,
  pref: DocumentPrintPreference,
): void {
  if (typeof window === "undefined") return;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const existing = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    existing[docType] = pref;
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(existing));
  } catch {
    // ignore storage quota errors
  }
}
