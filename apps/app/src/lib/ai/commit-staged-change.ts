import { revalidatePath } from "next/cache";
import Decimal from "decimal.js";
import type { StagedWorkspaceEntityType } from "@coridawn/ai";
import {
  createAiExecutor,
  validateStagedProposal,
} from "@coridawn/services/ai";
import { reclassifyVoucherLineAnalysis } from "@coridawn/services/cpc";
import { createStockMasters } from "@coridawn/services/stock";
import { saveStockGroupAction } from "@/app/(shell)/items/actions";
import { createPartyAction } from "@/app/(shell)/parties/actions";
import { quickCreateItemAction } from "@/app/(shell)/vouchers/actions";
import { attempt, writeGate } from "@/lib/tenant-gate";

export interface CommitStagedChangeResult {
  entityId: string;
  entityName: string;
  href: string;
  isDraft: boolean;
  verificationText: string;
}

/**
 * Validates accounting invariants and commits a staged proposal to production
 * Coridawn tables via existing kernel/master/CPC services.
 */
export async function commitStagedWorkspaceProposal(input: {
  entityType: StagedWorkspaceEntityType;
  fields: Record<string, unknown>;
}): Promise<
  { ok: true; data: CommitStagedChangeResult } | { ok: false; error: string }
> {
  const fields = input.fields ?? {};

  if (input.entityType === "stock_item") {
    const gate = await writeGate("master:write");
    if (!gate.ok) return { ok: false, error: gate.error };

    const validation = validateStagedProposal("stock_item", fields, {
      companyId: gate.tenant.companyId,
      companyStateCode: gate.tenant.stateCode,
    });
    if (!validation.valid) {
      return { ok: false, error: validation.hardErrors.join(" ") };
    }

    const name = String(fields.name ?? "").trim();
    const itemType = fields.itemType === "service" ? "service" : "stock";
    const hsnSac = String(fields.hsnSac ?? "").trim();
    const gstRate = String(fields.gstRate ?? "18").trim();
    const baseUnit = String(
      fields.unitSymbol ?? (itemType === "service" ? "Hrs" : "Nos"),
    ).trim();
    const sellingPrice = String(fields.sellingPrice ?? "").trim();
    const standardCost = String(fields.buyingPrice ?? "").trim();
    const description = String(fields.description ?? "").trim();
    const sku = String(fields.sku ?? "").trim();
    const openingQuantity = String(fields.openingQuantity ?? "").trim();
    const openingRate = String(fields.openingRate ?? standardCost).trim();
    const stockGroupName = String(fields.stockGroupName ?? "").trim();

    let stockGroupId: string | null = null;
    if (stockGroupName) {
      const groupLookup = await attempt(gate, "lookup stock group", (scope) =>
        createStockMasters().listStockGroups(scope),
      );
      if (groupLookup.ok) {
        stockGroupId =
          groupLookup.data.find(
            (g) => g.name.toLowerCase() === stockGroupName.toLowerCase(),
          )?.id ?? null;
      }
    }

    const openQtyDec = openingQuantity
      ? new Decimal(openingQuantity)
      : new Decimal(0);

    const res = await quickCreateItemAction({
      name,
      sku: sku || undefined,
      description: description || undefined,
      itemType,
      stockGroupId,
      hsnSac: hsnSac || undefined,
      gstRate,
      baseUnit,
      sellingPrice: sellingPrice || undefined,
      standardCost: standardCost || openingRate || undefined,
      openingQuantity:
        itemType === "stock" && openQtyDec.gt(0)
          ? openQtyDec.toString()
          : undefined,
      openingBalances:
        itemType === "stock" && openQtyDec.gt(0)
          ? [
              {
                godownId: null,
                quantity: openQtyDec.toString(),
                rate: openingRate || sellingPrice || "0.00",
              },
            ]
          : undefined,
      source: "ai_copilot",
    });
    if (!res.ok) return { ok: false, error: res.error };

    revalidatePath("/", "layout");
    revalidatePath("/items");
    const openSuffix =
      itemType === "stock" && openQtyDec.gt(0)
        ? `, Opening ${openQtyDec.toString()} ${baseUnit}`
        : "";
    return {
      ok: true,
      data: {
        entityId: res.data.id,
        entityName: res.data.name,
        href: `/items/${res.data.id}`,
        isDraft: false,
        verificationText: `Saved "${res.data.name}" (${res.data.itemType === "service" ? "Service" : "Stock item"}, GST ${res.data.gstRate ?? gstRate}%${openSuffix}) to your catalog.`,
      },
    };
  }

  if (input.entityType === "stock_group") {
    const gate = await writeGate("master:write");
    if (!gate.ok) return { ok: false, error: gate.error };

    const validation = validateStagedProposal("stock_group", fields, {
      companyId: gate.tenant.companyId,
      companyStateCode: gate.tenant.stateCode,
    });
    if (!validation.valid) {
      return { ok: false, error: validation.hardErrors.join(" ") };
    }

    const name = String(fields.name ?? "").trim();
    const parentName = String(fields.parentName ?? "").trim();
    const shouldQuantitiesBeAdded = fields.shouldQuantitiesBeAdded !== false;
    const defaultHsnSac = String(fields.defaultHsnSac ?? "").trim() || null;
    const defaultGstRate = String(fields.defaultGstRate ?? "").trim() || null;

    let parentId: string | null = null;
    if (parentName) {
      const lookup = await attempt(gate, "lookup parent stock group", (scope) =>
        createStockMasters().listStockGroups(scope),
      );
      if (lookup.ok) {
        parentId =
          lookup.data.find(
            (g) => g.name.toLowerCase() === parentName.toLowerCase(),
          )?.id ?? null;
      }
    }

    const res = await saveStockGroupAction({
      name,
      parentId,
      shouldQuantitiesBeAdded,
      defaultHsnSac,
      defaultGstTaxability: defaultGstRate ? "taxable" : null,
      defaultGstRate,
    });
    if (!res.ok) return { ok: false, error: res.error };

    revalidatePath("/", "layout");
    revalidatePath("/inventory/groups");
    return {
      ok: true,
      data: {
        entityId: res.data.id,
        entityName: res.data.name,
        href: "/inventory/groups",
        isDraft: false,
        verificationText: `Saved stock group "${res.data.name}" to Inventory Masters.`,
      },
    };
  }

  if (input.entityType === "party") {
    const gate = await writeGate("master:write");
    if (!gate.ok) return { ok: false, error: gate.error };

    const validation = validateStagedProposal("party", fields, {
      companyId: gate.tenant.companyId,
      companyStateCode: gate.tenant.stateCode,
    });
    if (!validation.valid) {
      return { ok: false, error: validation.hardErrors.join(" ") };
    }

    const name = String(fields.name ?? "").trim();
    const role = String(fields.role ?? "customer");
    const side = role === "supplier" ? "creditor" : "debtor";
    const gstin =
      String(fields.gstin ?? "")
        .trim()
        .toUpperCase() || null;
    const stateCode = String(fields.stateCode ?? "").trim() || null;
    const phone = String(fields.phone ?? "").trim() || null;
    const email = String(fields.email ?? "").trim() || null;

    const res = await createPartyAction(side, {
      name,
      gstin,
      stateCode,
      phone,
      email,
    });
    if (!res.ok) return { ok: false, error: res.error };

    revalidatePath("/", "layout");
    revalidatePath("/parties");
    return {
      ok: true,
      data: {
        entityId: res.data.accountId,
        entityName: res.data.name,
        href: "/parties",
        isDraft: false,
        verificationText: `Saved ${side === "creditor" ? "supplier" : "customer"} "${res.data.name}" to Parties.`,
      },
    };
  }

  if (input.entityType === "ledger_allocation") {
    const gate = await writeGate("voucher:draft");
    if (!gate.ok) return { ok: false, error: gate.error };

    const validation = validateStagedProposal("ledger_allocation", fields, {
      companyId: gate.tenant.companyId,
      companyStateCode: gate.tenant.stateCode,
    });
    if (!validation.valid) {
      return { ok: false, error: validation.hardErrors.join(" ") };
    }

    const voucherLineId = String(fields.voucherLineId ?? "").trim();
    const profitCentreId =
      typeof fields.profitCentreId === "string" && fields.profitCentreId.trim()
        ? fields.profitCentreId.trim()
        : null;
    const reason =
      String(fields.reason ?? "").trim() || "AI Copilot allocation review";
    const rawAllocs = Array.isArray(fields.allocations)
      ? (fields.allocations as Array<Record<string, unknown>>)
      : [];

    const allocRes = await attempt(
      gate,
      "apply cost/profit centre allocation",
      (scope) =>
        reclassifyVoucherLineAnalysis(scope, {
          voucherLineId,
          reason,
          profitCentreId,
          allocations: rawAllocs.map((a) => ({
            costCentreId: String(a.costCentreId ?? ""),
            percent: a.percent ? String(a.percent) : null,
            amount: a.amount ? String(a.amount) : null,
            shareBasis: a.percent ? "percent" : "amount",
          })),
        }),
    );
    if (!allocRes.ok) return { ok: false, error: allocRes.error };

    revalidatePath("/", "layout");
    revalidatePath("/reports/needs-allocation");
    const ledgerLabel = String(fields.ledgerName ?? "Ledger line").trim();
    return {
      ok: true,
      data: {
        entityId: allocRes.data.voucherLineId,
        entityName: ledgerLabel,
        href: `/vouchers/${allocRes.data.voucherId}`,
        isDraft: false,
        verificationText: `Allocated "${ledgerLabel}" across Cost/Profit Centres.`,
      },
    };
  }

  // draft_invoice — routed strictly through kernel/service draft engine; never auto-posts
  const gate = await writeGate("voucher:draft");
  if (!gate.ok) return { ok: false, error: gate.error };

  const validation = validateStagedProposal("draft_invoice", fields, {
    companyId: gate.tenant.companyId,
    companyStateCode: gate.tenant.stateCode,
  });
  if (!validation.valid) {
    return { ok: false, error: validation.hardErrors.join(" ") };
  }

  const draftRes = await attempt(
    gate,
    "prepare draft voucher",
    async (scope) => {
      const qty = new Decimal(String(fields.quantity ?? "1") || "1").toString();
      const rate = new Decimal(String(fields.rate ?? "0") || "0").toFixed(2);
      const res = await createAiExecutor().run(scope, {
        tool: "draft_entry",
        input: {
          kind: fields.kind === "purchase" ? "purchase" : "sale",
          party: String(fields.partyName ?? "").trim(),
          item: String(fields.itemName ?? "").trim(),
          quantity: qty,
          rate,
          date: String(fields.date ?? "").trim() || undefined,
        },
      });
      if (res.refusal || !res.draft) {
        throw new Error(
          res.refusal ??
            "Party or item must exist before creating a draft voucher. Create them first or check their exact spelling.",
        );
      }
      return res.draft;
    },
  );

  if (!draftRes.ok) return { ok: false, error: draftRes.error };

  revalidatePath("/", "layout");
  revalidatePath("/vouchers");
  const partyLabel = String(fields.partyName ?? "party").trim() || "Draft";
  return {
    ok: true,
    data: {
      entityId: draftRes.data.voucherId,
      entityName: partyLabel,
      href: `/vouchers/${draftRes.data.voucherId}`,
      isDraft: true,
      verificationText: `Saved draft ${fields.kind === "purchase" ? "purchase bill" : "sales invoice"} for "${partyLabel}" (Saved as Draft — nothing posted to your books yet).`,
    },
  };
}
