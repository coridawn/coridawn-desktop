import { seedCompanyMasters, type SeedMastersContext } from "@coridawn/db";

export type SeedCoaContext = SeedMastersContext;

export function seedDefaultChartOfAccounts(
  context: SeedCoaContext,
): Promise<void> {
  return seedCompanyMasters(context);
}
