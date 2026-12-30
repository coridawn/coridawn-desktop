import { formatPct as sharedFormatPct } from "../shared/decimal";

export {
  AppDecimal as BankDecimal,
  type AppDecimalValue as BankDecimalValue,
  ZERO,
  HUNDRED,
  toDecimal,
  padDecimal,
  formatMoney,
} from "../shared/decimal";

export function formatPct(
  value: Parameters<typeof sharedFormatPct>[0],
): string {
  return sharedFormatPct(value, 2);
}
