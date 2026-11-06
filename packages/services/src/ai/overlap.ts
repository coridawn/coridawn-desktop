import Decimal from "decimal.js";
import type { Money } from "@indisoftpro/contracts";
import { createPartyService } from "../parties/index";
import type { AiCompany } from "./companies";

const parties = createPartyService();

export type SharedParty = {
  /** Normalised GSTIN when there is one, otherwise the derived PAN. */
  key: string;
  kind: "gstin" | "pan" | "name";
  names: string[];
  companyIds: string[];
  companyNames: string[];
};

export type InterCompanyBalance = {
  /** The company that is owed the money. */
  owedTo: { companyId: string; name: string };
  /** The company that owes it. */
  owedBy: { companyId: string; name: string };
  amount: Money;
};

export type OverlapReport = {
  sharedParties: SharedParty[];
  interCompany: InterCompanyBalance[];
};

function panOf(gstin: string | null): string | null {
  return gstin && gstin.length >= 12 ? gstin.slice(2, 12) : null;
}

function normaliseGstin(value: string | null): string | null {
  const clean = value?.replace(/\s+/g, "").toUpperCase() ?? "";
  return clean.length === 15 ? clean : null;
}

/**
 * Parties that appear in more than one of the user's companies, and bills
 * between the user's own companies. Every company's parties are read inside
 * that company's own tenant transaction.
 */
export async function findOverlaps(
  userId: string,
  companies: AiCompany[],
  asOf?: string,
): Promise<OverlapReport> {
  const shared = new Map<string, SharedParty>();
  const interCompany: InterCompanyBalance[] = [];
  const byGstin = new Map(
    companies
      .map((company) => [normaliseGstin(company.gstin), company] as const)
      .filter((entry): entry is [string, AiCompany] => Boolean(entry[0])),
  );

  for (const company of companies) {
    const to = asOf ?? new Date().toISOString().slice(0, 10);
    const rows = await parties.listParties(
      {
        companyId: company.companyId,
        userId,
        period: { key: "custom", from: to, to },
      },
      asOf ? { asOf } : undefined,
    );
    for (const row of rows) {
      const gstin = normaliseGstin(row.gstin);
      const pan = panOf(gstin);
      const key =
        gstin ?? (pan ? `pan:${pan}` : `name:${row.name.toLowerCase().trim()}`);
      const kind = gstin ? "gstin" : pan ? "pan" : "name";
      const entry = shared.get(key);
      if (entry) {
        if (!entry.companyIds.includes(company.companyId)) {
          entry.companyIds.push(company.companyId);
          entry.companyNames.push(company.name);
        }
        if (!entry.names.includes(row.name)) entry.names.push(row.name);
      } else {
        shared.set(key, {
          key,
          kind,
          names: [row.name],
          companyIds: [company.companyId],
          companyNames: [company.name],
        });
      }

      const counterparty = gstin ? byGstin.get(gstin) : undefined;
      if (counterparty && counterparty.companyId !== company.companyId) {
        if (row.side === "debtor" && new Decimal(row.outstanding).gt(0)) {
          interCompany.push({
            owedTo: { companyId: company.companyId, name: company.name },
            owedBy: {
              companyId: counterparty.companyId,
              name: counterparty.name,
            },
            amount: row.outstanding,
          });
        } else if (
          row.side === "creditor" &&
          new Decimal(row.outstanding).gt(0)
        ) {
          interCompany.push({
            owedTo: {
              companyId: counterparty.companyId,
              name: counterparty.name,
            },
            owedBy: { companyId: company.companyId, name: company.name },
            amount: row.outstanding,
          });
        }
      }
    }
  }

  return {
    sharedParties: [...shared.values()].filter(
      (entry) => entry.companyIds.length > 1,
    ),
    interCompany,
  };
}
