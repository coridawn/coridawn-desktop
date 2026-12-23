export type DemoWorkspaceKey =
  | "fmcg_distributor"
  | "manufacturing_sme"
  | "services_agency";

export type DemoSemanticTone = "primary" | "info" | "success" | "warning";

export interface DemoWorkspaceItem {
  key: DemoWorkspaceKey;
  slug: string;
  companyId: string;
  legalName: string;
  shortName: string;
  monogram: string;
  stateName: string;
  stateCode: string;
  archetypeLabel: string;
  headlineMetric: string;
  highlights: ReadonlyArray<string>;
  tone: DemoSemanticTone;
  shortcutDigit: "1" | "2" | "3";
  isActive?: boolean;
  unreadDraftCount: number;
}

export interface DemoSandboxSession {
  sessionId: string;
  token: string;
  userId: string;
  email: string;
  activeCompanyId: string;
  activeWorkspaceKey: DemoWorkspaceKey;
  availableCompanyIds: ReadonlyArray<string>;
  isSandbox: true;
  createdAtIso: string;
  expiresAtIso: string;
  nextResetAtIso: string;
}

export interface DemoCookieConfig {
  name: string;
  value: string;
  httpOnly: true;
  sameSite: "lax";
  secure: boolean;
  path: "/";
  maxAgeSeconds: number;
}

export interface QstashResetRequest {
  signatureHeader: string | null;
  rawBody: string;
  currentSigningKey: string | null;
  force?: boolean;
  now?: Date;
}

export interface QstashResetResult {
  ok: boolean;
  skipped: boolean;
  reason?: string;
  resetAtIso: string;
  nextResetAtIso: string;
  companiesReset: number;
}
