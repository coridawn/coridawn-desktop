import Decimal from "decimal.js";
import { eq } from "drizzle-orm";
import type {
  CatalogWorkbookContext,
  CatalogWorkbookMode,
  MappableEntityType,
  TransformRowsResult,
} from "@indisoftpro/importers";
import { sortHierarchicalImportRows } from "@indisoftpro/importers";
import { GODOWN_TYPES, type GodownType, type ReportScope } from "@indisoftpro/contracts";
import { createSql, schema, withTenantTx } from "@indisoftpro/db";
import {
  createAccountGroup,
  createLedger,
  listAccountMasters,
  setLedgerOpeningBalance,
} from "@indisoftpro/services/accounts";
import {
  createCostCategory,
  createCostCentre,
  createProfitCentre,
  listCostCategories,
  listCostCentres,
  listProfitCentres,
} from "@indisoftpro/services/cpc";
import {
  DuplicateGuardError,
  type ImportRowResolutionChoice,
} from "@indisoftpro/services/duplicates";
import { createPartyService } from "@indisoftpro/services/parties";
import {
  createStockMasters,
  parseHierarchyPathSegments,
  syncOpeningStockByGodown,
  type StockCategoryRow,
  type StockGroupRow,
  type UnitRow,
} from "@indisoftpro/services/stock";

const dbSql = createSql();

export function parseImportBoolean(raw: string | undefined, fallback: boolean): boolean {
  const s = (raw ?? "").trim().toLowerCase();
  if (!s) return fallback;
  if (s === "yes" || s === "true" || s === "1" || s === "y") return true;
  if (s === "no" || s === "false" || s === "0" || s === "n") return false;
  return fallback;
}

export async function resolveOrCreateGroupPath(
  scope: ReportScope,
  stockMasters: ReturnType<typeof createStockMasters>,
  existingGroups: StockGroupRow[],
  rawPath: string | null | undefined,
): Promise<StockGroupRow | undefined> {
  const segments = parseHierarchyPathSegments(rawPath);
  if (segments.length === 0) return undefined;

  let parentId: string | null = null;
  let current: StockGroupRow | undefined;
  for (const seg of segments) {
    const segLower = seg.toLowerCase();
    let match = existingGroups.find(
      (g) =>
        g.name.trim().toLowerCase() === segLower &&
        ((g.parentId ?? null) === parentId || (segments.length === 1 && !parentId)),
    );
    if (!match && segLower !== "primary") {
      match = await stockMasters
        .createStockGroup(scope, { name: seg, parentId })
        .catch(() =>
          existingGroups.find(
            (g) =>
              g.name.trim().toLowerCase() === segLower &&
              (g.parentId ?? null) === parentId,
          ),
        );
      if (match) existingGroups.push(match);
    }
    if (!match) return current;
    current = match;
    parentId = match.id;
  }
  return current;
}

export async function resolveOrCreateCategoryPath(
  scope: ReportScope,
  stockMasters: ReturnType<typeof createStockMasters>,
  existingCategories: StockCategoryRow[],
  rawPath: string | null | undefined,
): Promise<StockCategoryRow | undefined> {
  const segments = parseHierarchyPathSegments(rawPath);
  if (segments.length === 0) return undefined;

  let parentId: string | null = null;
  let current: StockCategoryRow | undefined;
  for (const seg of segments) {
    const segLower = seg.toLowerCase();
    let match = existingCategories.find(
      (c) =>
        c.name.trim().toLowerCase() === segLower &&
        ((c.parentId ?? null) === parentId || (segments.length === 1 && !parentId)),
    );
    if (!match) {
      match = await stockMasters
        .createStockCategory(scope, { name: seg, parentId })
        .catch(() =>
          existingCategories.find(
            (c) =>
              c.name.trim().toLowerCase() === segLower &&
              (c.parentId ?? null) === parentId,
          ),
        );
      if (match) existingCategories.push(match);
    }
    if (!match) return current;
    current = match;
    parentId = match.id;
  }
  return current;
}

export function extractUnitConversionsFromImportRow(
  values: Record<string, string>,
  unitBySymbol: Map<string, UnitRow>,
  baseUnitId: string,
): Array<{ altUnitId: string; factor: string; sortOrder: number }> | undefined {
  const out: Array<{ altUnitId: string; factor: string; sortOrder: number }> = [];
  const pairs: ReadonlyArray<readonly [string, string]> = [
    ["altUnit1", "altFactor1"],
    ["altUnit2", "altFactor2"],
  ];
  for (let idx = 0; idx < pairs.length; idx += 1) {
    const [uKey, fKey] = pairs[idx]!;
    const rawSym = (values[uKey] ?? "").trim().toUpperCase();
    const rawFac = (values[fKey] ?? "").trim();
    if (!rawSym || !rawFac) continue;
    const altUnit = unitBySymbol.get(rawSym);
    if (!altUnit || altUnit.id === baseUnitId) continue;
    out.push({ altUnitId: altUnit.id, factor: rawFac, sortOrder: idx });
  }
  return out.length > 0 ? out : undefined;
}

