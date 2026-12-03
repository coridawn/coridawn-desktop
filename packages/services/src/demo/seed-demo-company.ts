import { and, eq, sql } from "drizzle-orm";
import { createSql, schema, withTenantTx } from "@indisoftpro/db";
import {
  createPurchaseOrder,
  approvePurchaseOrder,
  createGrn,
} from "../procurement";

const pgClient = createSql();

export const DEMO_COMPANY_SLUG = "demo-kaveri-supplies" as const;
export const DEMO_COMPANY_NAME =
  "Kaveri Industrial & Hardware Supplies Pvt. Ltd." as const;
export const DEMO_USER_EMAIL = "demo@coridawn.com" as const;
export const DEMO_USER_NAME = "Demo Reviewer" as const;
export const DEMO_STATE_CODE = "27" as const;

export interface DemoSeedResult {
  companyId: string;
  slug: string;
  userId: string;
  alreadySeeded: boolean;
}

async function ensureDemoUser(): Promise<string> {
  const existing = await pgClient<{ id: string }[]>`
    SELECT id FROM "user" WHERE email = ${DEMO_USER_EMAIL} LIMIT 1
  `;
  if (existing[0]?.id) {
    return existing[0].id;
  }
  const inserted = await pgClient<{ id: string }[]>`
    INSERT INTO "user" (id, name, email, email_verified, created_at, updated_at)
    VALUES (
      gen_random_uuid()::text,
      ${DEMO_USER_NAME},
      ${DEMO_USER_EMAIL},
      true,
      now(),
      now()
    )
    ON CONFLICT (email) DO UPDATE SET updated_at = now()
    RETURNING id
  `;
  return inserted[0]!.id;
}

