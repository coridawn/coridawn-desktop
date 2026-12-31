import { formatMoney, toDecimal } from "./decimal";
import {
  computeStatementRowHash,
  normalizeStatementDate,
  type ParsedStatementLine,
} from "./statement-parsers";

/**
 * Sahamati Account Aggregator (AA) adapter contract.
 * NOTE: Live FIU/HIP credentials, consent artefact signing, and statutory data-retention
 * periods are marked UNRESOLVED pending legal/CA review in `docs/ca-signoff.md`.
 */
export type AaFiType = "DEPOSIT" | "TERM_DEPOSIT" | "RECURRING_DEPOSIT";

export type AaConsentStatus =
  "PENDING" | "ACTIVE" | "PAUSED" | "REVOKED" | "EXPIRED" | "REJECTED";

export interface AaConsentRequest {
  companyId: string;
  customerAaId: string; // e.g. user@aa-provider
  fiTypes: AaFiType[];
  dataFrom: string; // YYYY-MM-DD
  dataTo: string; // YYYY-MM-DD
  consentExpiry: string; // ISO timestamp
  purposeCode: string;
  fetchType: "ONETIME" | "PERIODIC";
}

export interface AaConsentHandle {
  consentHandle: string;
  consentId: string | null;
  status: AaConsentStatus;
  redirectUrl?: string;
  expiresAt: string;
}

export interface AaFetchRequest {
  companyId: string;
  consentId: string;
  dataFrom: string;
  dataTo: string;
  cursor?: string | null;
}

/** Normalized subset of ReBIT/Sahamati DEPOSIT transaction payload. */
export interface AaDepositTransaction {
  txnId: string;
  type: "CREDIT" | "DEBIT";
  mode?: string; // UPI | NEFT | RTGS | IMPS | CHEQUE | ATM | OTHER
  amount: string;
  currentBalance?: string;
  transactionTimestamp: string;
  valueDate?: string;
  narration?: string;
  reference?: string;
}

export interface AaFetchResult {
  sessionId: string;
  accountMaskedNumber: string;
  ifsc?: string;
  transactions: AaDepositTransaction[];
  nextCursor: string | null;
  fetchedAt: string;
}

export interface SahamatiAaAdapter {
  readonly providerName: string;
  readonly isLiveEnabled: boolean;
  createConsent(request: AaConsentRequest): Promise<AaConsentHandle>;
  getConsentStatus(
    companyId: string,
    consentHandle: string,
  ): Promise<AaConsentHandle>;
  revokeConsent(
    companyId: string,
    consentId: string,
  ): Promise<{ revoked: boolean }>;
  fetchTransactions(request: AaFetchRequest): Promise<AaFetchResult>;
}

/**
 * Pure mapper converting a Sahamati/ReBIT DEPOSIT transaction into our canonical
 * `ParsedStatementLine` format for idempotent ingestion and draft matching.
 */
export function mapAaDepositTxnToStatementLine(
  txn: AaDepositTransaction,
): ParsedStatementLine {
  const txnDate =
    normalizeStatementDate(txn.valueDate ?? "") ??
    normalizeStatementDate(txn.transactionTimestamp) ??
    "1970-01-01";
  const amt = toDecimal(txn.amount).abs();
  const debit = txn.type === "DEBIT" ? formatMoney(amt) : "0.00";
  const credit = txn.type === "CREDIT" ? formatMoney(amt) : "0.00";
  const description = (txn.narration ?? txn.mode ?? "AA Transaction").trim();
  const reference = txn.reference ?? txn.txnId ?? null;
  const balance =
    txn.currentBalance !== undefined
      ? formatMoney(toDecimal(txn.currentBalance))
      : null;

  return {
    txnDate,
    description,
    reference,
    debit,
    credit,
    balance,
    rowHash: computeStatementRowHash(
      txnDate,
      debit,
      credit,
      reference,
      description,
      0,
    ),
    source: "aa",
  };
}