export async function buildCatalogWorkbookContextForCompany(
  scope: ReportScope,
  companyName: string,
  options: { mode: CatalogWorkbookMode; populated: boolean },
): Promise<CatalogWorkbookContext> {
  const stockMasters = createStockMasters();
  const [groups, categories, units, godowns, costCentres, profitCentres] =
    await Promise.all([
      stockMasters.listStockGroups(scope),
      stockMasters.listStockCategories(scope),
      stockMasters.listUnits(scope),
      stockMasters.listGodowns(scope),
      listCostCentres(scope).catch(() => []),
      listProfitCentres(scope).catch(() => []),
    ]);

  const [existingItems, existingConvs] = options.populated
    ? await Promise.all([
        stockMasters.listItems(scope),
        stockMasters.listAllItemUnitConversions(scope),
      ])
    : [[], []];

  const groupPathById = new Map(groups.map((g) => [g.id, g.fullPath || g.name]));
  const catPathById = new Map(categories.map((c) => [c.id, c.fullPath || c.name]));
  const unitSymById = new Map(units.map((u) => [u.id, u.symbol || u.name]));
  const godownNameById = new Map(godowns.map((g) => [g.id, g.name]));
  const ccNameById = new Map(costCentres.map((c) => [c.id, c.name]));
  const pcNameById = new Map(profitCentres.map((p) => [p.id, p.name]));

  const convsByItem = new Map<string, typeof existingConvs>();
  for (const cv of existingConvs) {
    const list = convsByItem.get(cv.itemId) ?? [];
    list.push(cv);
    convsByItem.set(cv.itemId, list);
  }

  return {
    companyId: scope.companyId,
    companyName,
    mode: options.mode,
    populated: options.populated,
    stockGroups: groups
      .filter((g) => !g.isPrimary)
      .map((g) => ({
        name: g.name,
        parentName: g.parentName ?? null,
        fullPath: g.fullPath ?? g.name,
      })),
    stockCategories: categories.map((c) => ({
      name: c.name,
      parentName: c.parentName ?? null,
      fullPath: c.fullPath ?? c.name,
    })),
    units: units.map((u) => ({
      name: u.name,
      symbol: u.symbol || u.name,
      uqc: u.uqc,
      decimalPlaces: u.decimalPlaces,
      isSimple: u.isSimple,
    })),
    godowns: godowns.map((g) => ({
      name: g.name,
      parentName: g.parentName ?? null,
      godownType: g.godownType,
      allowDirectStock: g.allowDirectStock,
    })),
    costCentres: costCentres.map((c) => c.name),
    profitCentres: profitCentres.map((p) => p.name),
    existingItems: existingItems.map((it) => {
      const cvs = convsByItem.get(it.id) ?? [];
      return {
        name: it.name,
        itemType: it.itemType === "service" ? "service" : "goods",
        groupPath:
          (it.stockGroupId ? groupPathById.get(it.stockGroupId) : undefined) ??
          it.stockGroupName ??
          "Primary",
        categoryPath:
          (it.stockCategoryId ? catPathById.get(it.stockCategoryId) : undefined) ??
          it.stockCategoryName ??
          "",
        baseUnitSymbol:
          (it.unitId ? unitSymById.get(it.unitId) : undefined) ??
          it.unitSymbol ??
          "NOS",
        sellingPrice: it.sellingPrice ?? "0.00",
        buyingPrice: it.buyingPrice ?? it.openingRate ?? "0.00",
        hsnSac: it.hsnSac ?? "",
        gstRate: it.gstRate ?? "0",
        openingQuantity: it.openingQuantity ?? "0",
        openingRate: it.openingRate ?? "0.00",
        godownName: it.defaultGodownId
          ? godownNameById.get(it.defaultGodownId) ?? ""
          : "",
        sku: it.sku ?? "",
        alias: it.alias ?? "",
        brand: it.brand ?? "",
        barcode: it.barcode ?? "",
        altUnit1: cvs[0]?.altUnitSymbol ?? cvs[0]?.altUnitName ?? "",
        altFactor1: cvs[0]?.factor ?? "",
        altUnit2: cvs[1]?.altUnitSymbol ?? cvs[1]?.altUnitName ?? "",
        altFactor2: cvs[1]?.factor ?? "",
        reorderLevel: it.reorderLevel ?? "",
        reorderMinOrderQty: it.reorderMinOrderQty ?? it.minimumOrderQty ?? "",
        reorderMaxOrderQty: it.reorderMaxOrderQty ?? "",
        reorderMin: it.minStockLevel ?? it.reorderLevel ?? "",
        reorderMax: it.reorderMaxOrderQty ?? it.maxStockLevel ?? "",
        batchTracking: it.isBatchWise,
        expiryTracking: it.trackExpiry,
        shelfLifeDays: it.shelfLifeDays ?? null,
        expiryAlertDays: it.expiryAlertDays ?? 30,
        cessRate: it.cessRate ?? "0",
        taxability: it.taxability ?? "applicable",
        taxInclusive: Boolean(it.taxInclusive),
        reverseCharge: Boolean(it.reverseCharge),
        itcEligibility: it.itcEligibility ?? "eligible",
        defaultCostCentre: it.defaultCostCentreId
          ? ccNameById.get(it.defaultCostCentreId) ?? ""
          : "",
        defaultProfitCentre: it.defaultProfitCentreId
          ? pcNameById.get(it.defaultProfitCentreId) ?? ""
          : "",
        mrp: it.mrp ?? "",
        description: it.description ?? "",
      };
    }),
    existingConversions: existingConvs.map((cv) => {
      const item = existingItems.find((i) => i.id === cv.itemId);
      return {
        itemName: item?.name ?? "",
        itemSku: item?.sku ?? null,
        altUnitSymbol: cv.altUnitSymbol || cv.altUnitName,
        baseUnitSymbol: cv.baseUnitSymbol || cv.baseUnitName,
        factor: cv.factor,
      };
    }),
  };
}

export async function loadCompanyTemplateLookups(scope: ReportScope) {
  const stockMasters = createStockMasters();
  const [
    accountGroups,
    units,
    stockGroups,
    stockCategories,
    godowns,
    costCentres,
    profitCentres,
  ] = await Promise.all([
    listAccountMasters(scope).catch(() => []),
    stockMasters.listUnits(scope).catch(() => []),
    stockMasters.listStockGroups(scope).catch(() => []),
    stockMasters.listStockCategories(scope).catch(() => []),
    stockMasters.listGodowns(scope).catch(() => []),
    listCostCentres(scope).catch(() => []),
    listProfitCentres(scope).catch(() => []),
  ]);

  const ledgers = accountGroups.flatMap((g) => g.ledgers.map((l) => l.name));

  return {
    accountGroupsList: accountGroups,
    unitsList: units,
    stockGroupsList: stockGroups,
    stockCategoriesList: stockCategories,
    godownsList: godowns,
    costCentresList: costCentres,
    profitCentresList: profitCentres,
    context: {
      accountGroups: accountGroups.map((g) => g.name),
      stockGroups: stockGroups.map((g) => g.name),
      stockCategories: stockCategories.map((c) => c.name),
      units: units.map((u) => u.symbol || u.name),
      godowns: godowns
        .filter((g) => g.allowDirectStock && g.isActive)
        .map((g) => g.name),
      costCentres: costCentres.map((c) => c.name),
      profitCentres: profitCentres.map((p) => p.name),
      ledgers: Array.from(new Set(ledgers)).slice(0, 300),
    },
  };
}

export async function buildPrefilledRowsForMaster(
  scope: ReportScope,
  entityType: MappableEntityType,
): Promise<string[][] | undefined> {
  const stockMasters = createStockMasters();
  const partyService = createPartyService();

  if (entityType === "parties") {
    const parties = await partyService.listParties(scope).catch(() => []);
    return parties.slice(0, 500).map((p) => [
      p.name,
      p.side === "creditor" ? "Sundry Creditors" : "Sundry Debtors",
      p.gstin ?? "",
      p.pan ?? "",
      p.phone ?? "",
      p.email ?? "",
      "",
      p.openingBalance ?? "0.00",
      p.openingBalanceType ?? "Dr",
    ]);
  }
  if (entityType === "units") {
    const units = await stockMasters.listUnits(scope).catch(() => []);
    return units.slice(0, 500).map((u) => [
      u.name,
      u.symbol ?? u.name,
      u.uqc ?? "OTH",
      u.isSimple ? "simple" : "compound",
      String(u.decimalPlaces),
      u.baseUnit ?? "",
      u.conversion ?? "",
      u.additionalUnit ?? "",
      u.isActive ? "Yes" : "No",
    ]);
  }
  if (entityType === "stock_groups") {
    const groups = await stockMasters.listStockGroups(scope).catch(() => []);
    return groups
      .filter((g) => !g.isPrimary)
      .slice(0, 500)
      .map((g) => [
        g.name,
        g.parentName ?? "",
        g.alias ?? "",
        g.shouldQuantitiesBeAdded ? "Yes" : "No",
        g.defaultHsnSac ?? "",
        g.defaultGstTaxability ?? "applicable",
        g.defaultGstRate ?? "",
        g.defaultValuationMethod ?? "weighted_average",
        g.isActive ? "Yes" : "No",
      ]);
  }
  if (entityType === "stock_categories") {
    const cats = await stockMasters.listStockCategories(scope).catch(() => []);
    return cats.slice(0, 500).map((c) => [
      c.name,
      c.parentName ?? "",
      c.alias ?? "",
      c.description ?? "",
      c.isActive ? "Yes" : "No",
    ]);
  }
  if (entityType === "godowns") {
    const godowns = await stockMasters.listGodowns(scope).catch(() => []);
    return godowns.slice(0, 500).map((g) => [
      g.name,
      g.code ?? "",
      g.alias ?? "",
      g.parentName ?? "",
      g.godownType,
      g.allowDirectStock ? "Yes" : "No",
      g.includeInStockReports ? "Yes" : "No",
      g.includeInAvailableStock ? "Yes" : "No",
      g.rollupToParentReports ? "Yes" : "No",
      g.isDefault ? "Yes" : "No",
      g.branchGstin ?? "",
      g.address ?? "",
      g.city ?? "",
      g.stateCode ?? "",
      g.pincode ?? "",
      g.managerName ?? "",
      g.contactPhone ?? "",
      g.isActive ? "Yes" : "No",
    ]);
  }
  if (entityType === "items" || entityType === "goods" || entityType === "services") {
    const [items, units, groups] = await Promise.all([
      stockMasters.listItems(scope).catch(() => []),
      stockMasters.listUnits(scope).catch(() => []),
      stockMasters.listStockGroups(scope).catch(() => []),
    ]);
    const unitById = new Map(units.map((u) => [u.id, u.symbol || u.name]));
    const groupById = new Map(groups.map((g) => [g.id, g.name]));
    const filtered =
      entityType === "goods"
        ? items.filter((i) => i.itemType !== "service")
        : entityType === "services"
          ? items.filter((i) => i.itemType === "service")
          : items;
    return filtered.slice(0, 500).map((it) => [
      it.name,
      (it.unitId ? unitById.get(it.unitId) : undefined) ?? "NOS",
      (it.stockGroupId ? groupById.get(it.stockGroupId) : undefined) ?? "Primary",
      it.hsnSac ?? "",
      it.gstRate ?? "0",
      it.sellingPrice ?? "0.00",
      it.buyingPrice ?? it.openingRate ?? "0.00",
      it.openingQuantity ?? "0",
      "",
    ]);
  }
  if (entityType === "opening_balances" || entityType === "ledgers") {
    const accountGroups = await listAccountMasters(scope).catch(() => []);
    const out: string[][] = [];
    for (const g of accountGroups) {
      for (const l of g.ledgers) {
        if (out.length >= 500) break;
        out.push([
          l.name,
          g.name,
          l.openingBalance ?? "0.00",
          l.openingBalanceType ?? "Dr",
        ]);
      }
    }
    return out;
  }
  if (entityType === "account_groups") {
    const accountGroups = await listAccountMasters(scope).catch(() => []);
    const byId = new Map(accountGroups.map((g) => [g.id, g.name]));
    return accountGroups.slice(0, 500).map((g) => [
      g.name,
      g.parentId ? (byId.get(g.parentId) ?? "") : "",
      g.nature,
    ]);
  }
  if (entityType === "cost_centres") {
    const ccs = await listCostCentres(scope).catch(() => []);
    const byId = new Map(ccs.map((c) => [c.id, c.name]));
    return ccs.slice(0, 500).map((c) => [
      c.name,
      c.categoryName ?? "Primary Cost Category",
      c.parentId ? (byId.get(c.parentId) ?? "") : "",
    ]);
  }
  if (entityType === "profit_centres") {
    const pcs = await listProfitCentres(scope).catch(() => []);
    const byId = new Map(pcs.map((p) => [p.id, p.name]));
    return pcs.slice(0, 500).map((p) => [
      p.name,
      p.parentId ? (byId.get(p.parentId) ?? "") : "",
    ]);
  }
  return undefined;
}

