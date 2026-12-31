import { z } from "zod";
import { suggestHsnMatches } from "@coridawn/contracts";

export const missingMasterCandidateSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("unit"),
    name: z.string().min(1).max(60),
    symbol: z.string().min(1).max(20),
    uqc: z.string().length(3).nullable().optional(),
    decimalPlaces: z.number().int().min(0).max(4).optional(),
  }),
  z.object({
    kind: z.literal("stock_group"),
    name: z.string().min(1).max(80),
    parentName: z.string().min(1).max(80).nullable().optional(),
  }),
  z.object({
    kind: z.literal("stock_category"),
    name: z.string().min(1).max(80),
    parentName: z.string().min(1).max(80).nullable().optional(),
  }),
  z.object({
    kind: z.literal("godown"),
    name: z.string().min(1).max(80),
  }),
  z.object({
    kind: z.literal("account_group"),
    name: z.string().min(1).max(80),
    parentName: z.string().min(1).max(80),
    nature: z
      .enum(["asset", "liability", "equity", "income", "expense"])
      .optional(),
  }),
]);

export type MissingMasterCandidate = z.infer<
  typeof missingMasterCandidateSchema
>;

export const formAutofillRequestSchema = z.object({
  formType: z.enum(["item", "party", "account"]),
  values: z.record(z.string(), z.unknown()),
  manuallyEdited: z.array(z.string()).optional(),
  context: z
    .object({
      availableUnits: z
        .array(
          z.object({
            id: z.string(),
            name: z.string(),
            symbol: z.string().nullable().optional(),
            uqc: z.string().nullable().optional(),
          }),
        )
        .optional(),
      availableStockGroups: z
        .array(
          z.object({
            id: z.string(),
            name: z.string(),
            parentId: z.string().nullable().optional(),
          }),
        )
        .optional(),
      availableStockCategories: z
        .array(
          z.object({
            id: z.string(),
            name: z.string(),
            parentId: z.string().nullable().optional(),
          }),
        )
        .optional(),
      availableGodowns: z
        .array(
          z.object({
            id: z.string(),
            name: z.string(),
            allowDirectStock: z.boolean().optional(),
            isDefault: z.boolean().optional(),
          }),
        )
        .optional(),
      availableAccountGroups: z
        .array(
          z.object({
            id: z.string(),
            name: z.string(),
            nature: z.string(),
            normalBalance: z.string().nullable().optional(),
            isPartyGroup: z.boolean().optional(),
            path: z.string().optional(),
          }),
        )
        .optional(),
      side: z.enum(["debtor", "creditor"]).optional(),
    })
    .optional(),
});

export type FormAutofillRequest = z.infer<typeof formAutofillRequestSchema>;

export interface FormAutofillResponse {
  fields: Record<string, string | number | boolean | null>;
  missingMasters: MissingMasterCandidate[];
  tierUsed: "tier0" | "tier1_fast";
  confidence: number;
  reasoning: string;
}

const UQC_DISPLAY_MAP: Record<
  string,
  { name: string; symbol: string; decimalPlaces: number }
> = {
  PCS: { name: "Pieces", symbol: "Pcs", decimalPlaces: 0 },
  NOS: { name: "Numbers", symbol: "Nos", decimalPlaces: 0 },
  KGS: { name: "Kilograms", symbol: "Kg", decimalPlaces: 3 },
  GMS: { name: "Grams", symbol: "g", decimalPlaces: 2 },
  LTR: { name: "Litres", symbol: "Ltr", decimalPlaces: 3 },
  MTR: { name: "Metres", symbol: "Mtr", decimalPlaces: 2 },
  BOX: { name: "Box", symbol: "Box", decimalPlaces: 0 },
  SET: { name: "Sets", symbol: "Set", decimalPlaces: 0 },
  PKT: { name: "Packets", symbol: "Pkt", decimalPlaces: 0 },
  BTL: { name: "Bottles", symbol: "Btl", decimalPlaces: 0 },
  BAG: { name: "Bags", symbol: "Bag", decimalPlaces: 0 },
  DOZ: { name: "Dozens", symbol: "Doz", decimalPlaces: 0 },
  SQF: { name: "Square Feet", symbol: "SqFt", decimalPlaces: 2 },
};

function strVal(v: unknown): string {
  return typeof v === "string" ? v.trim() : "";
}

