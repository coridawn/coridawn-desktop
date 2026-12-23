/**
 * Lane B — Smart Capture Hub & Paper-to-Books feature facade
 * Assigned IDs: P7-01, P7-02
 */
export {
  DEFAULT_ERP_ADAPTIVE_ACTIONS,
  GSTIN_FORMAT_RE,
  erpPersonaRoleSchema,
  rankAdaptiveActions,
  resolveBarcodeOrQr,
  validateGs1CheckDigit,
  validateGstinBasic,
  type ActionUsageStat,
  type AdaptiveActionDefinition,
  type BarcodePayload,
  type CaptureResolutionKind,
  type CaptureResolutionResult,
  type ErpPersonaRole,
  type GstQrPayload,
  type RankActionsInput,
  type RankedAdaptiveAction,
  type SkuPayload,
  type UpiQrPayload,
} from "@coridawn/ai";

export {
  buildPaperToBooksDraft,
  paperDocumentInputSchema,
  paperLineExtractionSchema,
  type CaAccountingBreakdown,
  type MasterDraftProposal,
  type PaperDocumentInput,
  type PaperLineExtraction,
  type PaperLineTaxBreakdown,
  type PaperMasterContext,
  type PaperToBooksDraft,
  type SupplyType,
  type VoucherJournalLine,
} from "@coridawn/ai";
