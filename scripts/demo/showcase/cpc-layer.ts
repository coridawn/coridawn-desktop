import Decimal from "decimal.js";
import { sql } from "drizzle-orm";
import type {
  IsoDate,
  ReportScope,
} from "../../../packages/contracts/src/index";
import {
  recordAuditLogInTx,
  withTenantTx,
  type createSql,
} from "../../../packages/db/src/index";
import {
  listAllocationCycleRuns,
  reclassifyVoucherLineAnalysis,
  runAllocationCycle,
  upsertStatisticalKeyValues,
} from "../../../packages/services/src/cpc/index";
import {
  closeOrCancelPurchaseOrder,
  createGrn,
  createPurchaseOrder,
} from "../../../packages/services/src/procurement/index";
import {
  actOnPoApproval,
  submitPoForApproval,
} from "../../../packages/services/src/procurement/release-strategy";
import { flowById } from "../../../packages/services/src/transactions/flows";
import { createTransactionService } from "../../../packages/services/src/transactions/index";
import {
  createCustomDashboardCard,
  saveHomeCanvasLayout,
} from "../../../packages/services/src/dashboard/canvas";
import { buildPresetLayout } from "../../../packages/services/src/dashboard/types";
import { emitNotificationEvent } from "../../../packages/services/src/notifications/index";
import { saveStudioReport } from "../../../packages/services/src/reports/studio";
import { SQL_STARTER_EXAMPLES } from "../../../packages/services/src/reports/studio-types";
import { withBusinessDate } from "../framework/clock";
import type { ShowcaseFoundationState } from "./foundation";

type Sql = ReturnType<typeof createSql>;

export interface ShowcaseCpcLayerResult {
  allocationMonthsRun: number;
  rentCycleRunCount: number;
  itCycleRunCount: number;
  lastRentSplitAmounts: Array<{ costCentreName: string; amount: string }>;
  needsAllocationVoucherIds: string[];
  reclassifiedVoucherLineId: string;
  splitVoucherIds: string[];
  budgetBreachVoucherId: string;
  openCommitmentPoId: string;
  poIdsByState: {
    slab1AutoApprovedBilled: string;
    slab2PendingL1: string;
    slab2FullyReceivedBilled: string;
    slab3Draft: string;
    slab3PendingL2: string;
    slab3Returned: string;
    slab3PartiallyReceivedOverridden: string;
    slab4ApprovedCommitment: string;
    slab4Cancelled: string;
    sodTestPo: string;
  };
  sodBlockedRecorded: boolean;
}

