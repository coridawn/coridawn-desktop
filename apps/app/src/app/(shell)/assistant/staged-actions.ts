"use server";

import { revalidatePath } from "next/cache";
import Decimal from "decimal.js";
import type { StagedWorkspaceEntityType } from "@indisoftpro/ai";
import { createAiExecutor } from "@indisoftpro/services/ai";
import { createStockMasters } from "@indisoftpro/services/stock";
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

export async function commitStagedWorkspaceChangeAction(input: {
  entityType: StagedWorkspaceEntityType;
  fields: Record<string, unknown>;
}): Promise<
  | { ok: true; data: CommitStagedChangeResult }
  | { ok: false; error: string }
> {
  const fields = input.fields ?? {};

  if (input.entityType === "stock_item") {
    const name = String(fields.name ?? "").trim();
    const itemType = fields.itemType === "service" ? "service" : "stock";
    const hsnSac = String(fields.hsnSac ?? "").trim();
    const gstRate = String(fields.gstRate ?? "18").trim();
    const baseUnit = String(
      fields.unitSymbol ?? (itemType === "service" ? "Hrs" : "Nos"),
    ).trim();
    const sellingPrice = String(fields.sellingPrice ?? "").trim();
    const standardCost = String(fields.buyingPrice ?? "").trim();

    const res = await quickCreateItemAction({
      name,
      itemType,
      hsnSac: hsnSac || undefined,
      gstRate,
      baseUnit,
      sellingPrice: sellingPrice || undefined,
      standardCost: standardCost || undefined,
    });
    if (!res.ok) return { ok: false, error: res.error };

    revalidatePath("/", "layout");
    revalidatePath("/items");
    return {
      ok: true,
      data: {
        entityId: res.data.id,
        entityName: res.data.name,
        href: `/items/${res.data.id}`,
        isDraft: false,
        verificationText: `Saved "${res.data.name}" (${res.data.itemType === "service" ? "Service" : "Stock item"}, GST ${res.data.gstRate ?? gstRate}%) to your catalog.`,
      },
    };
  }

  if (input.entityType === "stock_group") {
    const name = String(fields.name ?? "").trim();
    const parentName = String(fields.parentName ?? "").trim();
    const shouldQuantitiesBeAdded = fields.shouldQuantitiesBeAdded !== false;
    const defaultHsnSac = String(fields.defaultHsnSac ?? "").trim() || null;
    const defaultGstRate = String(fields.defaultGstRate ?? "").trim() || null;

    let parentId: string | null = null;
    if (parentName) {
      const gate = await writeGate("master:write");
      if (!gate.ok) return { ok: false, error: gate.error };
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
    const name = String(fields.name ?? "").trim();
    const role = String(fields.role ?? "customer");
    const side = role === "supplier" ? "creditor" : "debtor";
    const gstin = String(fields.gstin ?? "").trim().toUpperCase() || null;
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

  // draft_invoice — routed strictly through kernel/service draft engine; never auto-posts
  const gate = await writeGate("voucher:draft");
  if (!gate.ok) return { ok: false, error: gate.error };

  const draftRes = await attempt(gate, "prepare draft voucher", async (scope) => {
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
  });

  if (!draftRes.ok) return { ok: false, error: draftRes.error };

  revalidatePath("/", "layout");
  revalidatePath("/vouchers");
  const partyLabel = String(fields.partyName ?? "party").trim();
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