const HIERARCHICAL_ENTITIES = new Set<MappableEntityType>([
  "godowns",
  "stock_groups",
  "stock_categories",
  "account_groups",
  "cost_centres",
  "profit_centres",
]);

export async function loadExistingNamesAndValidateHierarchy(
  scope: ReportScope,
  entityType: MappableEntityType,
  validation: TransformRowsResult,
): Promise<{ existingNames: string[]; validation: TransformRowsResult }> {
  const stockMasters = createStockMasters();
  let existingNames: string[] = [];

  if (entityType === "parties") {
    const parties = await createPartyService().listParties(scope).catch(() => []);
    existingNames = parties.map((p) => p.name.trim().toLowerCase());
  } else if (entityType === "items" || entityType === "goods" || entityType === "services") {
    const items = await stockMasters.listItems(scope).catch(() => []);
    existingNames = items.map((i) => i.name.trim().toLowerCase());
  } else if (entityType === "units") {
    const units = await stockMasters.listUnits(scope).catch(() => []);
    existingNames = units.map((u) => u.name.trim().toLowerCase());
  } else if (entityType === "stock_groups") {
    const groups = await stockMasters.listStockGroups(scope).catch(() => []);
    existingNames = groups.map((g) => g.name.trim().toLowerCase());
  } else if (entityType === "stock_categories") {
    const cats = await stockMasters.listStockCategories(scope).catch(() => []);
    existingNames = cats.map((c) => c.name.trim().toLowerCase());
  } else if (entityType === "godowns") {
    const godowns = await stockMasters.listGodowns(scope).catch(() => []);
    existingNames = godowns.map((g) => g.name.trim().toLowerCase());
  } else if (entityType === "opening_balances" || entityType === "ledgers") {
    const groups = await listAccountMasters(scope).catch(() => []);
    existingNames = groups.flatMap((g) => g.ledgers.map((l) => l.name.trim().toLowerCase()));
  } else if (entityType === "account_groups") {
    const groups = await listAccountMasters(scope).catch(() => []);
    existingNames = groups.map((g) => g.name.trim().toLowerCase());
  } else if (entityType === "cost_centres") {
    const ccs = await listCostCentres(scope).catch(() => []);
    existingNames = ccs.map((c) => c.name.trim().toLowerCase());
  } else if (entityType === "profit_centres") {
    const pcs = await listProfitCentres(scope).catch(() => []);
    existingNames = pcs.map((p) => p.name.trim().toLowerCase());
  }

  let nextValidation = validation;

  // Cycle check on preview for hierarchical masters
  if (HIERARCHICAL_ENTITIES.has(entityType) && validation.validRows.length > 0) {
    const sorted = sortHierarchicalImportRows(
      validation.validRows.map((r) => ({
        rowNumber: r.rowNumber,
        name: r.values["name"] ?? "",
        parentName: (r.values["parentName"] ?? "").trim() || null,
        payload: r,
      })),
    );
    if (sorted.cycleRows.length > 0) {
      const cycleRowNums = new Map(sorted.cycleRows.map((c) => [c.rowNumber, c.reason]));
      const keptValid = [];
      const movedInvalid = [...validation.invalidRows];
      for (const r of validation.validRows) {
        const reason = cycleRowNums.get(r.rowNumber);
        if (reason) {
          movedInvalid.push({
            ...r,
            errors: [...r.errors, reason],
          });
        } else {
          keptValid.push(r);
        }
      }
      nextValidation = {
        ...validation,
        validRows: keptValid,
        invalidRows: movedInvalid,
      };
    }
  }

  // Shared godown policy & container/inactive godown check for goods / items / opening_stock
  const godownErrors = await validateItemsGodownsForImport(
    scope,
    entityType,
    nextValidation.validRows,
  );
  if (godownErrors.size > 0) {
    const keptValid = [];
    const movedInvalid = [...nextValidation.invalidRows];
    for (const r of nextValidation.validRows) {
      const rowErrs = godownErrors.get(r.rowNumber);
      if (rowErrs && rowErrs.length > 0) {
        movedInvalid.push({
          ...r,
          errors: [...r.errors, ...rowErrs],
        });
      } else {
        keptValid.push(r);
      }
    }
    nextValidation = {
      ...nextValidation,
      validRows: keptValid,
      invalidRows: movedInvalid,
    };
  }

  return { existingNames, validation: nextValidation };
}

async function isCompanyMultiGodownEnabled(
  scope: ReportScope,
): Promise<boolean> {
  return withTenantTx(dbSql, scope.companyId, scope.userId, async (tx) => {
    const [row] = await tx
      .select({ multiGodownEnabled: schema.company.multiGodownEnabled })
      .from(schema.company)
      .where(eq(schema.company.id, scope.companyId))
      .limit(1);
    return Boolean(row?.multiGodownEnabled);
  }).catch(() => false);
}

/**
 * Validates godown assignments on items/goods/opening_stock rows using the
 * same multi-godown & active direct-stock rules enforced on commit.
 * Non-existent godown names are allowed because commit auto-creates them as
 * direct-stock standard godowns.
 */
