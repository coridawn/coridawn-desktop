import type { IsoDate } from "../../../packages/contracts/src/index";

export type DemoSlug = "aranya-crafts" | "sharma-tiffin";
export type DemoCompanyTarget = "showcase" | "starter" | "all";
export type DemoCommand =
  "seed" | "rebuild" | "remove" | "verify" | "credentials" | "guide-check";

export interface DemoCliOptions {
  command: DemoCommand;
  company: DemoCompanyTarget;
  asOf: IsoDate;
  seed: number;
  scale: number;
  verifyOnly: boolean;
  allowRemote: boolean;
  confirm: string | null;
  json: boolean;
}

export interface FiscalWindow {
  name: string;
  startDate: IsoDate;
  endDate: IsoDate;
}

export interface DemoFyWindow {
  asOf: IsoDate;
  priorFy: FiscalWindow;
  currentFy: FiscalWindow;
  /** YYYY-MM keys of months in Current FY strictly before `asOf`'s month (or completed up to month-end). */
  closedCurrentFyMonths: string[];
  /** YYYY-MM key of `asOf`'s month in Current FY. */
  activeCurrentFyMonth: string;
}

export interface DemoCompanySpec {
  target: Exclude<DemoCompanyTarget, "all">;
  slug: DemoSlug;
  companyId: string;
  companyName: string;
  gstin: string | null;
  emailDomain: string;
  ownerEmail: string;
  ownerUserId: string;
}

export interface DemoPhaseTiming {
  name: string;
  durationMs: number;
  details?: string;
}

export interface DemoSeedSummary {
  slug: DemoSlug;
  companyId: string;
  companyName: string;
  asOf: IsoDate;
  seed: number;
  priorFy: string;
  currentFy: string;
  phases: DemoPhaseTiming[];
  totalDurationMs: number;
  counts: Record<string, number>;
}