const ITEM_CATEGORY_KEYWORDS: ReadonlyArray<[RegExp, string]> = [
  [/\b(laptop|macbook|notebook|ultrabook|chromebook)\b/i, "Laptops"],
  [/\b(desktop|workstation|imac|all-in-one pc)\b/i, "Desktops"],
  [/\b(server|rackmount|nas)\b/i, "Servers & Storage"],
  [/\b(monitor|display|screen)\b/i, "Monitors & Displays"],
  [/\b(printer|scanner|copier|multifunction)\b/i, "Printers & Scanners"],
  [/\b(keyboard|mouse|trackpad|webcam)\b/i, "Computer Peripherals"],
  [
    /\b(ssd|hdd|hard drive|pendrive|flash drive|memory card|ram)\b/i,
    "Storage & Memory",
  ],
  [/\b(router|switch|modem|access point|ethernet)\b/i, "Networking Gear"],
  [/\b(phone|smartphone|iphone|mobile|handset)\b/i, "Mobile Phones"],
  [/\b(tablet|ipad)\b/i, "Tablets"],
  [/\b(bearing|ball bearing|roller bearing)\b/i, "Bearings"],
  [/\b(cable|wire|cord|hdmi|usb-c)\b/i, "Cables & Wires"],
  [/\b(chair|desk|table|cabinet|shelf|rack)\b/i, "Furniture"],
  [
    /\b(oil|ghee|butter|milk|cream|flour|rice|sugar|tea|coffee)\b/i,
    "Food & Groceries",
  ],
  [
    /\b(paper|notebook|pen|pencil|stationery|toner|cartridge)\b/i,
    "Stationery & Supplies",
  ],
  [/\b(medicine|tablet|capsule|syrup|sanitizer|mask)\b/i, "Medical & Pharma"],
  [
    /\b(paint|primer|varnish|cement|steel|pipe|bolt|nut|screw)\b/i,
    "Hardware & Materials",
  ],
];

