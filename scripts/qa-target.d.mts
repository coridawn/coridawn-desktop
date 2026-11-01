export const ROOT: string;
export const QA_ENV_FILE: string;
export const DEFAULT_QA_PORT: string;
export const QA_DATABASE: string;

export interface QaSettings {
  checkoutId: string;
  password: string;
  sessionSecret: string | null;
  port: string;
  databaseUrl: string;
}

export function qaCheckoutId(root?: string): string;
export function readQaSettings(): QaSettings | null;
export function isQaDatabaseUrl(url: string): boolean;
export function assertQaDatabaseUrl(url: string): void;
export function applyQaTestTarget(
  env?: NodeJS.ProcessEnv,
): "explicit" | "qa" | "none";
