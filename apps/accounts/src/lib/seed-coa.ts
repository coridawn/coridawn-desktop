import {
  seedCompanyMasters,
  type SeedMastersContext,
} from "@indisoftpro/db";

export type SeedCoaContext = SeedMastersContext;

export function seedDefaultChartOfAccounts(
  context: SeedCoaContext,
): Promise<void> {
  return seedCompanyMasters(context);
}