function inferStockCategoryName(
  title: string,
  hsnDescription?: string,
  hsnCategory?: string,
): string | null {
  for (const [pattern, catLabel] of ITEM_CATEGORY_KEYWORDS) {
    if (pattern.test(title)) {
      return catLabel;
    }
  }
  if (hsnDescription) {
    const firstClause = hsnDescription.split(/[;,(]/)[0]?.trim() ?? "";
    if (
      firstClause.length >= 3 &&
      firstClause.length <= 42 &&
      firstClause.toLowerCase() !== (hsnCategory ?? "").toLowerCase()
    ) {
      return firstClause.charAt(0).toUpperCase() + firstClause.slice(1);
    }
  }
  return null;
}

function isFieldEmpty(v: unknown): boolean {
  if (v === null || v === undefined) return true;
  if (typeof v === "string") return v.trim() === "";
  return false;
}

/**
 * Filter AI candidate patches so user-edited fields and already-populated fields
 * are NEVER overwritten by autofill.
 */
export function filterEmptyAndUnlockedFields(
  proposed: Record<string, string | number | boolean | null>,
  currentValues: Record<string, unknown>,
  manuallyEdited: Set<string>,
  currentlyAiControlled: Set<string> = new Set(),
): Record<string, string | number | boolean | null> {
  const out: Record<string, string | number | boolean | null> = {};
  for (const [key, val] of Object.entries(proposed)) {
    if (val === undefined || val === null || val === "") continue;
    if (manuallyEdited.has(key)) continue;
    if (!isFieldEmpty(currentValues[key]) && !currentlyAiControlled.has(key)) {
      continue;
    }
    out[key] = val;
  }
  return out;
}

function findBestAccountGroup(
  groups: NonNullable<
    NonNullable<FormAutofillRequest["context"]>["availableAccountGroups"]
  >,
  preferredNames: string[],
  fallbackNature?: string,
) {
  for (const target of preferredNames) {
    const tLower = target.toLowerCase();
    const exact = groups.find((g) => g.name.toLowerCase() === tLower);
    if (exact) return exact;
    const partial = groups.find((g) => g.name.toLowerCase().includes(tLower));
    if (partial) return partial;
  }
  if (fallbackNature) {
    return (
      groups.find(
        (g) => g.nature.toLowerCase() === fallbackNature.toLowerCase(),
      ) ?? null
    );
  }
  return null;
}

/**
 * Tier 0 (<2ms) deterministic form autopilot using Indian accounting rules,
 * CBIC HSN/SAC directory, PAN constitution mapping, TDS sections, and CoA groups.
 */
export function autofillFormDeterministic(
  req: FormAutofillRequest,
): FormAutofillResponse {
  const manuallyEdited = new Set(req.manuallyEdited ?? []);
  const values = req.values;
  const proposed: Record<string, string | number | boolean | null> = {};
  const missingMasters: MissingMasterCandidate[] = [];
  const reasons: string[] = [];
  let confidence = 0;

  if (req.formType === "item") {
    const name = strVal(values.name);
    const description = strVal(values.description);
    if (name.length >= 3) {
      const hsnHits = suggestHsnMatches({
        title: name,
        description: description || undefined,
        limit: 2,
      });
      const top = hsnHits[0];
      if (top && top.confidence >= 0.55) {
        proposed.hsnSac = top.code;
        proposed.gstRate = String(Number(top.gstRate));
        proposed.gstSupplyType = top.isService ? "services" : "goods";
        proposed.itemType = top.isService ? "service" : "stock";
        proposed.taxability =
          Number(top.gstRate) === 0 ? "nil_rated" : "taxable";
        confidence = Math.max(confidence, top.confidence);
        reasons.push(top.reason);

        // Resolve matching unit from tenant units or propose missing unit
        const targetUqc = top.unit?.toUpperCase() || null;
        if (targetUqc && !top.isService) {
          const units = req.context?.availableUnits ?? [];
          const matchedUnit = units.find(
            (u) =>
              (u.uqc ?? "").toUpperCase() === targetUqc ||
              (u.symbol ?? "").toUpperCase() ===
                (UQC_DISPLAY_MAP[targetUqc]?.symbol ?? "").toUpperCase() ||
              u.name.toUpperCase() ===
                (UQC_DISPLAY_MAP[targetUqc]?.name ?? "").toUpperCase(),
          );
          if (matchedUnit) {
            proposed.unitId = matchedUnit.id;
          } else {
            const spec = UQC_DISPLAY_MAP[targetUqc] ?? {
              name: targetUqc,
              symbol: targetUqc,
              decimalPlaces: 0,
            };
            missingMasters.push({
              kind: "unit",
              name: spec.name,
              symbol: spec.symbol,
              uqc: targetUqc,
              decimalPlaces: spec.decimalPlaces,
            });
          }
        }

        // Resolve matching stock group from CBIC category or propose hierarchy
        const groups = req.context?.availableStockGroups ?? [];
        const categoryWords = top.category
          .toLowerCase()
          .split(/[&,/\s]+/)
          .filter((w) => w.length >= 4);
        const matchedGroup = groups.find((g) => {
          const gLower = g.name.toLowerCase();
          return (
            gLower === top.category.toLowerCase() ||
            categoryWords.some((w) => gLower.includes(w))
          );
        });
        if (matchedGroup) {
          proposed.stockGroupId = matchedGroup.id;
        } else if (
          top.category &&
          top.category !== "Custom" &&
          !top.isService
        ) {
          missingMasters.push({
            kind: "stock_group",
            name: top.category,
            parentName: null,
          });
        }
      }

      // Heuristic unit hints from item name (e.g. "500ml", "5kg", "Box", "Pack")
      if (!proposed.unitId && missingMasters.every((m) => m.kind !== "unit")) {
        const nameLower = name.toLowerCase();
        const inferredUqc = /\b(\d+\s*(kg|kilogram|gms|g))\b/.test(nameLower)
          ? "KGS"
          : /\b(\d+\s*(ltr|litre|liter|ml))\b/.test(nameLower)
            ? "LTR"
            : /\b(service|consulting|retainer|subscription|audit|software)\b/.test(
                  nameLower,
                )
              ? null
              : "PCS";
        if (inferredUqc) {
          const units = req.context?.availableUnits ?? [];
          const hit = units.find(
            (u) =>
              (u.uqc ?? "").toUpperCase() === inferredUqc ||
              (u.symbol ?? "").toLowerCase() ===
                (UQC_DISPLAY_MAP[inferredUqc]?.symbol ?? "").toLowerCase(),
          );
          if (hit) proposed.unitId = hit.id;
        }
      }

      // Match stockCategoryId against available categories, or queue missing stock_category on save
      if (proposed.itemType !== "service") {
        const categories = req.context?.availableStockCategories ?? [];
        const inferredCatName = inferStockCategoryName(
          name,
          top?.description,
          top?.category,
        );
        const nameTokens = name
          .toLowerCase()
          .split(/[^a-z0-9]+/)
          .filter((w) => w.length >= 4);
        const catWords = (inferredCatName ?? top?.category ?? "")
          .toLowerCase()
          .split(/[&,/\s]+/)
          .filter((w) => w.length >= 4);
        const matchedCat = categories.find((c) => {
          const cLower = c.name.toLowerCase();
          return (
            (inferredCatName && cLower === inferredCatName.toLowerCase()) ||
            nameTokens.some((w) => cLower.includes(w)) ||
            catWords.some((w) => cLower.includes(w))
          );
        });
        if (matchedCat) {
          proposed.stockCategoryId = matchedCat.id;
          reasons.push(`Category matched "${matchedCat.name}"`);
        } else if (inferredCatName) {
          missingMasters.push({
            kind: "stock_category",
            name: inferredCatName,
            parentName: null,
          });
        }
      }

      // Suggest defaultGodownId for physical stock items when unambiguous
      const godowns = (req.context?.availableGodowns ?? []).filter(
        (g) => g.allowDirectStock !== false,
      );
      if (
        godowns.length > 0 &&
        proposed.itemType !== "service" &&
        !proposed.defaultGodownId
      ) {
        const nameLower = name.toLowerCase();
        const namedHit = godowns.find((g) =>
          g.name
            .toLowerCase()
            .split(/\s+/)
            .some((tok) => tok.length >= 4 && nameLower.includes(tok)),
        );
        const defaultHit =
          namedHit ??
          godowns.find((g) => g.isDefault) ??
          (godowns.length === 1 ? godowns[0] : undefined);
        if (defaultHit) {
          proposed.defaultGodownId = defaultHit.id;
        }
      }
    }
  } else if (req.formType === "party") {
    const name = strVal(values.name);
    const gstin = strVal(values.gstin).toUpperCase();
    const pan =
      strVal(values.pan).toUpperCase() ||
      (gstin.length >= 12 ? gstin.slice(2, 12) : "");

    if (pan.length === 10) {
      const entityChar = pan[3];
      if (entityChar === "P" || entityChar === "H") {
        proposed.entityStatus = "individual_huf";
        reasons.push("Individual/HUF entity inferred from PAN 4th character");
      } else if (entityChar) {
        proposed.entityStatus = "company_firm_other";
        reasons.push("Company/Firm entity inferred from PAN 4th character");
      }
      confidence = Math.max(confidence, 0.88);
    }

    if (gstin.length === 15) {
      proposed.stateCode = gstin.slice(0, 2);
      proposed.pan = gstin.slice(2, 12);
      proposed.gstRegistrationType = "regular";
      confidence = Math.max(confidence, 0.92);
    }

    if (name.length >= 3) {
      const lower = name.toLowerCase();
      const side = req.context?.side;
      if (
        side === "creditor" ||
        /\b(logistics|transport|freight|cargo|couriers|carriers|builders|contractors|fabrication)\b/.test(
          lower,
        )
      ) {
        if (
          /\b(logistics|transport|freight|cargo|couriers|carriers|contractors|printing|catering|cleaning|security)\b/.test(
            lower,
          )
        ) {
          proposed.defaultTdsSection = "194C";
          confidence = Math.max(confidence, 0.8);
          reasons.push("194C contractor TDS suggested");
        } else if (
          /\b(consultancy|consulting|advisory|tech|software|solutions|architects|legal|design|audit|chartered)\b/.test(
            lower,
          )
        ) {
          proposed.defaultTdsSection = "194J";
          confidence = Math.max(confidence, 0.82);
          reasons.push("194J professional/technical TDS suggested");
        } else if (
          /\b(properties|rentals|realty|leasing|warehouse)\b/.test(lower)
        ) {
          proposed.defaultTdsSection = "194I";
          confidence = Math.max(confidence, 0.78);
          reasons.push("194I rent TDS suggested");
        } else if (
          /\b(brokers|agency|agents|marketing|commission)\b/.test(lower)
        ) {
          proposed.defaultTdsSection = "194H";
          confidence = Math.max(confidence, 0.78);
          reasons.push("194H commission/brokerage TDS suggested");
        }
      }
      if (
        side === "debtor" ||
        /\b(traders|enterprises|motors|mart|stores)\b/.test(lower)
      ) {
        proposed.creditPeriodDays = 30;
        confidence = Math.max(confidence, 0.65);
      }
    }
  } else if (req.formType === "account") {
    const name = strVal(values.name);
    const groups = req.context?.availableAccountGroups ?? [];
    if (name.length >= 3 && groups.length > 0) {
      const lower = name.toLowerCase();
      let preferred: string[] = [];
      let nature: "asset" | "liability" | "equity" | "income" | "expense" =
        "expense";
      let schedHead = "Other Expenses";

      if (
        /\b(bank|hdfc|icici|sbi|axis|kotak|yes bank|current a\/c|od a\/c|cc a\/c)\b/.test(
          lower,
        )
      ) {
        preferred = ["Bank Accounts", "Bank OD Accounts", "Current Assets"];
        nature = "asset";
        schedHead = "Cash and Cash Equivalents";
        confidence = 0.9;
      } else if (/\b(cash|petty cash|till|register)\b/.test(lower)) {
        preferred = ["Cash-in-Hand", "Cash-in-hand", "Current Assets"];
        nature = "asset";
        schedHead = "Cash and Cash Equivalents";
        confidence = 0.9;
      } else if (
        /\b(cgst|sgst|igst|gst|tds|tcs|pf|esic|pt|professional tax|duties)\b/.test(
          lower,
        )
      ) {
        preferred = ["Duties & Taxes", "Current Liabilities"];
        nature = "liability";
        schedHead = "Other Current Liabilities";
        confidence = 0.88;
      } else if (
        /\b(sales|revenue|service income|consultancy fees|commission received|interest received)\b/.test(
          lower,
        )
      ) {
        preferred =
          /\b(interest|dividend|scrap|discount received|other income)\b/.test(
            lower,
          )
            ? ["Indirect Incomes", "Direct Incomes"]
            : ["Sales Accounts", "Direct Incomes"];
        nature = "income";
        schedHead = "Revenue from Operations";
        confidence = 0.86;
      } else if (
        /\b(purchase|freight inward|carriage inward|raw material|job work|wages|power|factory)\b/.test(
          lower,
        )
      ) {
        preferred = ["Purchase Accounts", "Direct Expenses"];
        nature = "expense";
        schedHead = "Cost of Materials Consumed";
        confidence = 0.84;
      } else if (
        /\b(rent|salary|staff|welfare|travel|conveyance|internet|software|saas|aws|telephone|electricity|audit|marketing|advertising|insurance|repair|maintenance|stationery|courier)\b/.test(
          lower,
        )
      ) {
        preferred = ["Indirect Expenses", "Administrative Expenses"];
        nature = "expense";
        schedHead = "Other Expenses";
        confidence = 0.85;
      } else if (
        /\b(laptop|computer|furniture|machinery|vehicle|equipment|building|land|server|printer)\b/.test(
          lower,
        )
      ) {
        preferred = ["Fixed Assets", "Property, Plant and Equipment"];
        nature = "asset";
        schedHead = "Property, Plant & Equipment";
        confidence = 0.86;
      } else if (
        /\b(prepaid|deposit|advance|receivable|security deposit)\b/.test(lower)
      ) {
        preferred = [
          "Deposits (Asset)",
          "Loans & Advances (Asset)",
          "Current Assets",
        ];
        nature = "asset";
        schedHead = "Other Current Assets";
        confidence = 0.78;
      } else if (
        /\b(loan|term loan|em[iy]|mortgage|unsecured loan)\b/.test(lower)
      ) {
        preferred = ["Loans (Liability)", "Secured Loans", "Unsecured Loans"];
        nature = "liability";
        schedHead = "Borrowings";
        confidence = 0.82;
      }

      if (preferred.length > 0) {
        const hit = findBestAccountGroup(groups, preferred, nature);
        if (hit) {
          proposed.groupId = hit.id;
          proposed.openingBalanceType =
            hit.normalBalance === "Cr" ||
            hit.nature === "liability" ||
            hit.nature === "income" ||
            hit.nature === "equity"
              ? "Cr"
              : "Dr";
          proposed.scheduleIiiHead = schedHead;
          reasons.push(`Mapped "${name}" to ${hit.name}`);
        }
      }
    }
  }

  return {
    fields: filterEmptyAndUnlockedFields(proposed, values, manuallyEdited),
    missingMasters,
    tierUsed: "tier0",
    confidence: Number(confidence.toFixed(2)),
    reasoning: reasons.join("; ") || "No deterministic match",
  };
}