function listCurrentFyMonths(startDate: IsoDate, asOf: IsoDate): string[] {
  const out: string[] = [];
  let y = Number(startDate.slice(0, 4));
  let m = Number(startDate.slice(5, 7));
  const endY = Number(asOf.slice(0, 4));
  const endM = Number(asOf.slice(5, 7));
  while (y < endY || (y === endY && m <= endM)) {
    out.push(`${y}-${String(m).padStart(2, "0")}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return out;
}

function monthEndClamped(ym: string, asOf: IsoDate): IsoDate {
  const y = Number(ym.slice(0, 4));
  const m = Number(ym.slice(5, 7));
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const iso = `${ym}-${String(lastDay).padStart(2, "0")}` as IsoDate;
  return iso > asOf ? asOf : iso;
}

function addDays(iso: IsoDate, days: number): IsoDate {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10) as IsoDate;
}

export async function seedShowcaseCpcLayer(
  sqlClient: Sql,
  foundation: ShowcaseFoundationState,
): Promise<ShowcaseCpcLayerResult> {
  const txService = createTransactionService();
  const companyId = foundation.companyId;
  const ownerId = foundation.personasByKey.owner!.userId;
  const accountantId = foundation.personasByKey.senior_acc!.userId;
  const opsAdminId = foundation.personasByKey.ops_admin!.userId;
  const purchaseL1Id = foundation.personasByKey.purchase_l1!.userId;
  const storeKeeperId = foundation.personasByKey.store_keeper!.userId;
  const asOf = foundation.fyWindow.asOf;

  const ownerScope: ReportScope = {
    companyId,
    userId: ownerId,
    period: {
      key: "custom",
      from: foundation.fyWindow.currentFy.startDate,
      to: asOf,
    },
  };
  const accScope: ReportScope = { ...ownerScope, userId: accountantId };
  const adminScope: ReportScope = { ...ownerScope, userId: opsAdminId };
  const purchaseL1Scope: ReportScope = { ...ownerScope, userId: purchaseL1Id };
  const storeScope: ReportScope = { ...ownerScope, userId: storeKeeperId };

  const hdfcLedgerId =
    foundation.ledgersByName["Demo Bank - Current A/c 0041"]!;
  const rmPurId = foundation.ledgersByName["Raw Material Purchases"]!;
  const trdPurId = foundation.ledgersByName["Trading Goods Purchases"]!;

  // Load tax rate ID for 18%
  const tax18Rows = await withTenantTx(sqlClient, companyId, ownerId, (tx) =>
    tx.execute<{ id: string }>(sql`
      SELECT id::text FROM tax_rate
      WHERE company_id = ${companyId}::uuid
        AND rate = 18.00
        AND is_active = true
        AND is_reverse_charge = false
      LIMIT 1
    `),
  );
  const tax18Id = tax18Rows[0]?.id ?? null;

  // 1. Monthly SKF Values & Monthly Allocation Cycle Runs (unlocked Current FY months)
  const months = listCurrentFyMonths(
    foundation.fyWindow.currentFy.startDate,
    asOf,
  );
  let lastRentSplitAmounts: Array<{ costCentreName: string; amount: string }> =
    [];

  for (const [mIdx, ym] of months.entries()) {
    const runDate = monthEndClamped(ym, asOf);
    await withBusinessDate(runDate, async () => {
      await upsertStatisticalKeyValues(accScope, [
        // SQFT: 3000 / 1000 / 500 -> exact 2/3, 2/9, 1/9 split of ₹60,000 Rent
        {
          keyFigureId: foundation.skfsByCode.SQFT!,
          costCentreId: foundation.costCentresByCode["CC-PROD-WOOD"]!,
          periodMonth: ym,
          value: 3000,
        },
        {
          keyFigureId: foundation.skfsByCode.SQFT!,
          costCentreId: foundation.costCentresByCode["CC-SLS-SHOW"]!,
          periodMonth: ym,
          value: 1000,
        },
        {
          keyFigureId: foundation.skfsByCode.SQFT!,
          costCentreId: foundation.costCentresByCode["CC-SLS-CORP"]!,
          periodMonth: ym,
          value: 500,
        },
        // HEADCOUNT: 14 / 10 / 6 FTE
        {
          keyFigureId: foundation.skfsByCode.HEADCOUNT!,
          costCentreId: foundation.costCentresByCode["CC-PROD-BRASS"]!,
          periodMonth: ym,
          value: 14,
        },
        {
          keyFigureId: foundation.skfsByCode.HEADCOUNT!,
          costCentreId: foundation.costCentresByCode["CC-PROD-PACK"]!,
          periodMonth: ym,
          value: 10,
        },
        {
          keyFigureId: foundation.skfsByCode.HEADCOUNT!,
          costCentreId: foundation.costCentresByCode["CC-SLS-DIG"]!,
          periodMonth: ym,
          value: 6,
        },
        // MACHINE_HRS & ORDERS for dashboard richness
        {
          keyFigureId: foundation.skfsByCode.MACHINE_HRS!,
          costCentreId: foundation.costCentresByCode["CC-PROD-WOOD"]!,
          periodMonth: ym,
          value: 180 + mIdx * 5,
        },
        {
          keyFigureId: foundation.skfsByCode.MACHINE_HRS!,
          costCentreId: foundation.costCentresByCode["CC-PROD-BRASS"]!,
          periodMonth: ym,
          value: 140 + mIdx * 4,
        },
        {
          keyFigureId: foundation.skfsByCode.ORDERS!,
          costCentreId: foundation.costCentresByCode["CC-LOG-OUT"]!,
          periodMonth: ym,
          value: 95 + mIdx * 8,
        },
      ]);

      const rentCycleId = foundation.cyclesByName["Rent & Utilities (Area)"]!;
      const rentRun = await runAllocationCycle(accScope, {
        cycleId: rentCycleId,
        periodMonth: ym,
        idempotencyKey: `demo-rent-${ym}`,
      });
      const transfers = (
        rentRun.summaryJson as {
          transfers?: Array<{ toCostCentreName: string; amount: string }>;
        }
      )?.transfers;
      if (transfers) {
        lastRentSplitAmounts = transfers.map((t) => ({
          costCentreName: t.toCostCentreName,
          amount: t.amount,
        }));
      }

      const itCycleId =
        foundation.cyclesByName["IT & Accounts Support (Headcount)"]!;
      await runAllocationCycle(accScope, {
        cycleId: itCycleId,
        periodMonth: ym,
        idempotencyKey: `demo-it-${ym}`,
      });
    });
  }

  const rentRuns = await listAllocationCycleRuns(accScope, {
    cycleId: foundation.cyclesByName["Rent & Utilities (Area)"]!,
  });
  const itRuns = await listAllocationCycleRuns(accScope, {
    cycleId: foundation.cyclesByName["IT & Accounts Support (Headcount)"]!,
  });

  // 2. Post 5 unallocated Sample Courier vouchers, reclassify 1 -> leaving 4 in Needs Allocation
  const curYm = asOf.slice(0, 7);
  const needsAllocDate = monthEndClamped(curYm, addDays(asOf, -3));
  const needsAllocationVoucherIds: string[] = [];
  for (let i = 0; i < 5; i += 1) {
    const d = addDays(needsAllocDate, -i);
    const posted = await withBusinessDate(d, () =>
      txService.postFlow(accScope, {
        flow: flowById("adjustment"),
        partyAccountId: "",
        cashAccountId: "",
        toAccountId: "",
        date: d,
        narration: `Sample courier & packaging dispatch #${i + 1} (pending cost centre)`,
        reference: `SMP-UNALLOC-${i + 1}`,
        dueDate: null,
        creditPeriodDays: null,
        items: [],
        journal: [
          {
            accountId:
              foundation.ledgersByName["Sample Courier & Misc Expense"]!,
            debit: `${1800 + i * 350}.00`,
            credit: "0.00",
          },
          {
            accountId: hdfcLedgerId,
            debit: "0.00",
            credit: `${1800 + i * 350}.00`,
          },
        ],
        amount: `${1800 + i * 350}.00`,
        allocations: [],
        stock: [],
      }),
    );
    needsAllocationVoucherIds.push(posted.voucherId);
  }

  // Reclassify the 5th voucher line cleanly with audit trail
  const lineToReclassify = await withTenantTx(
    sqlClient,
    companyId,
    accountantId,
    (tx) =>
      tx.execute<{ id: string }>(sql`
        SELECT id::text FROM voucher_line
        WHERE company_id = ${companyId}::uuid
          AND voucher_id = ${needsAllocationVoucherIds[4]!}::uuid
          AND debit > 0
        LIMIT 1
      `),
  );
  const reclassifiedVoucherLineId = lineToReclassify[0]!.id;
  await withBusinessDate(asOf, () =>
    reclassifyVoucherLineAnalysis(accScope, {
      voucherLineId: reclassifiedVoucherLineId,
      reason: "Corporate gifting sample dispatch assigned to Corporate Sales",
      profitCentreId: foundation.profitCentresByCode["PC-B2B-CORP"]!,
      allocations: [
        {
          costCategoryId: foundation.primaryCategoryId,
          costCentreId: foundation.costCentresByCode["CC-SLS-CORP"]!,
          shareBasis: "percent",
          percent: "100.00",
        },
      ],
    }),
  );
  needsAllocationVoucherIds.pop();

  // 3. Two Multi-Centre Split Vouchers (60/40 Logistics & 3-Way Sales Display)
  const splitVoucherIds: string[] = [];
  const splitDate = addDays(asOf, -6);
  const split1 = await withBusinessDate(splitDate, () =>
    txService.postFlow(accScope, {
      flow: flowById("adjustment"),
      partyAccountId: "",
      cashAccountId: "",
      toAccountId: "",
      date: splitDate,
      narration: "60/40 Inbound-Outbound logistics shared transporter bill",
      reference: "SPLIT-60-40",
      dueDate: null,
      creditPeriodDays: null,
      items: [],
      journal: [
        {
          accountId: foundation.ledgersByName["Outbound Logistics & Courier"]!,
          debit: "20000.00",
          credit: "0.00",
          profitCentreId: foundation.profitCentresByCode["PC-D2C-ONLINE"]!,
          profitCentreSource: "user",
          costCentreAllocations: [
            {
              costCentreId: foundation.costCentresByCode["CC-LOG-IN"]!,
              shareBasis: "percent",
              percent: "60.00",
            },
            {
              costCentreId: foundation.costCentresByCode["CC-LOG-OUT"]!,
              shareBasis: "percent",
              percent: "40.00",
            },
          ],
        },
        { accountId: hdfcLedgerId, debit: "0.00", credit: "20000.00" },
      ],
      amount: "20000.00",
      allocations: [],
      stock: [],
    }),
  );
  splitVoucherIds.push(split1.voucherId);

  const split2 = await withBusinessDate(splitDate, () =>
    txService.postFlow(accScope, {
      flow: flowById("adjustment"),
      partyAccountId: "",
      cashAccountId: "",
      toAccountId: "",
      date: splitDate,
      narration: "3-Way equal festive display & brand merchandising expense",
      reference: "SPLIT-3WAY",
      dueDate: null,
      creditPeriodDays: null,
      items: [],
      journal: [
        {
          accountId: foundation.ledgersByName["Exhibition & Display Expense"]!,
          debit: "30000.00",
          credit: "0.00",
          profitCentreId: foundation.profitCentresByCode["PC-D2C-SHOW-POP"]!,
          profitCentreSource: "user",
          costCentreAllocations: [
            {
              costCentreId: foundation.costCentresByCode["CC-SLS-SHOW"]!,
              shareBasis: "percent",
              percent: "33.34",
            },
            {
              costCentreId: foundation.costCentresByCode["CC-SLS-DIG"]!,
              shareBasis: "percent",
              percent: "33.33",
            },
            {
              costCentreId: foundation.costCentresByCode["CC-SLS-CORP"]!,
              shareBasis: "percent",
              percent: "33.33",
            },
          ],
        },
        { accountId: hdfcLedgerId, debit: "0.00", credit: "30000.00" },
      ],
      amount: "30000.00",
      allocations: [],
      stock: [],
    }),
  );
  splitVoucherIds.push(split2.voucherId);

  // 4. Digital Marketing Budget Breach (₹62,000 vs ₹50,000 Nov budget cap) with override
  const breachDate = addDays(asOf, -2);
  const breachPosted = await withBusinessDate(breachDate, () =>
    txService.postFlow(accScope, {
      flow: flowById("adjustment"),
      partyAccountId: "",
      cashAccountId: "",
      toAccountId: "",
      date: breachDate,
      narration: "Diwali & Wedding peak Meta/Google performance ad sprint",
      reference: "ADS-BREACH-NOV",
      dueDate: null,
      creditPeriodDays: null,
      budgetOverrideReason:
        "Festive Diwali & Wedding Q3 campaign boost approved by MD",
      items: [],
      journal: [
        {
          accountId: foundation.ledgersByName["Digital & Performance Ads"]!,
          debit: "62000.00",
          credit: "0.00",
          profitCentreId: foundation.profitCentresByCode["PC-D2C-ONLINE"]!,
          profitCentreSource: "user",
          costCentreAllocations: [
            {
              costCentreId: foundation.costCentresByCode["CC-SLS-DIG"]!,
              shareBasis: "percent",
              percent: "100.00",
            },
          ],
        },
        { accountId: hdfcLedgerId, debit: "0.00", credit: "62000.00" },
      ],
      amount: "62000.00",
      allocations: [],
      stock: [],
    }),
  );

  // 5. Purchase Orders across ALL 4 Slabs & Lifecycle States + 3-Way Match + SoD Event
  const s01 = foundation.partiesByKey["S01"]!;
  const s02 = foundation.partiesByKey["S02"]!;
  const s04 = foundation.partiesByKey["S04"]!;
  const rm02 = foundation.itemsBySku["RM-02"]!;
  const rm04 = foundation.itemsBySku["RM-04"]!;
  const tr06 = foundation.itemsBySku["TR-06"]!;
  const pk01 = foundation.itemsBySku["PK-01"]!;
  const manesarId = foundation.godownsByKey.MANESAR_RM.id;
  const gurugramId = foundation.godownsByKey.GURUGRAM_FG.id;
  const poDate = addDays(asOf, -10);

  const submitDraftPo = async (
    scope: ReportScope,
    input: Parameters<typeof createPurchaseOrder>[1],
  ) => {
    const po = await createPurchaseOrder(scope, {
      ...input,
      submitForApproval: false,
    });
    await submitPoForApproval(scope, po.id);
    return po;
  };

  const approvePoSteps = async (poId: string, d: IsoDate) => {
    const s1 = await withBusinessDate(d, () =>
      actOnPoApproval(accScope, poId, {
        action: "approve",
        comment: "L1 verified",
      }),
    );
    if (s1.status !== "pending_approval") return s1;
    const s2 = await withBusinessDate(d, () =>
      actOnPoApproval(adminScope, poId, {
        action: "approve",
        comment: "L2 verified",
      }),
    );
    if (s2.status !== "pending_approval") return s2;
    return withBusinessDate(d, () =>
      actOnPoApproval(ownerScope, poId, {
        action: "approve",
        comment: "L3 Managing Director approved",
      }),
    );
  };

  // Slab 1 (<= ₹5,000 Auto-approved) -> GRN -> Matched Purchase Bill
  const poSlab1 = await withBusinessDate(poDate, () =>
    submitDraftPo(purchaseL1Scope, {
      poDate,
      expectedDeliveryDate: addDays(poDate, 5),
      supplierAccountId: s01.id,
      deliveryGodownId: manesarId,
      costCentreId: foundation.costCentresByCode["CC-PROD-PACK"]!,
      profitCentreId: foundation.profitCentresByCode["PC-D2C-ONLINE"]!,
      notes: "Slab 1 auto-approved small packaging replenishment",
      lines: [
        {
          stockItemId: pk01.id,
          itemName: pk01.name,
          hsnSac: pk01.hsnSac,
          unitSymbol: "Nos",
          orderedQty: "100",
          rate: "35.00",
          gstRate: "18.00",
          godownId: manesarId,
        },
      ],
    }),
  );
  const grnSlab1 = await withBusinessDate(addDays(poDate, 2), () =>
    createGrn(storeScope, {
      grnDate: addDays(poDate, 2),
      purchaseOrderId: poSlab1.id,
      supplierAccountId: s01.id,
      godownId: manesarId,
      supplierChallanNo: "DC-S1-01",
      lines: [
        {
          purchaseOrderId: poSlab1.id,
          purchaseOrderLineId: poSlab1.lines[0]!.id,
          stockItemId: pk01.id,
          itemName: pk01.name,
          unitSymbol: "Nos",
          godownId: manesarId,
          receivedQty: "100",
          acceptedQty: "100",
          rate: "35.00",
        },
      ],
    }),
  );
  await withBusinessDate(addDays(poDate, 3), () =>
    txService.postFlow(accScope, {
      flow: flowById("purchase"),
      partyAccountId: s01.id,
      cashAccountId: hdfcLedgerId,
      toAccountId: "",
      date: addDays(poDate, 3),
      narration: "Bill matched against Slab 1 PO & GRN",
      reference: "BILL-S1-001",
      dueDate: addDays(poDate, 33),
      creditPeriodDays: 30,
      items: [
        {
          key: "b1",
          accountId: rmPurId,
          description: pk01.name,
          quantity: "100",
          rate: "35.00",
          discount: "0.00",
          stockItemId: pk01.id,
          taxRateId: tax18Id,
        },
      ],
      journal: [],
      amount: "0.00",
      allocations: [],
      stock: [
        {
          stockItemId: pk01.id,
          stockItemName: pk01.name,
          godownId: manesarId,
          godownName: foundation.godownsByKey.MANESAR_RM.name,
          quantity: "100",
          unitSymbol: "Nos",
          rate: "35.00",
          amount: "3500.00",
          direction: "in",
        },
      ],
      procurement: {
        purchaseOrderId: poSlab1.id,
        grnIds: [grnSlab1.id],
        lines: [
          {
            itemKey: "b1",
            stockItemId: pk01.id,
            itemName: pk01.name,
            purchaseOrderLineId: poSlab1.lines[0]!.id,
            grnLineId: grnSlab1.lines[0]!.id,
            billedQty: "100",
            billedRate: "35.00",
          },
        ],
      },
    }),
  );

  // Slab 2 (₹5,000.01 – ₹25,000): (a) Pending L1, (b) Fully Received & Billed (within tolerance)
  const poSlab2Pending = await withBusinessDate(poDate, () =>
    submitDraftPo(purchaseL1Scope, {
      poDate,
      expectedDeliveryDate: addDays(poDate, 10),
      supplierAccountId: s02.id,
      deliveryGodownId: manesarId,
      costCentreId: foundation.costCentresByCode["CC-PROD-BRASS"]!,
      profitCentreId: foundation.profitCentresByCode["PC-D2C-SHOW"]!,
      notes: "Pending L1 approval from Assistant Manager",
      lines: [
        {
          stockItemId: rm04.id,
          itemName: rm04.name,
          hsnSac: rm04.hsnSac,
          unitSymbol: "Kg",
          orderedQty: "20",
          rate: "640.00",
          gstRate: "18.00",
          godownId: manesarId,
        },
      ],
    }),
  );

  const poSlab2Full = await withBusinessDate(poDate, () =>
    submitDraftPo(purchaseL1Scope, {
      poDate,
      expectedDeliveryDate: addDays(poDate, 5),
      supplierAccountId: s02.id,
      deliveryGodownId: manesarId,
      costCentreId: foundation.costCentresByCode["CC-PROD-WOOD"]!,
      profitCentreId: foundation.profitCentresByCode["PC-B2B-CORP"]!,
      notes: "Slab 2 PO for full GRN & 3-way match within 1% tolerance",
      lines: [
        {
          stockItemId: rm02.id,
          itemName: rm02.name,
          hsnSac: rm02.hsnSac,
          unitSymbol: "Mtr",
          orderedQty: "40",
          rate: "420.00",
          gstRate: "18.00",
          godownId: manesarId,
        },
      ],
    }),
  );
  await withBusinessDate(addDays(poDate, 1), () =>
    actOnPoApproval(accScope, poSlab2Full.id, {
      action: "approve",
      comment: "L1 approved Slab 2",
    }),
  );
  const grnSlab2Full = await withBusinessDate(addDays(poDate, 3), () =>
    createGrn(storeScope, {
      grnDate: addDays(poDate, 3),
      purchaseOrderId: poSlab2Full.id,
      supplierAccountId: s02.id,
      godownId: manesarId,
      supplierChallanNo: "DC-S2-02",
      lines: [
        {
          purchaseOrderId: poSlab2Full.id,
          purchaseOrderLineId: poSlab2Full.lines[0]!.id,
          stockItemId: rm02.id,
          itemName: rm02.name,
          unitSymbol: "Mtr",
          godownId: manesarId,
          receivedQty: "40",
          acceptedQty: "40",
          rate: "420.00",
        },
      ],
    }),
  );
  await withBusinessDate(addDays(poDate, 4), () =>
    txService.postFlow(accScope, {
      flow: flowById("purchase"),
      partyAccountId: s02.id,
      cashAccountId: hdfcLedgerId,
      toAccountId: "",
      date: addDays(poDate, 4),
      narration: "3-way match within 1% tolerance (₹422 vs ₹420)",
      reference: "BILL-S2-FULL",
      dueDate: addDays(poDate, 34),
      creditPeriodDays: 30,
      items: [
        {
          key: "b2",
          accountId: rmPurId,
          description: rm02.name,
          quantity: "40",
          rate: "422.00",
          discount: "0.00",
          stockItemId: rm02.id,
          taxRateId: tax18Id,
        },
      ],
      journal: [],
      amount: "0.00",
      allocations: [],
      stock: [
        {
          stockItemId: rm02.id,
          stockItemName: rm02.name,
          godownId: manesarId,
          godownName: foundation.godownsByKey.MANESAR_RM.name,
          quantity: "40",
          unitSymbol: "Mtr",
          rate: "422.00",
          amount: "16880.00",
          direction: "in",
        },
      ],
      procurement: {
        purchaseOrderId: poSlab2Full.id,
        grnIds: [grnSlab2Full.id],
        lines: [
          {
            itemKey: "b2",
            stockItemId: rm02.id,
            itemName: rm02.name,
            purchaseOrderLineId: poSlab2Full.lines[0]!.id,
            grnLineId: grnSlab2Full.lines[0]!.id,
            billedQty: "40",
            billedRate: "422.00",
          },
        ],
      },
    }),
  );

  // Slab 3 (₹25,000.01 – ₹1,00,000): Draft, Pending L2, Returned, Partially Received (variance override)
  const poSlab3Draft = await withBusinessDate(poDate, () =>
    createPurchaseOrder(purchaseL1Scope, {
      poDate,
      expectedDeliveryDate: addDays(poDate, 14),
      supplierAccountId: s04.id,
      deliveryGodownId: gurugramId,
      costCentreId: foundation.costCentresByCode["CC-SLS-SHOW"]!,
      profitCentreId: foundation.profitCentresByCode["PC-D2C-SHOW"]!,
      submitForApproval: false,
      notes: "Draft PO awaiting final supplier quote confirmation",
      lines: [
        {
          stockItemId: tr06.id,
          itemName: tr06.name,
          hsnSac: tr06.hsnSac,
          unitSymbol: "Nos",
          orderedQty: "25",
          rate: tr06.buyingPrice,
          gstRate: "18.00",
          godownId: gurugramId,
        },
      ],
    }),
  );

  const poSlab3PendingL2 = await withBusinessDate(poDate, () =>
    submitDraftPo(purchaseL1Scope, {
      poDate,
      expectedDeliveryDate: addDays(poDate, 12),
      supplierAccountId: s04.id,
      deliveryGodownId: gurugramId,
      costCentreId: foundation.costCentresByCode["CC-SLS-DIG"]!,
      profitCentreId: foundation.profitCentresByCode["PC-D2C-ONLINE"]!,
      notes: "L1 approved, pending L2 Senior Manager approval",
      lines: [
        {
          stockItemId: tr06.id,
          itemName: tr06.name,
          hsnSac: tr06.hsnSac,
          unitSymbol: "Nos",
          orderedQty: "50",
          rate: tr06.buyingPrice,
          gstRate: "18.00",
          godownId: gurugramId,
        },
      ],
    }),
  );
  await withBusinessDate(addDays(poDate, 1), () =>
    actOnPoApproval(accScope, poSlab3PendingL2.id, {
      action: "approve",
      comment: "L1 verified; routing to L2",
    }),
  );

  const poSlab3Returned = await withBusinessDate(poDate, () =>
    submitDraftPo(purchaseL1Scope, {
      poDate,
      expectedDeliveryDate: addDays(poDate, 15),
      supplierAccountId: s02.id,
      deliveryGodownId: manesarId,
      costCentreId: foundation.costCentresByCode["CC-PROD-BRASS"]!,
      profitCentreId: foundation.profitCentresByCode["PC-D2C-SHOW"]!,
      notes: "Returned to draft by L1 for rate renegotiation",
      lines: [
        {
          stockItemId: rm04.id,
          itemName: rm04.name,
          hsnSac: rm04.hsnSac,
          unitSymbol: "Kg",
          orderedQty: "70",
          rate: "660.00",
          gstRate: "18.00",
          godownId: manesarId,
        },
      ],
    }),
  );
  await withBusinessDate(addDays(poDate, 1), () =>
    actOnPoApproval(accScope, poSlab3Returned.id, {
      action: "cancel",
      comment: "Rejected: rate exceeds annual rate contract (₹640/Kg)",
    }),
  );

  const poSlab3Partial = await withBusinessDate(poDate, () =>
    submitDraftPo(purchaseL1Scope, {
      poDate,
      expectedDeliveryDate: addDays(poDate, 10),
      supplierAccountId: s02.id,
      deliveryGodownId: manesarId,
      costCentreId: foundation.costCentresByCode["CC-PROD-BRASS"]!,
      profitCentreId: foundation.profitCentresByCode["PC-B2B-CORP"]!,
      notes: "Partial GRN + 3-way match rate variance override",
      lines: [
        {
          stockItemId: rm04.id,
          itemName: rm04.name,
          hsnSac: rm04.hsnSac,
          unitSymbol: "Kg",
          orderedQty: "80",
          rate: "640.00",
          gstRate: "18.00",
          godownId: manesarId,
        },
      ],
    }),
  );
  await approvePoSteps(poSlab3Partial.id, addDays(poDate, 1));
  const grnSlab3Partial = await withBusinessDate(addDays(poDate, 4), () =>
    createGrn(storeScope, {
      grnDate: addDays(poDate, 4),
      purchaseOrderId: poSlab3Partial.id,
      supplierAccountId: s02.id,
      godownId: manesarId,
      supplierChallanNo: "DC-S3-PARTIAL",
      lines: [
        {
          purchaseOrderId: poSlab3Partial.id,
          purchaseOrderLineId: poSlab3Partial.lines[0]!.id,
          stockItemId: rm04.id,
          itemName: rm04.name,
          unitSymbol: "Kg",
          godownId: manesarId,
          receivedQty: "40",
          acceptedQty: "40",
          rate: "640.00",
        },
      ],
    }),
  );
  await withBusinessDate(addDays(poDate, 5), () =>
    txService.postFlow(accScope, {
      flow: flowById("purchase"),
      partyAccountId: s02.id,
      cashAccountId: hdfcLedgerId,
      toAccountId: "",
      date: addDays(poDate, 5),
      narration: "Partial bill with +4.7% brass market surcharge override",
      reference: "BILL-S3-PART",
      dueDate: addDays(poDate, 35),
      creditPeriodDays: 30,
      items: [
        {
          key: "b3",
          accountId: trdPurId,
          description: rm04.name,
          quantity: "40",
          rate: "670.00",
          discount: "0.00",
          stockItemId: rm04.id,
          taxRateId: tax18Id,
        },
      ],
      journal: [],
      amount: "0.00",
      allocations: [],
      stock: [
        {
          stockItemId: rm04.id,
          stockItemName: rm04.name,
          godownId: manesarId,
          godownName: foundation.godownsByKey.MANESAR_RM.name,
          quantity: "40",
          unitSymbol: "Kg",
          rate: "670.00",
          amount: "26800.00",
          direction: "in",
        },
      ],
      procurement: {
        purchaseOrderId: poSlab3Partial.id,
        grnIds: [grnSlab3Partial.id],
        overrideReason: "Emergency brass sheet spot surcharge approved by MD",
        lines: [
          {
            itemKey: "b3",
            stockItemId: rm04.id,
            itemName: rm04.name,
            purchaseOrderLineId: poSlab3Partial.lines[0]!.id,
            grnLineId: grnSlab3Partial.lines[0]!.id,
            billedQty: "40",
            billedRate: "670.00",
          },
        ],
      },
    }),
  );

  // Slab 4 (> ₹1,00,000): (a) Approved ₹2,40,000 Open Commitment on CC-SLS-DIG, (b) Cancelled
  const poSlab4Commitment = await withBusinessDate(poDate, () =>
    submitDraftPo(purchaseL1Scope, {
      poDate,
      expectedDeliveryDate: addDays(asOf, 14),
      supplierAccountId: s04.id,
      deliveryGodownId: gurugramId,
      costCentreId: foundation.costCentresByCode["CC-SLS-DIG"]!,
      profitCentreId: foundation.profitCentresByCode["PC-D2C-ONLINE"]!,
      budgetOverrideReason:
        "Q3 festive online inventory commitment approved by MD",
      notes: "₹2,40,000 open PO commitment against Digital Marketing",
      lines: [
        {
          stockItemId: tr06.id,
          itemName: tr06.name,
          hsnSac: tr06.hsnSac,
          unitSymbol: "Nos",
          orderedQty: "160",
          rate: "1500.00",
          gstRate: "18.00",
          godownId: gurugramId,
          costCentreId: foundation.costCentresByCode["CC-SLS-DIG"]!,
        },
      ],
    }),
  );
  await approvePoSteps(poSlab4Commitment.id, addDays(poDate, 1));

  const poSlab4Cancelled = await withBusinessDate(poDate, () =>
    submitDraftPo(purchaseL1Scope, {
      poDate,
      expectedDeliveryDate: addDays(poDate, 20),
      supplierAccountId: s04.id,
      deliveryGodownId: gurugramId,
      costCentreId: foundation.costCentresByCode["CC-PROD-FINISH"]!,
      profitCentreId: foundation.profitCentresByCode["PC-B2B-CORP"]!,
      notes: "Cancelled due to vendor Diwali SLA delay",
      lines: [
        {
          stockItemId: tr06.id,
          itemName: tr06.name,
          hsnSac: tr06.hsnSac,
          unitSymbol: "Nos",
          orderedQty: "80",
          rate: "1500.00",
          gstRate: "18.00",
          godownId: gurugramId,
        },
      ],
    }),
  );
  await withBusinessDate(addDays(poDate, 2), () =>
    closeOrCancelPurchaseOrder(
      ownerScope,
      poSlab4Cancelled.id,
      "cancel",
      "Vendor unable to meet Diwali delivery SLA",
    ),
  );

  // SoD Self-Approval Rejection Event: Senior Accountant creates PO & tries to self-approve -> blocked
  const sodTestPo = await withBusinessDate(poDate, () =>
    submitDraftPo(accScope, {
      poDate,
      expectedDeliveryDate: addDays(poDate, 7),
      supplierAccountId: s01.id,
      deliveryGodownId: manesarId,
      costCentreId: foundation.costCentresByCode["CC-PROD-PACK"]!,
      profitCentreId: foundation.profitCentresByCode["PC-B2B-CORP"]!,
      notes: "SoD enforcement verification PO",
      lines: [
        {
          stockItemId: pk01.id,
          itemName: pk01.name,
          hsnSac: pk01.hsnSac,
          unitSymbol: "Nos",
          orderedQty: "300",
          rate: "35.00",
          gstRate: "18.00",
          godownId: manesarId,
        },
      ],
    }),
  );
  let sodBlockedRecorded = false;
  try {
    await withBusinessDate(poDate, () =>
      actOnPoApproval(accScope, sodTestPo.id, {
        action: "approve",
        comment: "Attempted self-approval",
      }),
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.toLowerCase().includes("segregation of duties")) {
      await withBusinessDate(poDate, () =>
        withTenantTx(sqlClient, companyId, accountantId, (tx) =>
          recordAuditLogInTx(tx, {
            companyId,
            userId: accountantId,
            action: "PO_SOD_SELF_APPROVAL_BLOCKED",
            entityType: "purchase_order",
            entityId: sodTestPo.id,
            changes: {
              poNumber: sodTestPo.poNumber,
              reason: msg,
            },
          }),
        ),
      );
      sodBlockedRecorded = true;
    } else {
      throw err;
    }
  }
  await withBusinessDate(addDays(poDate, 1), () =>
    actOnPoApproval(ownerScope, sodTestPo.id, {
      action: "approve",
      comment: "Approved independently by MD after SoD block",
    }),
  );

  // 6. Seed P7 notifications + P8 Home Canvas custom card/layout + Report Studio saved reports
  await emitNotificationEvent(ownerScope, {
    eventType: "gst.return_due",
    category: "gst_compliance",
    severity: "warning",
    title: "GSTR-3B filing due in 4 days",
    body: "Monthly GSTR-3B return and GSTR-2B reconciliation are ready for final CA review.",
    link: "/gst/compliance",
    dedupeKey: `demo-gst-3b-due-${companyId}`,
    targetMinRole: "accountant",
  });
  await emitNotificationEvent(ownerScope, {
    eventType: "bank.statement_unmatched",
    category: "banking",
    severity: "info",
    title: "6 bank statement lines awaiting match",
    body: "Demo Bank Current A/c 0041 has 6 unmatched lines ready for reconciliation.",
    link: "/banking",
    dedupeKey: `demo-bank-unmatched-${companyId}`,
    targetMinRole: "accountant",
  });

  const { cardId: customCardId } = await createCustomDashboardCard(ownerScope, {
    title: "Monthly Sales by Customer",
    metricKey: "sales_total",
    aggregation: "sum",
    groupBy: "party",
    chartType: "bar",
    comparisonMode: "none",
    colSpan: 6,
    rowSpan: 2,
  });
  await saveHomeCanvasLayout(ownerScope, {
    presetKey: "owner",
    cards: [
      ...buildPresetLayout("owner"),
      {
        id: `custom-${customCardId}`,
        cardKey: customCardId,
        kind: "custom",
        col: 1,
        row: 20,
        colSpan: 6,
        rowSpan: 2,
      },
    ],
  });

  await saveStudioReport(ownerScope, {
    name: "Sales Revenue by Customer",
    description: "Posted sales invoices grouped by customer across FY.",
    mode: "visual",
    datasetKey: "invoices",
    specJson: {
      datasetKey: "invoices",
      dimension: "party_name",
      measureField: "total_amount",
      measureFn: "sum",
      chartType: "bar",
      limit: 50,
    },
    isShared: true,
  });
  await saveStudioReport(ownerScope, {
    name: "Top Customers by Posted Sales (SQL)",
    description: "Read-only guarded SQL query across reporting.rpt_invoices.",
    mode: "sql",
    sqlQuery: SQL_STARTER_EXAMPLES[0]!.sql,
    isShared: true,
  });

  void new Decimal(0);

  return {
    allocationMonthsRun: months.length,
    rentCycleRunCount: rentRuns.length,
    itCycleRunCount: itRuns.length,
    lastRentSplitAmounts,
    needsAllocationVoucherIds,
    reclassifiedVoucherLineId,
    splitVoucherIds,
    budgetBreachVoucherId: breachPosted.voucherId,
    openCommitmentPoId: poSlab4Commitment.id,
    poIdsByState: {
      slab1AutoApprovedBilled: poSlab1.id,
      slab2PendingL1: poSlab2Pending.id,
      slab2FullyReceivedBilled: poSlab2Full.id,
      slab3Draft: poSlab3Draft.id,
      slab3PendingL2: poSlab3PendingL2.id,
      slab3Returned: poSlab3Returned.id,
      slab3PartiallyReceivedOverridden: poSlab3Partial.id,
      slab4ApprovedCommitment: poSlab4Commitment.id,
      slab4Cancelled: poSlab4Cancelled.id,
      sodTestPo: sodTestPo.id,
    },
    sodBlockedRecorded,
  };
}