export async function validateItemsGodownsForImport(
  scope: ReportScope,
  entityType: MappableEntityType,
  rows: ReadonlyArray<{ rowNumber: number; values: Record<string, string> }>,
): Promise<Map<number, string[]>> {
  const errorsByRow = new Map<number, string[]>();
  if (
    (entityType !== "items" &&
      entityType !== "goods" &&
      entityType !== "opening_stock") ||
    rows.length === 0
  ) {
    return errorsByRow;
  }

  const stockMasters = createStockMasters();
  const [godowns, multiGodownFlag] = await Promise.all([
    stockMasters.listGodowns(scope).catch(() => []),
    isCompanyMultiGodownEnabled(scope),
  ]);
  const byName = new Map(godowns.map((g) => [g.name.trim().toLowerCase(), g]));

  // Count distinct new godowns in this import batch so multi-godown checks match commit-time state.
  const distinctNewGodownKeys = new Set<string>();
  for (const r of rows) {
    const gName = (r.values["godownName"] ?? r.values["godown"] ?? "").trim();
    if (!gName) continue;
    const key = gName.toLowerCase();
    if (!byName.has(key)) {
      distinctNewGodownKeys.add(key);
    }
  }
  const effectiveIsMultiGodown =
    multiGodownFlag || godowns.length + distinctNewGodownKeys.size > 1;

  for (const r of rows) {
    const gName = (r.values["godownName"] ?? r.values["godown"] ?? "").trim();
    const matched = gName ? byName.get(gName.toLowerCase()) : undefined;
    if (matched && (!matched.allowDirectStock || !matched.isActive)) {
      errorsByRow.set(r.rowNumber, [
        `Row ${r.rowNumber}: Godown "${matched.name}" is container-only or inactive and cannot hold direct stock.`,
      ]);
      continue;
    }

    const isService =
      entityType !== "opening_stock" && r.values["itemType"] === "service";
    const qtyRaw =
      r.values["openingQty"] ??
      r.values["openingQuantity"] ??
      r.values["quantity"] ??
      "0";
    const parsedQty = Number(qtyRaw);
    if (
      !isService &&
      !gName &&
      Number.isFinite(parsedQty) &&
      parsedQty > 0 &&
      effectiveIsMultiGodown
    ) {
      errorsByRow.set(r.rowNumber, [
        `Row ${r.rowNumber}: Select a godown for every opening stock row with quantity > 0.`,
      ]);
    }
  }

  return errorsByRow;
}

export interface MasterCommitResult {
  created: number;
  updated: number;
  skipped: number;
  warnings: string[];
  createdItemIds: string[];
  createdAccountIds: string[];
  errorRows: Array<{ rowNumber: number; values: string[]; errors: string[] }>;
}

export function resolveImportRowPolicy(params: {
  resolution?: ImportRowResolutionChoice;
  existingId?: string | null;
  duplicateMode: "skip" | "update" | "create";
}): {
  action: "skip" | "update" | "create";
  targetId: string | null;
  enforceSoftAck: boolean;
  acknowledgeSimilar: boolean;
  acknowledgedMatchIds?: string[];
  autoRename: boolean;
} {
  const { resolution, existingId, duplicateMode } = params;
  if (resolution) {
    if (resolution.action === "skip") {
      return {
        action: "skip",
        targetId: null,
        enforceSoftAck: false,
        acknowledgeSimilar: false,
        autoRename: false,
      };
    }
    if (resolution.action === "update_existing") {
      const targetId = resolution.matchedId ?? existingId ?? null;
      return {
        action: targetId ? "update" : "skip",
        targetId,
        enforceSoftAck: false,
        acknowledgeSimilar: false,
        autoRename: false,
      };
    }
    return {
      action: "create",
      targetId: null,
      enforceSoftAck: true,
      acknowledgeSimilar: resolution.action === "create_anyway",
      acknowledgedMatchIds: resolution.acknowledgedMatchIds,
      autoRename: false,
    };
  }

  if (existingId) {
    if (duplicateMode === "skip") {
      return {
        action: "skip",
        targetId: existingId,
        enforceSoftAck: false,
        acknowledgeSimilar: false,
        autoRename: false,
      };
    }
    if (duplicateMode === "update") {
      return {
        action: "update",
        targetId: existingId,
        enforceSoftAck: false,
        acknowledgeSimilar: false,
        autoRename: false,
      };
    }
    return {
      action: "create",
      targetId: null,
      enforceSoftAck: false,
      acknowledgeSimilar: false,
      autoRename: true,
    };
  }

  return {
    action: "create",
    targetId: null,
    enforceSoftAck: false,
    acknowledgeSimilar: false,
    autoRename: false,
  };
}