export async function seedDemoCompany(): Promise<DemoSeedResult> {
  const userId = await ensureDemoUser();

  const existingCompany = await pgClient<{ id: string }[]>`
    SELECT id FROM company WHERE slug = ${DEMO_COMPANY_SLUG} LIMIT 1
  `;

  if (existingCompany[0]?.id) {
    const companyId = existingCompany[0].id;
    const itemCount = await pgClient<{ cnt: string }[]>`
      SELECT count(*)::text AS cnt FROM stock_item WHERE company_id = ${companyId}::uuid
    `;
    if (Number(itemCount[0]?.cnt ?? 0) >= 20) {
      return {
        companyId,
        slug: DEMO_COMPANY_SLUG,
        userId,
        alreadySeeded: true,
      };
    }
  }

  let companyId = existingCompany[0]?.id;
  if (!companyId) {
    const [comp] = await pgClient<{ id: string }[]>`
      INSERT INTO company (id, name, slug, state_code, gstin, created_at, updated_at)
      VALUES (
        gen_random_uuid(),
        ${DEMO_COMPANY_NAME},
        ${DEMO_COMPANY_SLUG},
        ${DEMO_STATE_CODE},
        '27AABCK1234F1Z5',
        now(),
        now()
      )
      RETURNING id
    `;
    companyId = comp!.id;

    await pgClient`
      INSERT INTO membership (id, company_id, user_id, role, is_active, created_at, updated_at)
      VALUES (gen_random_uuid(), ${companyId}::uuid, ${userId}, 'owner', true, now(), now())
      ON CONFLICT DO NOTHING
    `;
  }

  const scope = {
    companyId,
    userId,
    period: {
      key: "custom",
      from: "2026-04-01",
      to: "2027-03-31",
    } as const,
  };

  const { gMumbaiId, gPuneId, createdItems, supplierRows } = await withTenantTx(
    pgClient,
    companyId,
    userId,
    async (tx) => {
      // 1. Godowns (3)
      const [gMumbai] = await tx
        .insert(schema.godown)
        .values({
          companyId,
          name: "Mumbai Main Warehouse",
          code: "MUM-MAIN",
          isDefault: true,
        })
        .returning({ id: schema.godown.id });
      const [gPune] = await tx
        .insert(schema.godown)
        .values({
          companyId,
          name: "Pune Depot",
          code: "PUN-DEP",
        })
        .returning({ id: schema.godown.id });
      await tx.insert(schema.godown).values({
        companyId,
        name: "Shop Floor",
        code: "SHOP-FLR",
      });

      // 2. Units (6)
      const [uNos] = await tx
        .insert(schema.unit)
        .values({ companyId, name: "Numbers", symbol: "Nos" })
        .returning({ id: schema.unit.id });
      const [uKg] = await tx
        .insert(schema.unit)
        .values({ companyId, name: "Kilograms", symbol: "Kg" })
        .returning({ id: schema.unit.id });
      const [uBox] = await tx
        .insert(schema.unit)
        .values({ companyId, name: "Box of 12", symbol: "Box" })
        .returning({ id: schema.unit.id });
      const [uMtr] = await tx
        .insert(schema.unit)
        .values({ companyId, name: "Meters", symbol: "Mtr" })
        .returning({ id: schema.unit.id });
      const [uLtr] = await tx
        .insert(schema.unit)
        .values({ companyId, name: "Liters", symbol: "Ltr" })
        .returning({ id: schema.unit.id });
      const [uSet] = await tx
        .insert(schema.unit)
        .values({ companyId, name: "Sets", symbol: "Set" })
        .returning({ id: schema.unit.id });

      // 3. Stock Groups (5)
      const [sgFasteners] = await tx
        .insert(schema.stockGroup)
        .values({
          companyId,
          name: "Fasteners & Hardware",
          defaultValuationMethod: "weighted_average",
        })
        .returning({ id: schema.stockGroup.id });
      const [sgValves] = await tx
        .insert(schema.stockGroup)
        .values({
          companyId,
          name: "Industrial Valves & Pipes",
          defaultValuationMethod: "fifo",
        })
        .returning({ id: schema.stockGroup.id });
      const [sgElectrical] = await tx
        .insert(schema.stockGroup)
        .values({
          companyId,
          name: "Electrical & Switchgear",
          defaultValuationMethod: "weighted_average",
        })
        .returning({ id: schema.stockGroup.id });
      const [sgSafety] = await tx
        .insert(schema.stockGroup)
        .values({
          companyId,
          name: "Safety & PPE",
          defaultValuationMethod: "weighted_average",
        })
        .returning({ id: schema.stockGroup.id });
      const [sgServices] = await tx
        .insert(schema.stockGroup)
        .values({
          companyId,
          name: "Engineering Services",
          defaultValuationMethod: "weighted_average",
        })
        .returning({ id: schema.stockGroup.id });

      // 4. Stock Items (26 Goods + 4 Services = 30)
      const goodsSpecs: Array<{
        name: string;
        sku: string;
        hsn: string;
        gst: string;
        unitId: string;
        groupId: string;
        valMethod: "weighted_average" | "fifo";
        cost: string;
        sale: string;
        qty: string;
      }> = [
        {
          name: "SS 304 Hex Bolt M12x50",
          sku: "BLT-M12-50",
          hsn: "73181500",
          gst: "18.00",
          unitId: uNos!.id,
          groupId: sgFasteners!.id,
          valMethod: "weighted_average",
          cost: "18.00",
          sale: "26.00",
          qty: "500",
        },
        {
          name: "MS Washer M12 Zinc Plated",
          sku: "WSH-M12-ZN",
          hsn: "73182200",
          gst: "18.00",
          unitId: uNos!.id,
          groupId: sgFasteners!.id,
          valMethod: "weighted_average",
          cost: "3.50",
          sale: "6.00",
          qty: "1200",
        },
        {
          name: "High Tensile Anchor Bolt M16",
          sku: "ANC-M16-HT",
          hsn: "73181500",
          gst: "18.00",
          unitId: uBox!.id,
          groupId: sgFasteners!.id,
          valMethod: "weighted_average",
          cost: "420.00",
          sale: "560.00",
          qty: "40",
        },
        {
          name: "Brass Ball Valve 1 Inch",
          sku: "VLV-BR-25",
          hsn: "84818030",
          gst: "18.00",
          unitId: uNos!.id,
          groupId: sgValves!.id,
          valMethod: "fifo",
          cost: "340.00",
          sale: "480.00",
          qty: "85",
        },
        {
          name: "CI Gate Valve 2 Inch Flanged",
          sku: "VLV-CI-50",
          hsn: "84818030",
          gst: "18.00",
          unitId: uNos!.id,
          groupId: sgValves!.id,
          valMethod: "fifo",
          cost: "1850.00",
          sale: "2450.00",
          qty: "18",
        },
        {
          name: "Seamless MS Pipe 50mm Sch 40",
          sku: "PIP-MS-50",
          hsn: "73041910",
          gst: "18.00",
          unitId: uMtr!.id,
          groupId: sgValves!.id,
          valMethod: "fifo",
          cost: "520.00",
          sale: "690.00",
          qty: "150",
        },
        {
          name: "GI Elbow 90 Deg 1 Inch",
          sku: "ELB-GI-25",
          hsn: "73071900",
          gst: "18.00",
          unitId: uNos!.id,
          groupId: sgValves!.id,
          valMethod: "weighted_average",
          cost: "65.00",
          sale: "95.00",
          qty: "240",
        },
        {
          name: "3-Phase MCB 63A C-Curve",
          sku: "MCB-3P-63A",
          hsn: "85362010",
          gst: "18.00",
          unitId: uNos!.id,
          groupId: sgElectrical!.id,
          valMethod: "weighted_average",
          cost: "780.00",
          sale: "1050.00",
          qty: "32",
        },
        {
          name: "Armoured Copper Cable 4C 16sqmm",
          sku: "CBL-4C-16",
          hsn: "85444999",
          gst: "18.00",
          unitId: uMtr!.id,
          groupId: sgElectrical!.id,
          valMethod: "fifo",
          cost: "410.00",
          sale: "540.00",
          qty: "300",
        },
        {
          name: "Industrial Contactor 25A 230V",
          sku: "CNT-25A-230",
          hsn: "85364900",
          gst: "18.00",
          unitId: uNos!.id,
          groupId: sgElectrical!.id,
          valMethod: "weighted_average",
          cost: "620.00",
          sale: "850.00",
          qty: "24",
        },
        {
          name: "LED High Bay Light 150W IP65",
          sku: "LGT-HB-150",
          hsn: "94054090",
          gst: "18.00",
          unitId: uNos!.id,
          groupId: sgElectrical!.id,
          valMethod: "weighted_average",
          cost: "2100.00",
          sale: "2850.00",
          qty: "15",
        },
        {
          name: "Safety Helmet HDPE Yellow",
          sku: "PPE-HLM-YL",
          hsn: "65061090",
          gst: "12.00",
          unitId: uNos!.id,
          groupId: sgSafety!.id,
          valMethod: "weighted_average",
          cost: "145.00",
          sale: "210.00",
          qty: "120",
        },
        {
          name: "Steel Toe Safety Shoes Size 9",
          sku: "PPE-SHU-09",
          hsn: "64034000",
          gst: "12.00",
          unitId: uSet!.id,
          groupId: sgSafety!.id,
          valMethod: "weighted_average",
          cost: "680.00",
          sale: "950.00",
          qty: "45",
        },
        {
          name: "Nitrile Coated Work Gloves",
          sku: "PPE-GLV-NT",
          hsn: "61161000",
          gst: "12.00",
          unitId: uSet!.id,
          groupId: sgSafety!.id,
          valMethod: "weighted_average",
          cost: "55.00",
          sale: "85.00",
          qty: "200",
        },
        {
          name: "Welding Electrode 6013 3.15mm",
          sku: "WLD-6013-315",
          hsn: "83111000",
          gst: "18.00",
          unitId: uKg!.id,
          groupId: sgFasteners!.id,
          valMethod: "weighted_average",
          cost: "110.00",
          sale: "155.00",
          qty: "180",
        },
        {
          name: "Cutting Wheel 4 Inch Metal",
          sku: "ABR-CW-100",
          hsn: "68042210",
          gst: "18.00",
          unitId: uNos!.id,
          groupId: sgFasteners!.id,
          valMethod: "weighted_average",
          cost: "22.00",
          sale: "35.00",
          qty: "600",
        },
        {
          name: "Hydraulic Oil ISO VG 68",
          sku: "LUB-HYD-68",
          hsn: "27101980",
          gst: "18.00",
          unitId: uLtr!.id,
          groupId: sgValves!.id,
          valMethod: "fifo",
          cost: "195.00",
          sale: "265.00",
          qty: "210",
        },
        {
          name: "PTFE Thread Seal Tape 12mm",
          sku: "TAP-PTFE-12",
          hsn: "39191000",
          gst: "18.00",
          unitId: uNos!.id,
          groupId: sgValves!.id,
          valMethod: "weighted_average",
          cost: "14.00",
          sale: "25.00",
          qty: "400",
        },
        {
          name: "Digital Clamp Meter 600A",
          sku: "INS-CLM-600",
          hsn: "90303390",
          gst: "18.00",
          unitId: uNos!.id,
          groupId: sgElectrical!.id,
          valMethod: "fifo",
          cost: "1450.00",
          sale: "1990.00",
          qty: "10",
        },
        {
          name: "Industrial Exhaust Fan 18 Inch",
          sku: "FAN-EXH-18",
          hsn: "84145930",
          gst: "18.00",
          unitId: uNos!.id,
          groupId: sgElectrical!.id,
          valMethod: "weighted_average",
          cost: "2400.00",
          sale: "3200.00",
          qty: "8",
        },
        {
          name: "SS 316 Pressure Gauge 0-10 Bar",
          sku: "INS-PG-10B",
          hsn: "90262000",
          gst: "18.00",
          unitId: uNos!.id,
          groupId: sgValves!.id,
          valMethod: "fifo",
          cost: "480.00",
          sale: "680.00",
          qty: "25",
        },
        {
          name: "Cotton Industrial Rags Baled",
          sku: "CON-RAG-BL",
          hsn: "63101020",
          gst: "5.00",
          unitId: uKg!.id,
          groupId: sgSafety!.id,
          valMethod: "weighted_average",
          cost: "42.00",
          sale: "65.00",
          qty: "150",
        },
        {
          name: "Heavy Duty Degreaser 5L Can",
          sku: "CHM-DGR-5L",
          hsn: "34029099",
          gst: "18.00",
          unitId: uLtr!.id,
          groupId: sgSafety!.id,
          valMethod: "weighted_average",
          cost: "160.00",
          sale: "230.00",
          qty: "50",
        },
        {
          name: "Polyurethane Air Hose 8mm",
          sku: "PNU-HOS-08",
          hsn: "39173290",
          gst: "18.00",
          unitId: uMtr!.id,
          groupId: sgValves!.id,
          valMethod: "weighted_average",
          cost: "48.00",
          sale: "72.00",
          qty: "100",
        },
        {
          name: "Air Filter Regulator Lubricator 1/2",
          sku: "PNU-FRL-12",
          hsn: "84811000",
          gst: "18.00",
          unitId: uSet!.id,
          groupId: sgValves!.id,
          valMethod: "fifo",
          cost: "1250.00",
          sale: "1680.00",
          qty: "4",
        },
        {
          name: "VFD Drive 5.5KW 3-Phase",
          sku: "ELC-VFD-55",
          hsn: "85044090",
          gst: "28.00",
          unitId: uNos!.id,
          groupId: sgElectrical!.id,
          valMethod: "fifo",
          cost: "14500.00",
          sale: "18900.00",
          qty: "0",
        },
      ];

      const items: Array<{
        id: string;
        name: string;
        cost: string;
        gst: string;
      }> = [];
      for (const g of goodsSpecs) {
        const [item] = await tx
          .insert(schema.stockItem)
          .values({
            companyId,
            name: g.name,
            sku: g.sku,
            itemType: "goods",
            hsnSac: g.hsn,
            gstRate: g.gst,
            unitId: g.unitId,
            stockGroupId: g.groupId,
            valuationMethod: g.valMethod,
            standardCost: g.cost,
            defaultGodownId: gMumbai!.id,
            openingRate: g.cost,
            openingValue: (Number(g.qty) * Number(g.cost)).toFixed(2),
          })
          .returning({ id: schema.stockItem.id });
        if (item) {
          items.push({ id: item.id, name: g.name, cost: g.cost, gst: g.gst });
        }
      }

      const serviceSpecs = [
        {
          name: "Annual Plant Maintenance Contract",
          sku: "SVC-AMC-01",
          sac: "998719",
          sale: "45000.00",
        },
        {
          name: "Electrical Panel Commissioning",
          sku: "SVC-ELC-02",
          sac: "995461",
          sale: "18500.00",
        },
        {
          name: "Valve Calibration & Testing",
          sku: "SVC-VLV-03",
          sac: "998346",
          sale: "8500.00",
        },
        {
          name: "On-site Safety Audit",
          sku: "SVC-SAF-04",
          sac: "998399",
          sale: "12000.00",
        },
      ];
      for (const s of serviceSpecs) {
        await tx.insert(schema.stockItem).values({
          companyId,
          name: s.name,
          sku: s.sku,
          itemType: "service",
          hsnSac: s.sac,
          gstRate: "18.00",
          unitId: uNos!.id,
          stockGroupId: sgServices!.id,
        });
      }

      // 5. Suppliers
      const [apGroup] = await tx
        .select({ id: schema.accountGroup.id })
        .from(schema.accountGroup)
        .where(
          and(
            eq(schema.accountGroup.companyId, companyId),
            sql`lower(${schema.accountGroup.name}) LIKE '%creditor%' OR lower(${schema.accountGroup.name}) LIKE '%payable%'`,
          ),
        )
        .limit(1);

      const sups: Array<{ id: string; name: string }> = [];
      if (apGroup?.id) {
        const suppliers = [
          {
            name: "Sahyadri Fasteners & Metals",
            stateCode: "27",
            gstin: "27AABCS1111A1Z1",
          },
          {
            name: "Gujarat Valve & Fittings Co.",
            stateCode: "24",
            gstin: "24AABCG2222B1Z2",
          },
        ];
        for (const sup of suppliers) {
          const [row] = await tx
            .insert(schema.account)
            .values({
              companyId,
              accountGroupId: apGroup.id,
              name: sup.name,
              stateCode: sup.stateCode,
              gstin: sup.gstin,
            })
            .returning({ id: schema.account.id, name: schema.account.name });
          if (row) sups.push(row);
        }
      }

      return {
        gMumbaiId: gMumbai!.id,
        gPuneId: gPune!.id,
        createdItems: items,
        supplierRows: sups,
      };
    },
  );

  if (supplierRows.length > 0 && createdItems.length >= 2) {
    const po1 = await createPurchaseOrder(scope, {
      poDate: "2026-04-10",
      supplierAccountId: supplierRows[0]!.id,
      deliveryGodownId: gMumbaiId,
      submitForApproval: true,
      lines: [
        {
          stockItemId: createdItems[0]!.id,
          itemName: createdItems[0]!.name,
          orderedQty: "100",
          rate: createdItems[0]!.cost,
          gstRate: createdItems[0]!.gst,
        },
      ],
    });
    await approvePurchaseOrder(scope, po1.id);

    await createGrn(scope, {
      grnDate: "2026-04-15",
      supplierAccountId: supplierRows[0]!.id,
      purchaseOrderId: po1.id,
      godownId: gPuneId,
      lines: [
        {
          stockItemId: createdItems[0]!.id,
          itemName: createdItems[0]!.name,
          receivedQty: "100",
          acceptedQty: "100",
          rate: createdItems[0]!.cost,
        },
      ],
    });
  }

  return {
    companyId,
    slug: DEMO_COMPANY_SLUG,
    userId,
    alreadySeeded: false,
  };
}

export async function resetDemoCompany(): Promise<DemoSeedResult> {
  const existing = await pgClient<{ id: string; slug: string }[]>`
    SELECT id, slug FROM company WHERE slug = ${DEMO_COMPANY_SLUG} LIMIT 1
  `;
  if (existing[0]) {
    if (existing[0].slug !== DEMO_COMPANY_SLUG) {
      throw new Error("Refusing to reset non-demo company.");
    }
    await pgClient`
      DELETE FROM company WHERE id = ${existing[0].id}::uuid AND slug = ${DEMO_COMPANY_SLUG}
    `;
  }
  return seedDemoCompany();
}

export async function createDemoSession(
  userId: string,
  token: string,
  expiresAt: Date,
): Promise<void> {
  await pgClient`
    INSERT INTO session (id, expires_at, token, created_at, updated_at, user_id)
    VALUES (
      gen_random_uuid()::text,
      ${expiresAt},
      ${token},
      now(),
      now(),
      ${userId}
    )
  `;
}
