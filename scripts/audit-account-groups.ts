import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { createSql } from "../packages/db/src/index.ts";

interface Finding {
  companyId: string;
  companyName: string;
  entityType: "account_group" | "account";
  entityId: string;
  entityName: string;
  findingKind:
    | "party_wrong_subtree"
    | "party_missing_type"
    | "ledger_invalid_group"
    | "group_nature_mismatch"
    | "group_missing_parent";
  currentValue: string;
  proposedFix: string;
  targetGroupId?: string;
  targetNature?: string;
  targetNormalBalance?: string | null;
  targetPartyType?: "debtor" | "creditor";
  targetParentId?: string;
}

function csvCell(value: string): string {
  const s = value ?? "";
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

async function main() {
  const apply = process.argv.includes("--apply");
  const outArgIdx = process.argv.indexOf("--out");
  const outPath =
    outArgIdx >= 0 && process.argv[outArgIdx + 1]
      ? resolve(process.argv[outArgIdx + 1]!)
      : resolve("docs/v10/audit-findings-dry-run.csv");

  const sql = createSql();
  const findings: Finding[] = [];

  try {
    const companies = (await sql`
      SELECT id::text, COALESCE(trade_name, legal_name) AS name
      FROM company
      ORDER BY created_at ASC
    `) as Array<{ id: string; name: string }>;

    for (const company of companies) {
      const groups = (await sql`
        SELECT id::text, name, parent_id::text, nature, normal_balance,
               is_predefined, is_primary, is_party_group, reserved_key, archived_at
        FROM account_group
        WHERE company_id = ${company.id}::uuid
      `) as Array<{
        id: string;
        name: string;
        parent_id: string | null;
        nature: string;
        normal_balance: string | null;
        is_predefined: boolean;
        is_primary: boolean;
        is_party_group: boolean;
        reserved_key: string | null;
        archived_at: Date | null;
      }>;

      const groupById = new Map(groups.map((g) => [g.id, g]));
      const debtorsRoot = groups.find((g) => g.reserved_key === "sundry_debtors");
      const creditorsRoot = groups.find(
        (g) => g.reserved_key === "sundry_creditors",
      );

      const getAncestors = (groupId: string): typeof groups => {
        const res: typeof groups = [];
        const seen = new Set<string>();
        let cur: (typeof groups)[number] | undefined = groupById.get(groupId);
        while (cur && !seen.has(cur.id)) {
          seen.add(cur.id);
          res.push(cur);
          cur = cur.parent_id ? groupById.get(cur.parent_id) : undefined;
        }
        return res;
      };

      // 1. Scan groups for nature inheritance mismatches or missing parent
      for (const g of groups) {
        if (g.parent_id) {
          const parent = groupById.get(g.parent_id);
          if (!parent) {
            findings.push({
              companyId: company.id,
              companyName: company.name,
              entityType: "account_group",
              entityId: g.id,
              entityName: g.name,
              findingKind: "group_missing_parent",
              currentValue: `parent_id=${g.parent_id} (missing)`,
              proposedFix: "Clear dangling parent_id or re-link to parent group",
            });
          } else {
            // Walk up to highest non-dangling ancestor to find authoritative nature
            const anc = getAncestors(g.id);
            const root = anc[anc.length - 1]!;
            if (g.nature !== parent.nature) {
              findings.push({
                companyId: company.id,
                companyName: company.name,
                entityType: "account_group",
                entityId: g.id,
                entityName: g.name,
                findingKind: "group_nature_mismatch",
                currentValue: `nature=${g.nature}, parent=${parent.name}(${parent.nature})`,
                proposedFix: `Set nature=${root.nature}, normal_balance=${root.normal_balance ?? "null"}`,
                targetNature: root.nature,
                targetNormalBalance: root.normal_balance,
              });
            }
          }
        }
      }

      // 2. Scan ledgers for missing/invalid group & party-vs-subtree mismatches
      const accounts = (await sql`
        SELECT id::text, name, code, account_group_id::text, is_party, party_type, is_archived
        FROM account
        WHERE company_id = ${company.id}::uuid
      `) as Array<{
        id: string;
        name: string;
        code: string | null;
        account_group_id: string | null;
        is_party: boolean;
        party_type: "debtor" | "creditor" | null;
        is_archived: boolean;
      }>;

      for (const a of accounts) {
        const grp = a.account_group_id
          ? groupById.get(a.account_group_id)
          : undefined;

        if (!grp) {
          findings.push({
            companyId: company.id,
            companyName: company.name,
            entityType: "account",
            entityId: a.id,
            entityName: a.name,
            findingKind: "ledger_invalid_group",
            currentValue: `account_group_id=${a.account_group_id ?? "NULL"}`,
            proposedFix:
              a.party_type === "debtor" && debtorsRoot
                ? `Assign to Sundry Debtors (${debtorsRoot.id})`
                : a.party_type === "creditor" && creditorsRoot
                  ? `Assign to Sundry Creditors (${creditorsRoot.id})`
                  : "Quarantine / manual review required",
            targetGroupId:
              a.party_type === "debtor"
                ? debtorsRoot?.id
                : a.party_type === "creditor"
                  ? creditorsRoot?.id
                  : undefined,
          });
          continue;
        }

        const anc = getAncestors(grp.id);
        const underDebtors = anc.some(
          (g) => g.reserved_key === "sundry_debtors",
        );
        const underCreditors = anc.some(
          (g) => g.reserved_key === "sundry_creditors",
        );

        if (a.party_type === "debtor" && !underDebtors) {
          findings.push({
            companyId: company.id,
            companyName: company.name,
            entityType: "account",
            entityId: a.id,
            entityName: a.name,
            findingKind: "party_wrong_subtree",
            currentValue: `party_type=debtor, group=${grp.name}(${grp.nature})`,
            proposedFix: debtorsRoot
              ? `Move ledger to Sundry Debtors (${debtorsRoot.id})`
              : "Sundry Debtors group missing",
            targetGroupId: debtorsRoot?.id,
          });
        } else if (a.party_type === "creditor" && !underCreditors) {
          findings.push({
            companyId: company.id,
            companyName: company.name,
            entityType: "account",
            entityId: a.id,
            entityName: a.name,
            findingKind: "party_wrong_subtree",
            currentValue: `party_type=creditor, group=${grp.name}(${grp.nature})`,
            proposedFix: creditorsRoot
              ? `Move ledger to Sundry Creditors (${creditorsRoot.id})`
              : "Sundry Creditors group missing",
            targetGroupId: creditorsRoot?.id,
          });
        } else if (
          a.is_party &&
          !a.party_type &&
          a.code !== "OWNER_CAP" &&
          (underDebtors || underCreditors)
        ) {
          const inferredSide = underDebtors ? "debtor" : "creditor";
          findings.push({
            companyId: company.id,
            companyName: company.name,
            entityType: "account",
            entityId: a.id,
            entityName: a.name,
            findingKind: "party_missing_type",
            currentValue: `is_party=true, party_type=NULL, group=${grp.name}`,
            proposedFix: `Set party_type=${inferredSide}`,
            targetPartyType: inferredSide,
          });
        }
      }
    }

    const header = [
      "company_id",
      "company_name",
      "entity_type",
      "entity_id",
      "entity_name",
      "finding_kind",
      "current_value",
      "proposed_fix",
      "mode",
    ];
    const csvLines = [
      header.join(","),
      ...findings.map((f) =>
        [
          f.companyId,
          f.companyName,
          f.entityType,
          f.entityId,
          f.entityName,
          f.findingKind,
          f.currentValue,
          f.proposedFix,
          apply ? "applied" : "dry_run",
        ]
          .map(csvCell)
          .join(","),
      ),
    ];
    const csvText = csvLines.join("\n") + "\n";

    mkdirSync(dirname(outPath), { recursive: true });
    writeFileSync(outPath, csvText, "utf8");

    if (apply && findings.length > 0) {
      await sql.begin(async (tx) => {
        for (const f of findings) {
          if (
            f.findingKind === "group_nature_mismatch" &&
            f.targetNature
          ) {
            await tx`
              UPDATE account_group
              SET nature = ${f.targetNature},
                  normal_balance = ${f.targetNormalBalance ?? null},
                  updated_at = NOW()
              WHERE id = ${f.entityId}::uuid AND company_id = ${f.companyId}::uuid
            `;
          } else if (
            (f.findingKind === "party_wrong_subtree" ||
              f.findingKind === "ledger_invalid_group") &&
            f.targetGroupId
          ) {
            await tx`
              UPDATE account
              SET account_group_id = ${f.targetGroupId}::uuid,
                  updated_at = NOW()
              WHERE id = ${f.entityId}::uuid AND company_id = ${f.companyId}::uuid
            `;
          } else if (
            f.findingKind === "party_missing_type" &&
            f.targetPartyType
          ) {
            await tx`
              UPDATE account
              SET party_type = ${f.targetPartyType},
                  updated_at = NOW()
              WHERE id = ${f.entityId}::uuid AND company_id = ${f.companyId}::uuid
            `;
          }
        }
      });
    }

    console.log(
      `Audit complete (${apply ? "APPLY" : "DRY-RUN"}): scanned ${companies.length} companies, found ${findings.length} issue(s). CSV -> ${outPath}`,
    );
    if (findings.length > 0) {
      console.log(csvText);
    }
  } finally {
    await sql.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