export async function commitExtendedMasterRows(params: {
  scope: ReportScope;
  entityType: MappableEntityType;
  validRows: TransformRowsResult["validRows"];
  duplicateMode: "skip" | "update" | "create";
  jobId: string;
  rowResolutions?: Record<number, ImportRowResolutionChoice>;
  rawRowsByNumber?: Map<number, string[]>;
}): Promise<MasterCommitResult> {
  const {
    scope,
    entityType,
    validRows,
    duplicateMode,
    jobId,
    rowResolutions,
    rawRowsByNumber,
  } = params;
  const stockMasters = createStockMasters();
  let created = 0;
  let updated = 0;
  let skipped = 0;
  const warnings: string[] = [];
  const createdItemIds: string[] = [];
  const createdAccountIds: string[] = [];
  const errorRows: Array<{
    rowNumber: number;
    values: string[];
    errors: string[];
  }> = [];

  const captureRowError = (rowNumber: number, fallbackLabel: string, err: unknown): boolean => {
    if (err instanceof DuplicateGuardError) {
      skipped += 1;
      errorRows.push({
        rowNumber,
        values: rawRowsByNumber?.get(rowNumber) ?? [fallbackLabel],
        errors: [err.message],
      });
      warnings.push(`Row ${rowNumber}: ${err.message}`);
      return true;
    }
    return false;
  };

  if (entityType === "units") {
    const existingUnits = await stockMasters.listUnits(scope);
    const byKey = new Map<string, (typeof existingUnits)[number]>();
    for (const u of existingUnits) {
      byKey.set(u.name.trim().toLowerCase(), u);
      if (u.symbol) byKey.set(u.symbol.trim().toLowerCase(), u);
    }

    // Simple units first, compound units second
    const ordered = [...validRows].sort((a, b) => {
      const aComp = (a.values["unitType"] ?? "simple") === "compound" ? 1 : 0;
      const bComp = (b.values["unitType"] ?? "simple") === "compound" ? 1 : 0;
      return aComp - bComp;
    });

    for (const row of ordered) {
      const name = (row.values["name"] ?? "").trim();
      const symbol = (row.values["symbol"] || name).trim().toUpperCase();
      if (!name) continue;
      const isSimple = (row.values["unitType"] ?? "simple") !== "compound";
      const dp = Number.parseInt(row.values["decimalPlaces"] || "2", 10);
      const baseSym = (row.values["baseUnit"] ?? "").trim().toLowerCase();
      const secSym = (row.values["secondaryUnit"] ?? "").trim().toLowerCase();
      const existing = byKey.get(name.toLowerCase()) ?? byKey.get(symbol.toLowerCase());
      const policy = resolveImportRowPolicy({
        resolution: rowResolutions?.[row.rowNumber],
        existingId: existing?.id,
        duplicateMode,
      });

      if (policy.action === "skip") {
        skipped += 1;
        continue;
      }

      try {
        if (policy.action === "update" && policy.targetId) {
          await stockMasters.updateUnit(scope, policy.targetId, {
            name,
            symbol,
            uqc: row.values["uqc"] || "OTH",
            decimalPlaces: Number.isNaN(dp) ? 2 : dp,
            isActive: parseImportBoolean(row.values["isActive"], true),
            enforceSoftAck: policy.enforceSoftAck,
            acknowledgeSimilar: policy.acknowledgeSimilar,
            acknowledgedMatchIds: policy.acknowledgedMatchIds,
          });
          updated += 1;
          continue;
        }

        const createdUnit = await stockMasters.createUnit(scope, {
          name: policy.autoRename ? `${name} (${row.rowNumber})` : name,
          symbol,
          uqc: row.values["uqc"] || "OTH",
          isSimple,
          decimalPlaces: Number.isNaN(dp) ? 2 : dp,
          baseUnitId: baseSym ? byKey.get(baseSym)?.id ?? null : null,
          secondaryUnitId: secSym ? byKey.get(secSym)?.id ?? null : null,
          baseUnit: row.values["baseUnit"] || null,
          additionalUnit: row.values["secondaryUnit"] || null,
          conversion: row.values["conversion"] || null,
          isActive: parseImportBoolean(row.values["isActive"], true),
          enforceSoftAck: policy.enforceSoftAck,
          acknowledgeSimilar: policy.acknowledgeSimilar,
          acknowledgedMatchIds: policy.acknowledgedMatchIds,
        });
        byKey.set(createdUnit.name.trim().toLowerCase(), createdUnit);
        if (createdUnit.symbol) {
          byKey.set(createdUnit.symbol.trim().toLowerCase(), createdUnit);
        }
        created += 1;
      } catch (err) {
        if (!captureRowError(row.rowNumber, name, err)) throw err;
      }
    }
  } else if (entityType === "stock_groups") {
    const existingGroups = await stockMasters.listStockGroups(scope);
    const byName = new Map(existingGroups.map((g) => [g.name.trim().toLowerCase(), g]));
    const topo = sortHierarchicalImportRows(
      validRows.map((r) => ({
        rowNumber: r.rowNumber,
        name: r.values["name"] ?? "",
        parentName: (r.values["parentName"] ?? "").trim() || null,
        payload: r,
      })),
    );
    if (topo.cycleRows.length > 0) {
      throw new Error(topo.cycleRows[0]!.reason);
    }

    for (const node of topo.ordered) {
      const row = node.payload;
      const name = node.name.trim();
      if (!name) continue;
      const parentId = node.parentName
        ? byName.get(node.parentName.trim().toLowerCase())?.id ?? null
        : null;
      const existing = byName.get(name.toLowerCase());
      const policy = resolveImportRowPolicy({
        resolution: rowResolutions?.[row.rowNumber],
        existingId: existing?.id,
        duplicateMode,
      });
      if (policy.action === "skip") {
        skipped += 1;
        continue;
      }
      const groupPayload = {
        name,
        parentId,
        alias: row.values["alias"] || null,
        shouldQuantitiesBeAdded: parseImportBoolean(
          row.values["shouldQuantitiesBeAdded"],
          true,
        ),
        defaultHsnSac: row.values["defaultHsnSac"] || null,
        defaultGstTaxability: row.values["defaultGstTaxability"] || null,
        defaultGstRate: row.values["defaultGstRate"] || null,
        defaultValuationMethod: row.values["defaultValuationMethod"] || null,
        isActive: parseImportBoolean(row.values["isActive"], true),
        enforceSoftAck: policy.enforceSoftAck,
        acknowledgeSimilar: policy.acknowledgeSimilar,
        acknowledgedMatchIds: policy.acknowledgedMatchIds,
      };
      try {
        if (policy.action === "update" && policy.targetId) {
          const updatedGroup = await stockMasters.updateStockGroup(
            scope,
            policy.targetId,
            groupPayload,
          );
          byName.set(name.toLowerCase(), updatedGroup);
          updated += 1;
          continue;
        }
        const createdGroup = await stockMasters.createStockGroup(scope, {
          ...groupPayload,
          name: policy.autoRename ? `${name} (${row.rowNumber})` : name,
        });
        byName.set(createdGroup.name.trim().toLowerCase(), createdGroup);
        created += 1;
      } catch (err) {
        if (!captureRowError(row.rowNumber, name, err)) throw err;
      }
    }
  } else if (entityType === "stock_categories") {
    const existingCats = await stockMasters.listStockCategories(scope);
    const byName = new Map(existingCats.map((c) => [c.name.trim().toLowerCase(), c]));
    const topo = sortHierarchicalImportRows(
      validRows.map((r) => ({
        rowNumber: r.rowNumber,
        name: r.values["name"] ?? "",
        parentName: (r.values["parentName"] ?? "").trim() || null,
        payload: r,
      })),
    );
    if (topo.cycleRows.length > 0) {
      throw new Error(topo.cycleRows[0]!.reason);
    }

    for (const node of topo.ordered) {
      const row = node.payload;
      const name = node.name.trim();
      if (!name) continue;
      const parentId = node.parentName
        ? byName.get(node.parentName.trim().toLowerCase())?.id ?? null
        : null;
      const existing = byName.get(name.toLowerCase());
      const policy = resolveImportRowPolicy({
        resolution: rowResolutions?.[row.rowNumber],
        existingId: existing?.id,
        duplicateMode,
      });
      if (policy.action === "skip") {
        skipped += 1;
        continue;
      }
      const catPayload = {
        name,
        parentId,
        alias: row.values["alias"] || null,
        description: row.values["description"] || null,
        isActive: parseImportBoolean(row.values["isActive"], true),
        enforceSoftAck: policy.enforceSoftAck,
        acknowledgeSimilar: policy.acknowledgeSimilar,
        acknowledgedMatchIds: policy.acknowledgedMatchIds,
      };
      try {
        if (policy.action === "update" && policy.targetId) {
          const updatedCat = await stockMasters.updateStockCategory(
            scope,
            policy.targetId,
            catPayload,
          );
          byName.set(name.toLowerCase(), updatedCat);
          updated += 1;
          continue;
        }
        const createdCat = await stockMasters.createStockCategory(scope, {
          ...catPayload,
          name: policy.autoRename ? `${name} (${row.rowNumber})` : name,
        });
        byName.set(createdCat.name.trim().toLowerCase(), createdCat);
        created += 1;
      } catch (err) {
        if (!captureRowError(row.rowNumber, name, err)) throw err;
      }
    }
  } else if (entityType === "godowns") {
    const existingGodowns = await stockMasters.listGodowns(scope);
    const byName = new Map(
      existingGodowns.map((g) => [g.name.trim().toLowerCase(), g]),
    );
    const topo = sortHierarchicalImportRows(
      validRows.map((r) => ({
        rowNumber: r.rowNumber,
        name: r.values["name"] ?? "",
        parentName: (r.values["parentName"] ?? "").trim() || null,
        payload: r,
      })),
    );
    if (topo.cycleRows.length > 0) {
      throw new Error(topo.cycleRows[0]!.reason);
    }

    for (const node of topo.ordered) {
      const row = node.payload;
      const name = node.name.trim();
      if (!name) continue;
      const parentId = node.parentName
        ? byName.get(node.parentName.trim().toLowerCase())?.id ?? null
        : null;
      const rawType = (row.values["godownType"] || "standard").toLowerCase();
      const godownType: GodownType = GODOWN_TYPES.includes(rawType as GodownType)
        ? (rawType as GodownType)
        : "standard";
      const existing = byName.get(name.toLowerCase());
      const policy = resolveImportRowPolicy({
        resolution: rowResolutions?.[row.rowNumber],
        existingId: existing?.id,
        duplicateMode,
      });
      if (policy.action === "skip") {
        skipped += 1;
        continue;
      }
      const payload = {
        name,
        code: row.values["code"] || null,
        alias: row.values["alias"] || null,
        parentId,
        godownType,
        allowDirectStock:
          godownType === "sub_godown_group"
            ? false
            : parseImportBoolean(row.values["allowDirectStock"], true),
        includeInStockReports: parseImportBoolean(
          row.values["includeInStockReports"],
          godownType !== "third_party_with_us",
        ),
        includeInAvailableStock: parseImportBoolean(
          row.values["includeInAvailableStock"],
          godownType === "standard" || godownType === "sub_godown_group",
        ),
        rollupToParentReports: parseImportBoolean(
          row.values["rollupToParentReports"],
          true,
        ),
        isDefault: parseImportBoolean(row.values["isDefault"], false),
        branchGstin: row.values["branchGstin"] || null,
        address: row.values["address"] || null,
        city: row.values["city"] || null,
        stateCode: row.values["stateCode"] || null,
        pincode: row.values["pincode"] || null,
        managerName: row.values["managerName"] || null,
        contactPhone: row.values["contactPhone"] || null,
        isActive: parseImportBoolean(row.values["isActive"], true),
        enforceSoftAck: policy.enforceSoftAck,
        acknowledgeSimilar: policy.acknowledgeSimilar,
        acknowledgedMatchIds: policy.acknowledgedMatchIds,
      };
      try {
        if (policy.action === "update" && policy.targetId) {
          const updatedG = await stockMasters.updateGodown(
            scope,
            policy.targetId,
            payload,
          );
          byName.set(name.toLowerCase(), updatedG);
          updated += 1;
          continue;
        }
        const createdG = await stockMasters.createGodown(scope, {
          ...payload,
          name: policy.autoRename ? `${name} (${row.rowNumber})` : name,
        });
        byName.set(createdG.name.trim().toLowerCase(), createdG);
        created += 1;
      } catch (err) {
        if (!captureRowError(row.rowNumber, name, err)) throw err;
      }
    }
  } else if (entityType === "account_groups") {
    const groups = await listAccountMasters(scope);
    const byName = new Map(
      groups.map((g) => [
        g.name.trim().toLowerCase(),
        { id: g.id, nature: g.nature },
      ]),
    );
    const topo = sortHierarchicalImportRows(
      validRows.map((r) => ({
        rowNumber: r.rowNumber,
        name: r.values["name"] ?? "",
        parentName: (r.values["parentName"] ?? "").trim() || null,
        payload: r,
      })),
    );
    if (topo.cycleRows.length > 0) {
      throw new Error(topo.cycleRows[0]!.reason);
    }

    for (const node of topo.ordered) {
      const row = node.payload;
      const name = node.name.trim();
      if (!name) continue;
      if (byName.has(name.toLowerCase())) {
        skipped += 1;
        continue;
      }
      const parentEntry = node.parentName
        ? byName.get(node.parentName.trim().toLowerCase())
        : undefined;
      const parentId = parentEntry?.id ?? groups[0]?.id;
      if (!parentId) {
        skipped += 1;
        warnings.push(`Row ${row.rowNumber}: Could not resolve parent group for "${name}".`);
        continue;
      }
      const createdAg = await createAccountGroup(scope, {
        name,
        parentId,
        nature: row.values["nature"] || parentEntry?.nature,
        code: row.values["code"] || null,
        affectsGrossProfit: row.values["affectsGrossProfit"]
          ? parseImportBoolean(row.values["affectsGrossProfit"], false)
          : undefined,
      });
      byName.set(name.toLowerCase(), {
        id: createdAg.id,
        nature: createdAg.nature,
      });
      created += 1;
    }
  } else if (entityType === "ledgers") {
    const groups = await listAccountMasters(scope);
    const groupByName = new Map(
      groups.map((g) => [g.name.trim().toLowerCase(), g.id]),
    );
    const ledgerByName = new Map<string, string>();
    for (const g of groups) {
      for (const l of g.ledgers) {
        ledgerByName.set(l.name.trim().toLowerCase(), l.id);
      }
    }
    const fallbackGroupId = groupByName.get("indirect expenses") ?? groups[0]?.id;
    for (const row of validRows) {
      const name = (row.values["name"] ?? "").trim();
      if (!name) continue;
      const gKey = (row.values["group"] ?? "").trim().toLowerCase();
      const groupId = groupByName.get(gKey) ?? fallbackGroupId;
      if (!groupId) {
        skipped += 1;
        continue;
      }
      const existingId = ledgerByName.get(name.toLowerCase());
      const amount = row.values["openingBalance"] || "0.00";
      const type = (row.values["drCr"] as "Dr" | "Cr") || "Dr";
      const policy = resolveImportRowPolicy({
        resolution: rowResolutions?.[row.rowNumber],
        existingId,
        duplicateMode,
      });
      if (policy.action === "skip") {
        skipped += 1;
        continue;
      }
      try {
        if (policy.action === "update" && policy.targetId) {
          await setLedgerOpeningBalance(scope, {
            accountId: policy.targetId,
            amount,
            type,
          });
          updated += 1;
          continue;
        }
        const createdName = policy.autoRename
          ? `${name} (${row.rowNumber})`
          : name;
        const createdLedger = await createLedger(scope, {
          name: createdName,
          groupId,
          openingBalance: amount,
          openingBalanceType: type,
          enforceSoftAck: policy.enforceSoftAck,
          acknowledgeSimilar: policy.acknowledgeSimilar,
          acknowledgedMatchIds: policy.acknowledgedMatchIds,
        });
        createdAccountIds.push(createdLedger.id);
        ledgerByName.set(createdName.trim().toLowerCase(), createdLedger.id);
        created += 1;
      } catch (err) {
        if (!captureRowError(row.rowNumber, name, err)) throw err;
      }
    }
  } else if (entityType === "tax_hsn") {
    await withTenantTx(dbSql, scope.companyId, scope.userId, async (tx) => {
      for (const row of validRows) {
        const code = (row.values["code"] ?? "").trim();
        const desc = (row.values["description"] ?? "").trim();
        if (!code || !desc) continue;
        const rate = row.values["gstRate"] || "0.00";
        const cess = row.values["cessRate"] || "0.00";
        const effFrom = /^\d{4}-\d{2}-\d{2}$/.test(row.values["effectiveFrom"] ?? "")
          ? row.values["effectiveFrom"]!
          : scope.period.from;
        await tx.insert(schema.taxRate).values({
          companyId: scope.companyId,
          label: `${code} · ${desc}`.slice(0, 120),
          hsnSac: code,
          rate,
          cess,
          effectiveFrom: effFrom,
          isReverseCharge: false,
          verified: false,
          devPlaceholder: false,
          isActive: true,
        });
        created += 1;
      }
    });
  } else if (entityType === "cost_centres") {
    const [categories, existingCcs] = await Promise.all([
      listCostCategories(scope),
      listCostCentres(scope),
    ]);
    const catByName = new Map(categories.map((c) => [c.name.trim().toLowerCase(), c.id]));
    const ccByName = new Map(existingCcs.map((c) => [c.name.trim().toLowerCase(), c.id]));
    const topo = sortHierarchicalImportRows(
      validRows.map((r) => ({
        rowNumber: r.rowNumber,
        name: r.values["name"] ?? "",
        parentName: (r.values["parentName"] ?? "").trim() || null,
        payload: r,
      })),
    );
    if (topo.cycleRows.length > 0) throw new Error(topo.cycleRows[0]!.reason);

    for (const node of topo.ordered) {
      const row = node.payload;
      const name = node.name.trim();
      if (!name) continue;
      if (ccByName.has(name.toLowerCase())) {
        skipped += 1;
        continue;
      }
      const catName = (row.values["categoryName"] || "Departments").trim();
      let categoryId = catByName.get(catName.toLowerCase());
      if (!categoryId) {
        const catCode =
          catName
            .toUpperCase()
            .replace(/[^A-Z0-9]+/g, "_")
            .replace(/^_+|_+$/g, "")
            .slice(0, 24) || "CATEGORY";
        const createdCat = await createCostCategory(scope, {
          code: catCode,
          name: catName,
        });
        categoryId = createdCat.id;
        catByName.set(catName.toLowerCase(), categoryId);
      }
      const parentId = node.parentName
        ? ccByName.get(node.parentName.trim().toLowerCase()) ?? null
        : null;
      const createdCc = await createCostCentre(scope, {
        name,
        categoryId,
        parentId,
        code: row.values["code"] || undefined,
      });
      ccByName.set(name.toLowerCase(), createdCc.id);
      created += 1;
    }
  } else if (entityType === "profit_centres") {
    const existingPcs = await listProfitCentres(scope);
    const pcByName = new Map(existingPcs.map((p) => [p.name.trim().toLowerCase(), p.id]));
    const topo = sortHierarchicalImportRows(
      validRows.map((r) => ({
        rowNumber: r.rowNumber,
        name: r.values["name"] ?? "",
        parentName: (r.values["parentName"] ?? "").trim() || null,
        payload: r,
      })),
    );
    if (topo.cycleRows.length > 0) throw new Error(topo.cycleRows[0]!.reason);

    for (const node of topo.ordered) {
      const row = node.payload;
      const name = node.name.trim();
      if (!name) continue;
      if (pcByName.has(name.toLowerCase())) {
        skipped += 1;
        continue;
      }
      const parentId = node.parentName
        ? pcByName.get(node.parentName.trim().toLowerCase()) ?? null
        : null;
      const createdPc = await createProfitCentre(scope, {
        name,
        parentId,
        code: row.values["code"] || undefined,
      });
      pcByName.set(name.toLowerCase(), createdPc.id);
      created += 1;
    }
  } else if (
    entityType === "items" ||
    entityType === "goods" ||
    entityType === "services"
  ) {
    const [
      existingItems,
      existingUnits,
      existingGroups,
      existingCats,
      existingGodowns,
      multiGodownFlag,
    ] = await Promise.all([
      stockMasters.listItems(scope),
      stockMasters.listUnits(scope),
      stockMasters.listStockGroups(scope),
      stockMasters.listStockCategories(scope),
      stockMasters.listGodowns(scope),
      isCompanyMultiGodownEnabled(scope),
    ]);
    const itemByName = new Map(
      existingItems.map((it) => [it.name.trim().toLowerCase(), it]),
    );
    const itemBySku = new Map(
      existingItems
        .filter((it) => it.sku?.trim())
        .map((it) => [it.sku!.trim().toLowerCase(), it]),
    );
    const unitBySymbol = new Map<string, UnitRow>();
    for (const u of existingUnits) {
      if (u.symbol?.trim()) unitBySymbol.set(u.symbol.trim().toUpperCase(), u);
      if (u.name?.trim()) {
        const nameKey = u.name.trim().toUpperCase();
        if (!unitBySymbol.has(nameKey)) unitBySymbol.set(nameKey, u);
      }
    }
    const godownByName = new Map(
      existingGodowns.map((g) => [g.name.trim().toLowerCase(), g]),
    );

    for (const row of validRows) {
      const name = (row.values["name"] ?? "").trim();
      if (!name) continue;
      const isService = entityType === "services" || row.values["itemType"] === "service";
      const unitSymbol = (row.values["unit"] || (isService ? "HRS" : "NOS"))
        .trim()
        .toUpperCase();
      let unit = unitBySymbol.get(unitSymbol) ?? existingUnits[0];
      if (!unit) {
        unit = await stockMasters.createUnit(scope, {
          name: unitSymbol,
          symbol: unitSymbol,
          uqc: unitSymbol.slice(0, 3),
          isSimple: true,
        });
        unitBySymbol.set(unitSymbol, unit);
      }

      const group = await resolveOrCreateGroupPath(
        scope,
        stockMasters,
        existingGroups,
        row.values["group"] || "Primary",
      );

      const category = await resolveOrCreateCategoryPath(
        scope,
        stockMasters,
        existingCats,
        row.values["category"],
      );

      const openingQtyVal = isService ? "0.0000" : row.values["openingQty"] || "0.0000";
      const buyingPriceVal =
        row.values["buyingPrice"]?.trim() ||
        row.values["openingRate"]?.trim() ||
        "0.00";
      const rawOpeningRate = row.values["openingRate"]?.trim() || "0.00";
      const openingRateVal =
        Number(rawOpeningRate) > 0
          ? rawOpeningRate
          : Number(openingQtyVal) > 0
            ? buyingPriceVal
            : rawOpeningRate;

      const godownName = (
        row.values["godownName"] ??
        row.values["godown"] ??
        ""
      ).trim();
      let matchedGodown = godownName
        ? godownByName.get(godownName.toLowerCase())
        : undefined;
      if (matchedGodown && (!matchedGodown.allowDirectStock || !matchedGodown.isActive)) {
        throw new Error(
          `Row ${row.rowNumber}: Cannot assign opening stock to container-only or inactive godown "${matchedGodown.name}".`,
        );
      }
      if (godownName && !matchedGodown) {
        // Mirror unit/group/category behavior: auto-create missing direct-stock standard godowns.
        matchedGodown = await stockMasters.createGodown(scope, {
          name: godownName,
          godownType: "standard",
          allowDirectStock: true,
          includeInStockReports: true,
          includeInAvailableStock: true,
          isDefault: godownByName.size === 0,
          isActive: true,
        });
        godownByName.set(matchedGodown.name.trim().toLowerCase(), matchedGodown);
      } else if (!godownName && !isService && Number(openingQtyVal) > 0) {
        if (multiGodownFlag || godownByName.size > 1) {
          throw new Error(
            `Row ${row.rowNumber}: Select a godown for every opening stock row with quantity > 0.`,
          );
        }
        matchedGodown = Array.from(godownByName.values()).find(
          (g) => g.isActive && g.allowDirectStock,
        );
      }

      const skuKey = (row.values["sku"] ?? "").trim().toLowerCase();
      const existing =
        (skuKey ? itemBySku.get(skuKey) : undefined) ??
        itemByName.get(name.toLowerCase());
      const unitConversions = extractUnitConversionsFromImportRow(
        row.values,
        unitBySymbol,
        unit.id,
      );
      const policy = resolveImportRowPolicy({
        resolution: rowResolutions?.[row.rowNumber],
        existingId: existing?.id,
        duplicateMode,
      });
      if (policy.action === "skip") {
        skipped += 1;
        continue;
      }
      const trackExpiryFlag = parseImportBoolean(
        row.values["expiryTracking"] || row.values["trackExpiry"],
        false,
      );
      const isBatchWiseFlag =
        parseImportBoolean(
          row.values["batchTracking"] || row.values["isBatchWise"],
          false,
        ) || trackExpiryFlag;
      const parsedShelfLife = row.values["shelfLifeDays"]
        ? Number.parseInt(row.values["shelfLifeDays"], 10)
        : NaN;
      const parsedExpiryAlert = row.values["expiryAlertDays"]
        ? Number.parseInt(row.values["expiryAlertDays"], 10)
        : NaN;
      const mfgDateRaw = (row.values["openingMfgDate"] ?? "").trim();
      const expDateRaw = (row.values["openingExpiryDate"] ?? "").trim();

      const itemInput = {
        name,
        sku: row.values["sku"] || null,
        alias: row.values["alias"] || null,
        brand: row.values["brand"] || null,
        description: row.values["description"] || null,
        itemType: isService ? ("service" as const) : ("stock" as const),
        stockGroupId: group?.id ?? null,
        stockCategoryId: category?.id ?? null,
        defaultGodownId: matchedGodown?.id ?? null,
        unitId: unit.id,
        unitConversions,
        hsnSac: row.values["hsnSac"] || null,
        gstRate: row.values["gstRate"] || "0.00",
        cessRate: row.values["cessRate"] || "0.00",
        taxInclusive: parseImportBoolean(row.values["taxInclusive"], false),
        isTaxInclusivePurchase: parseImportBoolean(
          row.values["isTaxInclusivePurchase"],
          false,
        ),
        reverseCharge: parseImportBoolean(row.values["reverseCharge"], false),
        openingQuantity: openingQtyVal,
        openingRate: openingRateVal,
        buyingPrice: buyingPriceVal,
        sellingPrice: row.values["sellingPrice"] || "0.00",
        mrp: row.values["mrp"] || null,
        barcode: row.values["barcode"] || null,
        isBatchWise: isBatchWiseFlag,
        trackExpiry: trackExpiryFlag,
        shelfLifeDays:
          Number.isFinite(parsedShelfLife) && parsedShelfLife > 0
            ? parsedShelfLife
            : null,
        expiryAlertDays:
          Number.isFinite(parsedExpiryAlert) && parsedExpiryAlert >= 0
            ? parsedExpiryAlert
            : 30,
        isSerialWise: parseImportBoolean(row.values["isSerialWise"], false),
        allowNegativeStock: parseImportBoolean(
          row.values["allowNegativeStock"],
          false,
        ),
        reorderLevel:
          row.values["reorderLevel"] || row.values["reorderMin"] || null,
        reorderMinOrderQty: row.values["reorderMinOrderQty"] || null,
        minimumOrderQty: row.values["reorderMinOrderQty"] || null,
        reorderMaxOrderQty:
          row.values["reorderMaxOrderQty"] || row.values["reorderMax"] || null,
        minStockLevel: row.values["reorderMin"] || null,
        maxStockLevel:
          row.values["reorderMaxOrderQty"] || row.values["reorderMax"] || null,
        godownId: matchedGodown?.id ?? null,
        openingBalances:
          !isService && Number(openingQtyVal) > 0
            ? [
                {
                  godownId: matchedGodown?.id ?? null,
                  batchName: row.values["openingBatch"]?.trim() || null,
                  manufacturingDate: /^\d{4}-\d{2}-\d{2}$/.test(mfgDateRaw)
                    ? mfgDateRaw
                    : null,
                  expiryDate: /^\d{4}-\d{2}-\d{2}$/.test(expDateRaw)
                    ? expDateRaw
                    : null,
                  quantity: openingQtyVal,
                  rate: openingRateVal,
                },
              ]
            : undefined,
        status: "active" as const,
        enforceSoftAck: policy.enforceSoftAck,
        acknowledgeSimilar: policy.acknowledgeSimilar,
        acknowledgedMatchIds: policy.acknowledgedMatchIds,
      };

      try {
        if (policy.action === "update" && policy.targetId) {
          await stockMasters.updateItem(scope, policy.targetId, itemInput);
          updated += 1;
          continue;
        }
        const createdItem = await stockMasters.createItem(scope, {
          ...itemInput,
          name: policy.autoRename ? `${name} (${row.rowNumber})` : name,
        });
        createdItemIds.push(createdItem.id);
        itemByName.set(createdItem.name.trim().toLowerCase(), createdItem);
        if (createdItem.sku) {
          itemBySku.set(createdItem.sku.trim().toLowerCase(), createdItem);
        }
        created += 1;
      } catch (err) {
        if (!captureRowError(row.rowNumber, name, err)) throw err;
      }
    }
  } else if (entityType === "price_lists") {
    const items = await stockMasters.listItems(scope);
    const itemByName = new Map(items.map((i) => [i.name.trim().toLowerCase(), i]));

    await withTenantTx(dbSql, scope.companyId, scope.userId, async (tx) => {
      const existingPls = await tx
        .select({ id: schema.priceList.id, name: schema.priceList.name })
        .from(schema.priceList)
        .where(eq(schema.priceList.companyId, scope.companyId));
      const plByName = new Map(
        existingPls.map((p) => [p.name.trim().toLowerCase(), p.id]),
      );

      for (const row of validRows) {
        const levelName = (row.values["priceLevel"] ?? "").trim();
        const itemName = (row.values["itemName"] ?? "").trim();
        if (!levelName || !itemName) continue;
        let plId = plByName.get(levelName.toLowerCase());
        if (!plId) {
          const [insPl] = await tx
            .insert(schema.priceList)
            .values({
              companyId: scope.companyId,
              name: levelName,
              applicableFrom: /^\d{4}-\d{2}-\d{2}$/.test(row.values["effectiveFrom"] ?? "")
                ? row.values["effectiveFrom"]!
                : scope.period.from,
              isActive: true,
              importJobId: jobId,
            })
            .returning({ id: schema.priceList.id });
          plId = insPl!.id;
          plByName.set(levelName.toLowerCase(), plId);
        }
        const matchedItem = itemByName.get(itemName.toLowerCase());
        await tx.insert(schema.priceListLine).values({
          companyId: scope.companyId,
          priceListId: plId,
          stockItemId: matchedItem?.id ?? null,
          stockItemName: itemName,
          rate: new Decimal(row.values["rate"] || "0").toFixed(2),
          discountPercent: row.values["discountPercent"]
            ? new Decimal(row.values["discountPercent"]).toFixed(2)
            : null,
          applicableFrom: /^\d{4}-\d{2}-\d{2}$/.test(row.values["effectiveFrom"] ?? "")
            ? row.values["effectiveFrom"]!
            : null,
          importJobId: jobId,
        });
        created += 1;
      }
    });
  } else if (entityType === "opening_stock") {
    const [items, godowns] = await Promise.all([
      stockMasters.listItems(scope),
      stockMasters.listGodowns(scope),
    ]);
    const itemByName = new Map(items.map((i) => [i.name.trim().toLowerCase(), i]));
    const godownByName = new Map(
      godowns.map((g) => [g.name.trim().toLowerCase(), g]),
    );

    const byItemId = new Map<
      string,
      {
        itemLabel: string;
        defaultRate: string;
        rows: Array<{ godownId: string | null; quantity: string; rate: string }>;
      }
    >();

    for (const row of validRows) {
      const itemName = (row.values["itemName"] ?? "").trim();
      const godownName = (row.values["godownName"] ?? "").trim();
      const item = itemByName.get(itemName.toLowerCase());
      const godown = godownByName.get(godownName.toLowerCase());
      if (!item) {
        throw new Error(`Row ${row.rowNumber}: Item "${itemName}" was not found.`);
      }
      if (item.itemType === "service") {
        throw new Error(
          `Row ${row.rowNumber}: Cannot import opening stock for Service item "${item.name}".`,
        );
      }
      if (!godown) {
        throw new Error(`Row ${row.rowNumber}: Godown "${godownName}" was not found.`);
      }
      if (!godown.allowDirectStock || !godown.isActive) {
        throw new Error(
          `Row ${row.rowNumber}: Godown "${godown.name}" is container-only or inactive and cannot hold stock.`,
        );
      }
      const entry = byItemId.get(item.id) ?? {
        itemLabel: item.name,
        defaultRate: row.values["rate"] || "0.00",
        rows: [],
      };
      entry.rows.push({
        godownId: godown.id,
        quantity: row.values["quantity"] || "0",
        rate: row.values["rate"] || "0.00",
      });
      byItemId.set(item.id, entry);
    }

    for (const [stockItemId, payload] of byItemId) {
      await syncOpeningStockByGodown(scope, {
        stockItemId,
        itemLabel: payload.itemLabel,
        defaultRate: payload.defaultRate,
        date: scope.period.from,
        rows: payload.rows,
      });
      updated += payload.rows.length;
    }
  }

  return {
    created,
    updated,
    skipped,
    warnings,
    createdItemIds,
    createdAccountIds,
    errorRows,
  };
}
