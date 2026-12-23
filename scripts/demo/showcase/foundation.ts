import { randomBytes, randomUUID, scryptSync } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { eq, sql } from "drizzle-orm";
import Decimal from "decimal.js";
import type {
  IsoDate,
  ReportScope,
} from "../../../packages/contracts/src/index";
import {
  createDb,
  ensureCompanyMasters,
  recordAuditLogInTx,
  schema,
  seedHsnSacMaster,
  withTenantTx,
} from "../../../packages/db/src/index";
import type { createSql } from "../../../packages/db/src/index";
import {
  createAccountGroup,
  createLedger,
  setLedgerOpeningBalance,
} from "../../../packages/services/src/accounts/index";
import { createBankService } from "../../../packages/services/src/bank/index";
import { createChargeService } from "../../../packages/services/src/charges/index";
import {
  approveBudget,
  createAllocationCycle,
  createBudget,
  createCostCategory,
  createCostCentre,
  createProfitCentre,
  createRevisedBudgetVersion,
  createStatisticalKeyFigure,
  listCostCentres,
  listProfitCentres,
  saveAllocationTemplate,
  saveBudgetLines,
  setUserAnalysisAccess,
  updateAccountGroupAnalysisModes,
  updateCpcSettings,
} from "../../../packages/services/src/cpc/index";
import {
  createGstService,
  lookupGstin,
  registerMockGstinFixtures,
  type MockGstinFixture,
} from "../../../packages/services/src/gst/index";
import { createPartyService } from "../../../packages/services/src/parties/index";
import {
  savePoReleaseStrategy,
  updateProcurementSettings,
} from "../../../packages/services/src/procurement/index";
import { createStockMasters } from "../../../packages/services/src/stock/index";
import { toggleFavorite } from "../../../packages/services/src/nav-favorites";
import { withBusinessDate } from "../framework/clock";
import { createPrng, deterministicUuid } from "../framework/prng";
import {
  hasIncompleteDemoSeed,
  removeDemoCompany,
  resolveDemoOutputDir,
} from "../framework/safety";
import type { DemoCompanySpec, DemoFyWindow } from "../framework/types";
import {
  ARANYA_LOGO_DATA_URI,
  DEMO_PERSONAS,
  SHOWCASE_GODOWNS,
  SHOWCASE_ITEMS,
  SHOWCASE_PARTIES,
  SHOWCASE_STOCK_GROUPS,
  SPARE_PRESENTER_GSTINS,
  type GodownKey,
  type StockGroupKey,
} from "./catalog-data";

type Sql = ReturnType<typeof createSql>;

export interface ShowcaseFoundationState {
  companyId: string;
  companyName: string;
  gstin: string;
  fyWindow: DemoFyWindow;
  scope: ReportScope;
  priorScope: ReportScope;
  personasByKey: Record<
    string,
    { userId: string; email: string; name: string; role: string }
  >;
  godownsByKey: Record<GodownKey, { id: string; name: string }>;
  unitsBySymbol: Record<string, string>;
  stockGroupsByKey: Record<StockGroupKey, string>;
  itemsBySku: Record<
    string,
    {
      id: string;
      name: string;
      hsnSac: string;
      gstRate: string;
      buyingPrice: string;
      sellingPrice: string;
      unitId: string;
      itemType: "stock" | "service";
      isSerialWise: boolean;
      isBatchWise: boolean;
    }
  >;
  groupsByReservedKey: Record<string, string>;
  ledgersByName: Record<string, string>;
  partiesByKey: Record<
    string,
    { id: string; name: string; side: "debtor" | "creditor"; stateCode: string }
  >;
  bankAccountsByKey: Record<
    string,
    { id: string; ledgerAccountId: string; name: string }
  >;
  segmentsByCode: Record<string, string>;
  profitCentresByCode: Record<string, string>;
  costCentresByCode: Record<string, string>;
  primaryCategoryId: string;
  projectCategoryId: string;
  skfsByCode: Record<string, string>;
  cyclesByName: Record<string, string>;
  budgetsByKey: Record<string, string>;
  chargesByName: Record<string, string>;
}

function hashDemoPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const key = scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${key}`;
}

function resolveShowcasePassword(email: string): string {
  const envPw = process.env.DEMO_PASSWORD?.trim();
  if (envPw && envPw.length >= 8) return envPw;
  // Ephemeral random password generated per seed run, stored only in gitignored local file
  const token = randomBytes(9).toString("base64url");
  return `Aranya!${email.split("@")[0]?.slice(0, 4) ?? "demo"}_${token}`;
}

export async function seedShowcaseFoundation(
  sqlClient: Sql,
  spec: DemoCompanySpec,
  fyWindow: DemoFyWindow,
  seed = 20250401,
): Promise<ShowcaseFoundationState> {
  const db = createDb();
  const stockMasters = createStockMasters();
  const partyService = createPartyService();
  const bankService = createBankService();
  const chargeService = createChargeService();
  const gstService = createGstService();
  const prng = createPrng(seed, spec.slug);

  if (await hasIncompleteDemoSeed(sqlClient, spec.companyId)) {
    await removeDemoCompany(sqlClient, spec);
  }

  // Always rebuild cleanly if stale demo row exists for deterministic ID
  const existingCompany = await sqlClient<{ id: string }[]>`
    SELECT id::text FROM company WHERE id = ${spec.companyId}::uuid LIMIT 1
  `;
  if (existingCompany[0]) {
    await removeDemoCompany(sqlClient, spec);
  }

  return withBusinessDate(
    fyWindow.priorFy.startDate,
    async () => {
      const priorShort = `${fyWindow.priorFy.startDate.slice(2, 4)}-${fyWindow.priorFy.endDate.slice(2, 4)}`;
      const currentShort = `${fyWindow.currentFy.startDate.slice(2, 4)}-${fyWindow.currentFy.endDate.slice(2, 4)}`;
      const companyId = spec.companyId;
      const personasByKey: ShowcaseFoundationState["personasByKey"] = {};
      const credentialsDump: Array<{
        key: string;
        name: string;
        email: string;
        role: string;
        designation: string;
        password: string;
        userId: string;
      }> = [];

      // 1. Seed Users & Better Auth Accounts
      const nowDate = new Date(`${fyWindow.priorFy.startDate}T09:00:00+05:30`);
      for (const persona of DEMO_PERSONAS) {
        const userId = deterministicUuid("user", persona.email);
        const password = resolveShowcasePassword(persona.email);
        const hashed = hashDemoPassword(password);

        const existingUser = await sqlClient<{ id: string }[]>`
          SELECT id FROM "user" WHERE LOWER(email) = LOWER(${persona.email}) LIMIT 1
        `;
        const resolvedUserId = existingUser[0]?.id ?? userId;
        if (existingUser[0]) {
          await sqlClient`
            UPDATE "user"
            SET name = ${persona.name}, email_verified = ${nowDate.toISOString()}::timestamptz, updated_at = ${nowDate.toISOString()}::timestamptz
            WHERE id = ${resolvedUserId}
          `;
        } else {
          await db.insert(schema.user).values({
            id: resolvedUserId,
            name: persona.name,
            email: persona.email,
            emailVerified: nowDate,
            createdAt: nowDate,
            updatedAt: nowDate,
          });
          await db.insert(schema.authAccount).values({
            id: deterministicUuid("auth_account", persona.email),
            userId: resolvedUserId,
            accountId: persona.email,
            providerId: "credential",
            password: hashed,
            createdAt: nowDate,
            updatedAt: nowDate,
          });
        }

        personasByKey[persona.key] = {
          userId: resolvedUserId,
          email: persona.email,
          name: persona.name,
          role: persona.role,
        };
        credentialsDump.push({
          key: persona.key,
          name: persona.name,
          email: persona.email,
          role: persona.role,
          designation: persona.designation,
          password,
          userId: resolvedUserId,
        });
      }

      // Persist local credentials manifest inside gitignored file
      const demoDir = resolveDemoOutputDir();
      mkdirSync(demoDir, { recursive: true });
      writeFileSync(
        resolve(demoDir, ".credentials.local.json"),
        JSON.stringify(
          {
            companySlug: spec.slug,
            companyId,
            companyName: spec.companyName,
            gstin: spec.gstin,
            generatedAt: nowDate.toISOString(),
            note: "Synthetic demo credentials ONLY. Never use in production.",
            personas: credentialsDump,
          },
          null,
          2,
        ),
        "utf8",
      );

      const ownerUserId = personasByKey.owner!.userId;
      const scope: ReportScope = {
        companyId,
        userId: ownerUserId,
        period: {
          key: "custom",
          from: fyWindow.currentFy.startDate,
          to: fyWindow.asOf,
        },
      };
      const priorScope: ReportScope = {
        companyId,
        userId: ownerUserId,
        period: {
          key: "custom",
          from: fyWindow.priorFy.startDate,
          to: fyWindow.priorFy.endDate,
        },
      };

      // 2. Provision Company, Memberships, Scale Subscription & Fiscal Years
      await sqlClient`
        INSERT INTO plan (name, display_name)
        VALUES ('scale', 'Scale')
        ON CONFLICT (name) DO NOTHING
      `;
      const [scalePlan] = await sqlClient<{ id: string }[]>`
        SELECT id::text AS id FROM plan WHERE name = 'scale' LIMIT 1
      `;

      await db.insert(schema.company).values({
        id: companyId,
        legalName: spec.companyName,
        tradeName: "Aranya Crafts & Gifting",
        ownerUserId,
        businessType: "pvt_ltd",
        multiGodownEnabled: true,
        gstin: spec.gstin,
        pan: "AABCA4128M",
        stateCode: "06",
        address: "Unit 14, Artisan Arcade, Sector 29",
        city: "Gurugram",
        pincode: "122001",
        website: "https://aranya.demo.example",
        email: "hello@aranya.demo.example",
        phone: "+919800000100",
        currency: "INR",
        numberFormat: "indian",
        booksBeginDate: fyWindow.priorFy.startDate,
        logoUrl: ARANYA_LOGO_DATA_URI,
        logoSeed: spec.slug,
        importSource: "fresh",
        isDemo: true,
        gstRegistrationType: "regular",
        bankName: "Demo Bank Ltd",
        bankAccountHolder: spec.companyName,
        bankAccountNumber: "50200041008812",
        bankIfsc: "DEMO0000412",
        bankBranch: "Sector 29 Gurugram",
        upiId: "aranyacrafts@demobank",
        signatoryName: "Arjun Mehta",
        invoicePrefix: `INV/${currentShort}/`,
        ewayThreshold: "50000.00",
        poApprovalEnabled: true,
        poApprovalThreshold: "5000.00",
        grnAccrualEnabled: true,
        threeWayMatchQtyTolerancePct: "2.00",
        threeWayMatchRateTolerancePct: "1.00",
        createdAt: nowDate,
        updatedAt: nowDate,
      });

      for (const p of DEMO_PERSONAS) {
        await db.insert(schema.membership).values({
          companyId,
          userId: personasByKey[p.key]!.userId,
          role: p.role,
          isActive: true,
          createdAt: nowDate,
          updatedAt: nowDate,
        });
      }

      if (scalePlan) {
        await db.insert(schema.subscription).values({
          companyId,
          planId: scalePlan.id,
          interval: "yearly",
          status: "active",
          currentPeriodStart: nowDate,
          currentPeriodEnd: new Date("2030-03-31T18:29:59Z"),
          createdAt: nowDate,
          updatedAt: nowDate,
        });
      }

      // 3. Seed HSN Directory (skip redundant upsert if global master table is already populated) + Initial Fiscal Years + Company Masters
      const existingHsn = await sqlClient<{ cnt: number }[]>`
        SELECT COUNT(*)::int AS cnt FROM hsn_sac_master
      `;
      if ((existingHsn[0]?.cnt ?? 0) === 0) {
        await seedHsnSacMaster(sqlClient);
      }

      let priorFyId = "";
      let currentFyId = "";
      await withTenantTx(sqlClient, companyId, ownerUserId, async (tx) => {
        const [pFy] = await tx
          .insert(schema.fiscalYear)
          .values({
            companyId,
            name: fyWindow.priorFy.name,
            startDate: fyWindow.priorFy.startDate,
            endDate: fyWindow.priorFy.endDate,
            isClosed: false,
            createdAt: nowDate,
            updatedAt: nowDate,
          })
          .returning({ id: schema.fiscalYear.id });
        priorFyId = pFy!.id;

        const [cFy] = await tx
          .insert(schema.fiscalYear)
          .values({
            companyId,
            name: fyWindow.currentFy.name,
            startDate: fyWindow.currentFy.startDate,
            endDate: fyWindow.currentFy.endDate,
            isClosed: false,
            createdAt: nowDate,
            updatedAt: nowDate,
          })
          .returning({ id: schema.fiscalYear.id });
        currentFyId = cFy!.id;

        await ensureCompanyMasters({ tx, companyId, userId: ownerUserId });

        // Numbering sequences per FY
        const seqDefs: Array<[string, string]> = [
          ["sales", "INV"],
          ["purchase", "PUR"],
          ["receipt", "RCT"],
          ["payment", "PMT"],
          ["journal", "JRN"],
          ["contra", "CTR"],
          ["credit_note", "CN"],
          ["debit_note", "DN"],
          ["delivery_note", "DC"],
          ["receipt_note", "GRN"],
          ["purchase_order", "PO"],
          ["stock_journal", "STK"],
        ];
        for (const [vType, pref] of seqDefs) {
          for (const [fyId, fyCode] of [
            [priorFyId, priorShort],
            [currentFyId, currentShort],
          ] as const) {
            await tx
              .insert(schema.numberingSequence)
              .values({
                companyId,
                fiscalYearId: fyId,
                voucherType: vType,
                prefix: `${pref}/${fyCode}/`,
                currentValue: 0,
                padding: 4,
              })
              .onConflictDoNothing();
          }
        }

        await recordAuditLogInTx(tx, {
          companyId,
          userId: ownerUserId,
          action: "DEMO_SEED_STARTED",
          entityType: "demo_seed",
          entityId: companyId,
          changes: {
            slug: spec.slug,
            asOf: fyWindow.asOf,
            seed,
          },
        });
      });

      // 4. Configure Procurement Release Strategy & GST Settings
      await updateProcurementSettings(scope, {
        poApprovalEnabled: true,
        poApprovalThreshold: "5000.00",
        grnAccrualEnabled: true,
        threeWayMatchQtyTolerancePct: "2.00",
        threeWayMatchRateTolerancePct: "1.00",
      });

      await savePoReleaseStrategy(scope, {
        name: "Aranya 4-Tier PO Release Strategy",
        isActive: true,
        allowSelfApproval: false,
        slabs: [
          {
            id: prng.uuid("slab-auto"),
            label: "Auto-approve up to ₹5,000",
            minAmount: "0.00",
            maxAmount: "5000.00",
            steps: [],
          },
          {
            id: prng.uuid("slab-l1"),
            label: "L1 Purchase Manager (₹5,000 – ₹50,000)",
            minAmount: "5000.01",
            maxAmount: "50000.00",
            steps: [
              {
                stepOrder: 1,
                label: "Assistant Manager Purchase",
                approverRole: "accountant",
              },
            ],
          },
          {
            id: prng.uuid("slab-l2"),
            label: "L1 + L2 Operations Approval (₹50,000 – ₹2,50,000)",
            minAmount: "50000.01",
            maxAmount: "250000.00",
            steps: [
              {
                stepOrder: 1,
                label: "Assistant Manager Purchase",
                approverRole: "accountant",
              },
              {
                stepOrder: 2,
                label: "Senior Manager Operations",
                approverRole: "admin",
              },
            ],
          },
          {
            id: prng.uuid("slab-l3"),
            label: "Full MD Escalation (Above ₹2,50,000)",
            minAmount: "250000.01",
            maxAmount: null,
            steps: [
              {
                stepOrder: 1,
                label: "Assistant Manager Purchase",
                approverRole: "accountant",
              },
              {
                stepOrder: 2,
                label: "Senior Manager Operations",
                approverRole: "admin",
              },
              {
                stepOrder: 3,
                label: "Managing Director Approval",
                approverRole: "owner",
              },
            ],
          },
        ],
      });

      await gstService.saveSettings(scope, {
        einvoiceApplicable: true,
        einvoiceThreshold: "50000000.00",
        ewayApplicable: true,
        ewayThreshold: "50000.00",
        thresholdSource: "CBIC Notification (Synthetic Demo)",
        irpGstin: spec.gstin,
        irpUsername: "ARANYA_DEMO_IRP",
        sandboxMode: "mock",
      });

      // 5. Configure CPC Settings, Reporting Segments, Profit & Cost Centres
      await updateCpcSettings(scope, {
        costProfitCentresEnabled: true,
        trackCostCentres: true,
        trackProfitCentres: true,
        trackCostCategories: true,
        allowMultiCentreSplits: true,
        budgetControlMode: "warn",
        cpcApplyFromDate: fyWindow.currentFy.startDate,
      });

      const segmentsByCode: Record<string, string> = {};
      await withTenantTx(sqlClient, companyId, ownerUserId, async (tx) => {
        for (const [idx, seg] of [
          {
            code: "D2C",
            name: "Direct-to-Consumer",
            desc: "Retail showroom & direct ecommerce",
          },
          {
            code: "B2B",
            name: "Business-to-Business",
            desc: "Corporate gifting & trade wholesale",
          },
        ].entries()) {
          const [row] = await tx
            .insert(schema.reportingSegment)
            .values({
              companyId,
              code: seg.code,
              name: seg.name,
              description: seg.desc,
              active: true,
              sortOrder: idx + 1,
            })
            .returning({ id: schema.reportingSegment.id });
          segmentsByCode[seg.code] = row!.id;
        }
      });

      const profitCentresByCode: Record<string, string> = {};
      const pcTreeDefs: Array<{
        code: string;
        name: string;
        parentCode?: string;
        segmentCode?: string;
        ownerKey?: string;
        gstin?: string;
      }> = [
        {
          code: "PC-CHAN-D2C",
          name: "D2C Consumer Channels",
          segmentCode: "D2C",
        },
        {
          code: "PC-CHAN-B2B",
          name: "B2B Enterprise & Trade",
          segmentCode: "B2B",
        },
        {
          code: "PC-D2C-SHOW",
          name: "Retail Showroom",
          parentCode: "PC-CHAN-D2C",
          segmentCode: "D2C",
          ownerKey: "sales_exec",
          gstin: spec.gstin ?? undefined,
        },
        {
          code: "PC-D2C-SHOW-POP",
          name: "Pop-Up & Festive Kiosks",
          parentCode: "PC-D2C-SHOW",
          segmentCode: "D2C",
        },
        {
          code: "PC-D2C-ONLINE",
          name: "Online D2C",
          parentCode: "PC-CHAN-D2C",
          segmentCode: "D2C",
          ownerKey: "senior_acc",
        },
        {
          code: "PC-D2C-MARKET",
          name: "Marketplace Partner Portals",
          parentCode: "PC-D2C-ONLINE",
          segmentCode: "D2C",
        },
        {
          code: "PC-B2B-CORP",
          name: "Corporate B2B Gifting",
          parentCode: "PC-CHAN-B2B",
          segmentCode: "B2B",
          ownerKey: "owner",
        },
        {
          code: "PC-B2B-CORP-BESPOKE",
          name: "Bespoke Engraving Programs",
          parentCode: "PC-B2B-CORP",
          segmentCode: "B2B",
        },
        {
          code: "PC-B2B-DIST",
          name: "Distributors & Wholesale",
          parentCode: "PC-CHAN-B2B",
          segmentCode: "B2B",
          ownerKey: "ops_admin",
        },
        {
          code: "PC-B2B-DIST-N",
          name: "North India Dealers (Okhla)",
          parentCode: "PC-B2B-DIST",
          segmentCode: "B2B",
        },
        {
          code: "PC-B2B-DIST-SW",
          name: "South & West Dealers",
          parentCode: "PC-B2B-DIST",
          segmentCode: "B2B",
        },
        {
          code: "PC-EXPORT-SEZ",
          name: "SEZ & Custom Export Programs",
          parentCode: "PC-CHAN-B2B",
          segmentCode: "B2B",
        },
      ];

      for (const [idx, pcDef] of pcTreeDefs.entries()) {
        const created = await createProfitCentre(scope, {
          code: pcDef.code,
          name: pcDef.name,
          parentId: pcDef.parentCode
            ? profitCentresByCode[pcDef.parentCode]
            : null,
          segmentId: pcDef.segmentCode
            ? segmentsByCode[pcDef.segmentCode]
            : null,
          ownerUserId: pcDef.ownerKey
            ? personasByKey[pcDef.ownerKey]!.userId
            : null,
          gstin: pcDef.gstin ?? null,
          status: "active",
          sortOrder: idx + 1,
        });
        profitCentresByCode[pcDef.code] = created.id;
      }

      const existingPcs = await listProfitCentres(scope);
      const unassignedPc = existingPcs.find((p) => p.isSystem);
      if (unassignedPc) profitCentresByCode["UNASSIGNED"] = unassignedPc.id;

      await updateCpcSettings(scope, {
        defaultProfitCentreId: profitCentresByCode["PC-B2B-CORP"]!,
      });

      // Cost Categories: Primary Department (auto-ensured) + Secondary Campaign/Project
      const existingCats = await withTenantTx(
        sqlClient,
        companyId,
        ownerUserId,
        (tx) =>
          tx.execute<{ id: string; is_primary: boolean }>(sql`
          SELECT id::text, is_primary FROM cost_category WHERE company_id = ${companyId}::uuid
        `),
      );
      const primaryCategoryId = existingCats.find((c) => c.is_primary)!.id;
      const projectCat = await createCostCategory(scope, {
        code: "PROJECT",
        name: "Campaign / Project",
        active: true,
        sortOrder: 2,
      });
      const projectCategoryId = projectCat.id;

      const costCentresByCode: Record<string, string> = {};
      const deptCcDefs: Array<{
        code: string;
        name: string;
        parentCode?: string;
        type:
          | "production"
          | "service"
          | "administration"
          | "selling"
          | "project"
          | "other";
        defaultPc?: string;
        ownerKey?: string;
      }> = [
        // Production subtree (11 nodes -> Devendra Sharma restricted here)
        {
          code: "CC-PROD",
          name: "Production",
          type: "production",
          defaultPc: "PC-B2B-CORP",
          ownerKey: "prod_head",
        },
        {
          code: "CC-PROD-WOOD",
          name: "Woodworking",
          parentCode: "CC-PROD",
          type: "production",
          defaultPc: "PC-B2B-CORP",
          ownerKey: "prod_head",
        },
        {
          code: "CC-PROD-WOOD-CARV",
          name: "Hand Carving Cell",
          parentCode: "CC-PROD-WOOD",
          type: "production",
          defaultPc: "PC-B2B-CORP",
          ownerKey: "prod_head",
        },
        {
          code: "CC-PROD-WOOD-TURN",
          name: "Wood Turning & Joinery",
          parentCode: "CC-PROD-WOOD",
          type: "production",
          defaultPc: "PC-B2B-CORP",
          ownerKey: "prod_head",
        },
        {
          code: "CC-PROD-BRASS",
          name: "Brass Casting",
          parentCode: "CC-PROD",
          type: "production",
          defaultPc: "PC-D2C-SHOW",
          ownerKey: "prod_head",
        },
        {
          code: "CC-PROD-BRASS-FOUNDRY",
          name: "Foundry & Pouring",
          parentCode: "CC-PROD-BRASS",
          type: "production",
          defaultPc: "PC-D2C-SHOW",
          ownerKey: "prod_head",
        },
        {
          code: "CC-PROD-BRASS-ENG",
          name: "Laser Engraving Lab",
          parentCode: "CC-PROD-BRASS",
          type: "production",
          defaultPc: "PC-B2B-CORP-BESPOKE",
          ownerKey: "prod_head",
        },
        {
          code: "CC-PROD-FINISH",
          name: "Finishing & Polishing",
          parentCode: "CC-PROD",
          type: "production",
          defaultPc: "PC-D2C-SHOW",
          ownerKey: "prod_head",
        },
        {
          code: "CC-PROD-FINISH-KILN",
          name: "Ceramic Glaze & Kiln",
          parentCode: "CC-PROD-FINISH",
          type: "production",
          defaultPc: "PC-D2C-SHOW",
          ownerKey: "prod_head",
        },
        {
          code: "CC-PROD-PACK",
          name: "Packaging",
          parentCode: "CC-PROD",
          type: "production",
          defaultPc: "PC-D2C-ONLINE",
          ownerKey: "prod_head",
        },
        {
          code: "CC-PROD-PACK-HAMP",
          name: "Hamper Kitting Line",
          parentCode: "CC-PROD-PACK",
          type: "production",
          defaultPc: "PC-D2C-ONLINE",
          ownerKey: "prod_head",
        },

        // Quality & Stores
        {
          code: "CC-QA-STR",
          name: "Quality & Stores",
          type: "service",
          defaultPc: "PC-B2B-DIST",
          ownerKey: "store_keeper",
        },
        {
          code: "CC-QA-INSP",
          name: "Incoming Quality Check",
          parentCode: "CC-QA-STR",
          type: "service",
          defaultPc: "PC-B2B-DIST",
          ownerKey: "store_keeper",
        },

        // Procurement & Logistics
        {
          code: "CC-LOG",
          name: "Procurement & Logistics",
          type: "service",
          defaultPc: "PC-B2B-DIST",
          ownerKey: "purchase_l1",
        },
        {
          code: "CC-LOG-IN",
          name: "Inbound",
          parentCode: "CC-LOG",
          type: "service",
          defaultPc: "PC-B2B-CORP",
          ownerKey: "purchase_l1",
        },
        {
          code: "CC-LOG-OUT",
          name: "Outbound",
          parentCode: "CC-LOG",
          type: "service",
          defaultPc: "PC-D2C-ONLINE",
          ownerKey: "ops_admin",
        },
        {
          code: "CC-LOG-OKHLA",
          name: "Okhla Dispatch Hub",
          parentCode: "CC-LOG-OUT",
          type: "service",
          defaultPc: "PC-B2B-DIST-N",
          ownerKey: "ops_admin",
        },

        // Sales & Marketing
        {
          code: "CC-SLS",
          name: "Sales & Marketing",
          type: "selling",
          defaultPc: "PC-D2C-SHOW",
          ownerKey: "sales_exec",
        },
        {
          code: "CC-SLS-SHOW",
          name: "Showroom Operations",
          parentCode: "CC-SLS",
          type: "selling",
          defaultPc: "PC-D2C-SHOW",
          ownerKey: "sales_exec",
        },
        {
          code: "CC-SLS-DIG",
          name: "Digital Marketing",
          parentCode: "CC-SLS",
          type: "selling",
          defaultPc: "PC-D2C-ONLINE",
          ownerKey: "senior_acc",
        },
        {
          code: "CC-SLS-CORP",
          name: "Corporate Sales",
          parentCode: "CC-SLS",
          type: "selling",
          defaultPc: "PC-B2B-CORP",
          ownerKey: "owner",
        },

        // Administration
        {
          code: "CC-ADM",
          name: "Administration",
          type: "administration",
          defaultPc: "PC-B2B-CORP",
          ownerKey: "senior_acc",
        },
        {
          code: "CC-ADM-HR",
          name: "HR & Admin",
          parentCode: "CC-ADM",
          type: "administration",
          defaultPc: "PC-B2B-CORP",
          ownerKey: "ops_admin",
        },
        {
          code: "CC-ADM-FIN",
          name: "Accounts & Finance",
          parentCode: "CC-ADM",
          type: "administration",
          defaultPc: "PC-B2B-CORP",
          ownerKey: "senior_acc",
        },
        {
          code: "CC-ADM-IT",
          name: "IT",
          parentCode: "CC-ADM",
          type: "service",
          defaultPc: "PC-D2C-ONLINE",
          ownerKey: "senior_acc",
        },

        // Design & R&D
        {
          code: "CC-RND",
          name: "Design & R&D",
          type: "project",
          defaultPc: "PC-B2B-CORP-BESPOKE",
          ownerKey: "ops_admin",
        },
      ];

      for (const [idx, ccDef] of deptCcDefs.entries()) {
        const created = await createCostCentre(scope, {
          categoryId: primaryCategoryId,
          code: ccDef.code,
          name: ccDef.name,
          parentId: ccDef.parentCode
            ? costCentresByCode[ccDef.parentCode]
            : null,
          type: ccDef.type,
          ownerUserId: ccDef.ownerKey
            ? personasByKey[ccDef.ownerKey]!.userId
            : null,
          defaultProfitCentreId: ccDef.defaultPc
            ? profitCentresByCode[ccDef.defaultPc]
            : null,
          status: "active",
          sortOrder: idx + 1,
        });
        costCentresByCode[ccDef.code] = created.id;
      }

      // Secondary category Project Cost Centres (5)
      for (const [idx, proj] of [
        { code: "PRJ-DIWALI26", name: "Diwali 2026 Campaign" },
        { code: "PRJ-APEX", name: "Corporate Order - Apex Finserv" },
        { code: "PRJ-MANESAR", name: "Manesar Workshop Expansion" },
        { code: "PRJ-RETAIL", name: "Showroom Pop-Up Expo" },
        { code: "PRJ-D2C-APP", name: "Website D2C Rebrand" },
      ].entries()) {
        const created = await createCostCentre(scope, {
          categoryId: projectCategoryId,
          code: proj.code,
          name: proj.name,
          type: "project",
          defaultProfitCentreId: profitCentresByCode["PC-B2B-CORP"]!,
          status: "active",
          sortOrder: idx + 1,
        });
        costCentresByCode[proj.code] = created.id;
      }

      // Enforce user_analysis_access restriction for Devendra Sharma -> Production subtree ONLY
      const productionCentreIds = deptCcDefs
        .filter((d) => d.code === "CC-PROD" || d.code.startsWith("CC-PROD-"))
        .map((d) => costCentresByCode[d.code]!);
      await setUserAnalysisAccess(scope, {
        targetUserId: personasByKey.prod_head!.userId,
        entries: productionCentreIds.map((centreId) => ({
          dimension: "cost_centre",
          centreId,
          canView: true,
          canPost: true,
        })),
      });

      // 6. Godowns (Rename Main Location -> Factory Raw-Material Store + create 4 more)
      const godownsByKey = {} as ShowcaseFoundationState["godownsByKey"];
      await withTenantTx(sqlClient, companyId, ownerUserId, async (tx) => {
        const [firstGd] = await tx.execute<{ id: string }>(sql`
          SELECT id::text FROM godown WHERE company_id = ${companyId}::uuid LIMIT 1
        `);
        if (firstGd) {
          await tx.execute(sql`
            UPDATE godown
            SET name = ${SHOWCASE_GODOWNS[0]!.name},
                parent_name = ${SHOWCASE_GODOWNS[0]!.parentName}
            WHERE id = ${firstGd.id}::uuid AND company_id = ${companyId}::uuid
          `);
          godownsByKey.MANESAR_RM = {
            id: firstGd.id,
            name: SHOWCASE_GODOWNS[0]!.name,
          };
        }
      });
      if (!godownsByKey.MANESAR_RM) {
        const g = await stockMasters.createGodown(scope, {
          name: SHOWCASE_GODOWNS[0]!.name,
          parentName: SHOWCASE_GODOWNS[0]!.parentName,
        });
        godownsByKey.MANESAR_RM = { id: g.id, name: g.name };
      }
      for (const gdDef of SHOWCASE_GODOWNS.slice(1)) {
        const g = await stockMasters.createGodown(scope, {
          name: gdDef.name,
          parentName: gdDef.parentName,
        });
        godownsByKey[gdDef.key] = { id: g.id, name: g.name };
      }

      const unitRows = await stockMasters.listUnits(scope);
      const unitsBySymbol: Record<string, string> = {};
      for (const u of unitRows) {
        if (u.symbol) unitsBySymbol[u.symbol.toLowerCase()] = u.id;
        unitsBySymbol[u.name.toLowerCase()] = u.id;
      }

      // 7. Create Stock Groups with Default CC/PC Derivation
      const stockGroupsByKey =
        {} as ShowcaseFoundationState["stockGroupsByKey"];
      for (const sgDef of SHOWCASE_STOCK_GROUPS) {
        const sg = await stockMasters.createStockGroup(scope, {
          name: sgDef.name,
          defaultCostCentreId: costCentresByCode[sgDef.defaultCostCentreCode]!,
          defaultProfitCentreId:
            profitCentresByCode[sgDef.defaultProfitCentreCode]!,
        });
        stockGroupsByKey[sgDef.key] = sg.id;
      }

      // 8. Chart of Accounts Group Map & Custom Schedule III Ledgers + Opening Balance Sheet
      const groupsByReservedKey: Record<string, string> = {};
      await withTenantTx(sqlClient, companyId, ownerUserId, async (tx) => {
        const gRows = await tx.execute<{
          id: string;
          reserved_key: string | null;
        }>(sql`
          SELECT id::text, reserved_key FROM account_group WHERE company_id = ${companyId}::uuid
        `);
        for (const r of gRows) {
          if (r.reserved_key) groupsByReservedKey[r.reserved_key] = r.id;
        }
      });

      // Set mandatory CC/PC modes on key income/expense groups
      await updateAccountGroupAnalysisModes(scope, [
        {
          groupId: groupsByReservedKey.sales_accounts!,
          costCentreMode: "none",
          profitCentreMode: "mandatory",
          defaultProfitCentreId: profitCentresByCode["PC-B2B-CORP"]!,
        },
        {
          groupId: groupsByReservedKey.direct_expenses!,
          costCentreMode: "optional",
          profitCentreMode: "optional",
          defaultCostCentreId: costCentresByCode["CC-PROD-WOOD"]!,
        },
        {
          groupId: groupsByReservedKey.indirect_expenses!,
          costCentreMode: "optional",
          profitCentreMode: "optional",
        },
      ]);

      // Ensure sub-group under Statutory / Duties for Prior FY GST Payable
      const priorGstGroup = await createAccountGroup(scope, {
        name: "GST Liability - Prior FY",
        parentId: groupsByReservedKey.current_liabilities!,
        scheduleIiiHead: "Other Current Liabilities",
      });

      const ledgersByName: Record<string, string> = {};
      const refreshLedgerMap = async () => {
        await withTenantTx(sqlClient, companyId, ownerUserId, async (tx) => {
          const aRows = await tx.execute<{ id: string; name: string }>(sql`
            SELECT id::text, name FROM account WHERE company_id = ${companyId}::uuid
          `);
          for (const a of aRows) {
            ledgersByName[a.name] = a.id;
          }
        });
      };
      await refreshLedgerMap();

      const ensureLedger = async (input: {
        name: string;
        groupId: string;
        code?: string;
        scheduleIiiHead?: string;
        openingAmount?: string;
        openingType?: "Dr" | "Cr";
        ccMode?: "none" | "optional" | "mandatory" | null;
        pcMode?: "none" | "optional" | "mandatory" | null;
        defaultCcCode?: string;
        defaultPcCode?: string;
      }): Promise<string> => {
        let id = ledgersByName[input.name];
        if (!id) {
          const res = await createLedger(scope, {
            name: input.name,
            groupId: input.groupId,
            code: input.code ?? null,
            scheduleIiiHead: input.scheduleIiiHead ?? null,
            openingBalance: input.openingAmount ?? "0.00",
            openingBalanceType: input.openingType,
          });
          id = res.id;
          ledgersByName[input.name] = id;
        } else if (
          input.openingAmount &&
          new Decimal(input.openingAmount).gt(0)
        ) {
          await setLedgerOpeningBalance(scope, {
            accountId: id,
            amount: input.openingAmount,
            type: input.openingType ?? "Dr",
          });
        }
        if (
          input.ccMode !== undefined ||
          input.pcMode !== undefined ||
          input.defaultCcCode ||
          input.defaultPcCode
        ) {
          await withTenantTx(sqlClient, companyId, ownerUserId, async (tx) => {
            await tx.execute(sql`
              UPDATE account
              SET cost_centre_mode_override = ${input.ccMode ?? null},
                  profit_centre_mode_override = ${input.pcMode ?? null},
                  default_cost_centre_id = ${
                    input.defaultCcCode
                      ? sql`${costCentresByCode[input.defaultCcCode]!}::uuid`
                      : sql`NULL`
                  },
                  default_profit_centre_id = ${
                    input.defaultPcCode
                      ? sql`${profitCentresByCode[input.defaultPcCode]!}::uuid`
                      : sql`NULL`
                  }
              WHERE company_id = ${companyId}::uuid AND id = ${id!}::uuid
            `);
          });
        }
        return id;
      };

      // Fixed Assets Gross (40,90,000 Dr) & Accumulated Depreciation (7,70,000 Cr) -> Net ₹33,20,000
      await ensureLedger({
        name: "Workshop Machinery & Brass Furnaces",
        groupId: groupsByReservedKey.fixed_assets!,
        code: "FA_MACH",
        scheduleIiiHead: "Property, Plant and Equipment",
        openingAmount: "1980000.00",
        openingType: "Dr",
      });
      await ensureLedger({
        name: "Showroom Furniture & Displays",
        groupId: groupsByReservedKey.fixed_assets!,
        code: "FA_FURN",
        scheduleIiiHead: "Property, Plant and Equipment",
        openingAmount: "750000.00",
        openingType: "Dr",
      });
      await ensureLedger({
        name: "Office Computers & Laser Engravers",
        groupId: groupsByReservedKey.fixed_assets!,
        code: "FA_IT",
        scheduleIiiHead: "Property, Plant and Equipment",
        openingAmount: "540000.00",
        openingType: "Dr",
      });
      await ensureLedger({
        name: "Delivery Van - Haryana",
        groupId: groupsByReservedKey.fixed_assets!,
        code: "FA_VEH",
        scheduleIiiHead: "Property, Plant and Equipment",
        openingAmount: "820000.00",
        openingType: "Dr",
      });
      await ensureLedger({
        name: "Accum Dep - Machinery",
        groupId: groupsByReservedKey.fixed_assets!,
        code: "AD_MACH",
        scheduleIiiHead: "Accumulated Depreciation",
        openingAmount: "360000.00",
        openingType: "Cr",
      });
      await ensureLedger({
        name: "Accum Dep - Showroom Furniture",
        groupId: groupsByReservedKey.fixed_assets!,
        code: "AD_FURN",
        scheduleIiiHead: "Accumulated Depreciation",
        openingAmount: "110000.00",
        openingType: "Cr",
      });
      await ensureLedger({
        name: "Accum Dep - Computers & Lasers",
        groupId: groupsByReservedKey.fixed_assets!,
        code: "AD_IT",
        scheduleIiiHead: "Accumulated Depreciation",
        openingAmount: "135000.00",
        openingType: "Cr",
      });
      await ensureLedger({
        name: "Accum Dep - Delivery Van",
        groupId: groupsByReservedKey.fixed_assets!,
        code: "AD_VEH",
        scheduleIiiHead: "Accumulated Depreciation",
        openingAmount: "165000.00",
        openingType: "Cr",
      });

      // Deposits & Advance Tax (9,30,000 Dr)
      await ensureLedger({
        name: "Security Deposit - Sector 29 Showroom",
        groupId: groupsByReservedKey.deposits_asset!,
        code: "DEP_SHOW",
        scheduleIiiHead: "Other Non-Current Assets",
        openingAmount: "450000.00",
        openingType: "Dr",
      });
      await ensureLedger({
        name: "Security Deposit - Manesar Factory",
        groupId: groupsByReservedKey.deposits_asset!,
        code: "DEP_MAN",
        scheduleIiiHead: "Other Non-Current Assets",
        openingAmount: "300000.00",
        openingType: "Dr",
      });
      await ensureLedger({
        name: "Advance Tax",
        groupId: groupsByReservedKey.loans_advances_asset!,
        scheduleIiiHead: "Current Tax Assets",
        openingAmount: "180000.00",
        openingType: "Dr",
      });

      // Banks & Cash (14,58,000 Dr)
      const hdfcBankLedgerId = await ensureLedger({
        name: "Demo Bank - Current A/c 0041",
        groupId: groupsByReservedKey.bank_accounts!,
        code: "BNK_0041",
        scheduleIiiHead: "Cash and Cash Equivalents",
        openingAmount: "1260000.00",
        openingType: "Dr",
      });
      const pgClearingLedgerId = await ensureLedger({
        name: "DemoPay Gateway Clearing",
        groupId: groupsByReservedKey.bank_accounts!,
        code: "PG_CLR",
        scheduleIiiHead: "Cash and Cash Equivalents",
        openingAmount: "85000.00",
        openingType: "Dr",
      });
      await ensureLedger({
        name: "Cash",
        groupId: groupsByReservedKey.cash_in_hand!,
        openingAmount: "95000.00",
        openingType: "Dr",
      });
      await ensureLedger({
        name: "Petty Cash",
        groupId: groupsByReservedKey.cash_in_hand!,
        code: "PETTY_CSH",
        scheduleIiiHead: "Cash and Cash Equivalents",
        openingAmount: "18000.00",
        openingType: "Dr",
      });

      // Equity & Liabilities (Total non-creditor Cr = 88,40,000 + Creditors 9,40,000 = 97,80,000)
      await ensureLedger({
        name: "Share Capital",
        groupId: groupsByReservedKey.capital_account!,
        code: "EQ_SHARE",
        scheduleIiiHead: "Share Capital",
        openingAmount: "4000000.00",
        openingType: "Cr",
      });
      await ensureLedger({
        name: "Reserves & Surplus",
        groupId: groupsByReservedKey.reserves_surplus!,
        code: "EQ_RES",
        scheduleIiiHead: "Other Equity",
        openingAmount: "1850000.00",
        openingType: "Cr",
      });
      await ensureLedger({
        name: "Demo Bank Term Loan - Machinery",
        groupId: groupsByReservedKey.secured_loans!,
        code: "LOAN_TL",
        scheduleIiiHead: "Long-Term Borrowings",
        openingAmount: "1800000.00",
        openingType: "Cr",
      });
      const odLedgerId = await ensureLedger({
        name: "Demo Bank Cash Credit / OD",
        groupId: groupsByReservedKey.bank_od_accounts!,
        code: "LOAN_OD",
        scheduleIiiHead: "Short-Term Borrowings",
        openingAmount: "420000.00",
        openingType: "Cr",
      });
      await ensureLedger({
        name: "PF & Statutory Provision",
        groupId: groupsByReservedKey.provisions!,
        code: "PROV_STAT",
        scheduleIiiHead: "Short-Term Provisions",
        openingAmount: "270000.00",
        openingType: "Cr",
      });
      await ensureLedger({
        name: "GST Payable - Prior FY March",
        groupId: priorGstGroup.id,
        code: "GST_PRIOR",
        scheduleIiiHead: "Other Current Liabilities",
        openingAmount: "500000.00",
        openingType: "Cr",
      });

      // Additional Showcase Operational Income, COGS & Expense Ledgers (with CPC enforcement)
      await ensureLedger({
        name: "Domestic Sales - Goods",
        groupId: groupsByReservedKey.sales_accounts!,
        code: "SLS_DOM",
        pcMode: "mandatory",
        defaultPcCode: "PC-B2B-CORP",
      });
      await ensureLedger({
        name: "Inter-State Sales - Goods",
        groupId: groupsByReservedKey.sales_accounts!,
        code: "SLS_IGST",
        pcMode: "mandatory",
        defaultPcCode: "PC-B2B-DIST",
      });
      await ensureLedger({
        name: "Retail Counter Sales",
        groupId: groupsByReservedKey.sales_accounts!,
        code: "SLS_RET",
        pcMode: "mandatory",
        defaultPcCode: "PC-D2C-SHOW",
        defaultCcCode: "CC-SLS-SHOW",
      });
      await ensureLedger({
        name: "Service Income - Engraving & Wrapping",
        groupId: groupsByReservedKey.direct_incomes!,
        code: "INC_SVC",
        pcMode: "mandatory",
        defaultPcCode: "PC-B2B-CORP-BESPOKE",
        defaultCcCode: "CC-PROD-BRASS-ENG",
      });
      await ensureLedger({
        name: "Shipping & Freight Recovery",
        groupId: groupsByReservedKey.direct_incomes!,
        code: "INC_FRT",
        pcMode: "optional",
        defaultPcCode: "PC-D2C-ONLINE",
        defaultCcCode: "CC-LOG-OUT",
      });
      await ensureLedger({
        name: "Other Income - Scrap Sales",
        groupId: groupsByReservedKey.indirect_incomes!,
        code: "INC_SCRAP",
        defaultPcCode: "PC-B2B-CORP",
        defaultCcCode: "CC-PROD-BRASS",
      });

      await ensureLedger({
        name: "Raw Material Purchases",
        groupId: groupsByReservedKey.purchase_accounts!,
        code: "PUR_RM",
        ccMode: "optional",
        pcMode: "optional",
        defaultCcCode: "CC-PROD-WOOD",
        defaultPcCode: "PC-B2B-CORP",
      });
      await ensureLedger({
        name: "Trading Goods Purchases",
        groupId: groupsByReservedKey.purchase_accounts!,
        code: "PUR_TRD",
        ccMode: "optional",
        pcMode: "optional",
        defaultCcCode: "CC-SLS-DIG",
        defaultPcCode: "PC-D2C-ONLINE",
      });
      await ensureLedger({
        name: "Job Work & Artisan Charges",
        groupId: groupsByReservedKey.direct_expenses!,
        code: "EXP_JOB",
        ccMode: "mandatory",
        pcMode: "optional",
        defaultCcCode: "CC-PROD-FINISH",
        defaultPcCode: "PC-D2C-SHOW",
      });
      await ensureLedger({
        name: "Inbound Freight & Cartage",
        groupId: groupsByReservedKey.direct_expenses!,
        code: "EXP_INB",
        ccMode: "mandatory",
        pcMode: "optional",
        defaultCcCode: "CC-LOG-IN",
        defaultPcCode: "PC-B2B-CORP",
      });
      await ensureLedger({
        name: "Packing & Hamper Materials Expense",
        groupId: groupsByReservedKey.direct_expenses!,
        code: "EXP_PKG",
        ccMode: "mandatory",
        pcMode: "optional",
        defaultCcCode: "CC-PROD-PACK",
        defaultPcCode: "PC-D2C-ONLINE",
      });

      await ensureLedger({
        name: "Salaries",
        groupId: groupsByReservedKey.indirect_expenses!,
        ccMode: "mandatory",
        pcMode: "optional",
      });
      await ensureLedger({
        name: "Rent Expense",
        groupId: groupsByReservedKey.indirect_expenses!,
        ccMode: "mandatory",
        pcMode: "optional",
        defaultCcCode: "CC-ADM-HR",
        defaultPcCode: "PC-B2B-CORP",
      });
      await ensureLedger({
        name: "Power & Fuel",
        groupId: groupsByReservedKey.direct_expenses!,
        ccMode: "mandatory",
        pcMode: "optional",
        defaultCcCode: "CC-PROD-BRASS",
        defaultPcCode: "PC-B2B-CORP",
      });
      await ensureLedger({
        name: "Digital & Performance Ads",
        groupId: groupsByReservedKey.indirect_expenses!,
        code: "EXP_ADS",
        ccMode: "mandatory",
        pcMode: "mandatory",
        defaultCcCode: "CC-SLS-DIG",
        defaultPcCode: "PC-D2C-ONLINE",
      });
      await ensureLedger({
        name: "Outbound Logistics & Courier",
        groupId: groupsByReservedKey.indirect_expenses!,
        code: "EXP_COURIER",
        ccMode: "mandatory",
        pcMode: "optional",
        defaultCcCode: "CC-LOG-OUT",
        defaultPcCode: "PC-D2C-ONLINE",
      });
      await ensureLedger({
        name: "IT & SaaS Subscriptions",
        groupId: groupsByReservedKey.indirect_expenses!,
        code: "EXP_IT",
        ccMode: "mandatory",
        pcMode: "optional",
        defaultCcCode: "CC-ADM-IT",
        defaultPcCode: "PC-D2C-ONLINE",
      });
      await ensureLedger({
        name: "Professional & CA Fees",
        groupId: groupsByReservedKey.indirect_expenses!,
        code: "EXP_PROF",
        ccMode: "mandatory",
        pcMode: "optional",
        defaultCcCode: "CC-ADM-FIN",
        defaultPcCode: "PC-B2B-CORP",
      });
      await ensureLedger({
        name: "Interest on Term Loan & OD",
        groupId: groupsByReservedKey.indirect_expenses!,
        code: "EXP_INT",
        ccMode: "mandatory",
        pcMode: "optional",
        defaultCcCode: "CC-ADM-FIN",
        defaultPcCode: "PC-B2B-CORP",
      });
      await ensureLedger({
        name: "Payment Gateway Fees",
        groupId: groupsByReservedKey.indirect_expenses!,
        code: "EXP_PG",
        ccMode: "mandatory",
        pcMode: "mandatory",
        defaultCcCode: "CC-ADM-FIN",
        defaultPcCode: "PC-D2C-ONLINE",
      });
      await ensureLedger({
        name: "Exhibition & Display Expense",
        groupId: groupsByReservedKey.indirect_expenses!,
        code: "EXP_EXH",
        ccMode: "optional",
        pcMode: "optional",
        defaultCcCode: "CC-SLS-SHOW",
        defaultPcCode: "PC-D2C-SHOW-POP",
      });
      await ensureLedger({
        name: "Sample Courier & Misc Expense",
        groupId: groupsByReservedKey.indirect_expenses!,
        code: "EXP_SAMPLE",
        ccMode: "optional",
        pcMode: "optional",
      });

      // Set up Bank Accounts
      const bankAccountsByKey: ShowcaseFoundationState["bankAccountsByKey"] =
        {};
      const bankDefs = [
        {
          key: "HDFC_CURRENT",
          name: "Demo Bank - Current A/c 0041",
          bankName: "Demo Bank Ltd",
          last4: "0041",
          ifsc: "DEMO0000412",
          ledgerAccountId: hdfcBankLedgerId,
          openingBalance: "1260000.00",
        },
        {
          key: "DEMOPAY_CLEARING",
          name: "DemoPay Gateway Clearing",
          bankName: "DemoPay Fintech Clearing",
          last4: "8819",
          ifsc: "DEMO0009001",
          ledgerAccountId: pgClearingLedgerId,
          openingBalance: "85000.00",
        },
        {
          key: "SBI_OD",
          name: "Demo Bank Cash Credit / OD",
          bankName: "Demo Bank Ltd",
          last4: "8812",
          ifsc: "DEMO0000412",
          ledgerAccountId: odLedgerId,
          openingBalance: "0.00",
        },
      ];
      for (const b of bankDefs) {
        const createdBank = await bankService.createAccount(scope, {
          name: b.name,
          bankName: b.bankName,
          accountLast4: b.last4,
          ifsc: b.ifsc,
          ledgerAccountId: b.ledgerAccountId,
          openingBalance: b.openingBalance,
          openingOn: fyWindow.priorFy.startDate,
        });
        bankAccountsByKey[b.key] = {
          id: createdBank.id,
          ledgerAccountId: b.ledgerAccountId,
          name: b.name,
        };
      }

      // 9. Create ~123 Stock Items (RM + PKG first, then FG + Services with BOMs)
      const itemsBySku: ShowcaseFoundationState["itemsBySku"] = {};
      const defaultCategoryRows = await withTenantTx(
        sqlClient,
        companyId,
        ownerUserId,
        (tx) =>
          tx.execute<{ id: string }>(sql`
          SELECT id::text FROM stock_category WHERE company_id = ${companyId}::uuid LIMIT 1
        `),
      );
      const stockCategoryId = defaultCategoryRows[0]?.id ?? null;

      const sortedCatalog = [...SHOWCASE_ITEMS].sort((a, b) => {
        const rank = (k: StockGroupKey) =>
          k === "RAW_MATERIALS" || k === "PACKAGING"
            ? 0
            : k === "SERVICES"
              ? 2
              : 1;
        return rank(a.groupKey) - rank(b.groupKey);
      });

      const runItemSeed = async (itemDef: (typeof sortedCatalog)[number]) => {
        const unitId =
          unitsBySymbol[itemDef.unitSymbol.toLowerCase()] ?? unitsBySymbol.nos!;
        const sgDef = SHOWCASE_STOCK_GROUPS.find(
          (g) => g.key === itemDef.groupKey,
        )!;
        const openingBalances = (itemDef.godownOpening ?? []).map((o) => ({
          godownId: godownsByKey[o.godownKey].id,
          quantity: o.qty,
          rate: o.rate,
        }));
        const bomComponents = (itemDef.bom ?? []).map((b) => ({
          componentItemId: itemsBySku[b.componentSku]!.id,
          quantity: b.qty,
          scrapPercent: b.scrapPercent ?? "0.00",
        }));

        const saved = await stockMasters.createItem(priorScope, {
          name: itemDef.name,
          alias: itemDef.sku,
          stockGroupId: stockGroupsByKey[itemDef.groupKey],
          stockCategoryId,
          unitId,
          altUnit: itemDef.altUnit ?? null,
          altConversion: itemDef.altConversion ?? null,
          hsnSac: itemDef.hsnSac,
          gstRate: itemDef.gstRate,
          buyingPrice: itemDef.buyingPrice,
          sellingPrice: itemDef.sellingPrice,
          mrp: itemDef.mrp,
          reorderLevel: itemDef.reorderLevel,
          taxInclusive: itemDef.taxInclusive ?? false,
          isBatchWise: itemDef.isBatchWise ?? false,
          isSerialWise: itemDef.isSerialWise ?? false,
          itemType: itemDef.itemType,
          valuationMethod: "fifo",
          defaultCostCentreId: costCentresByCode[sgDef.defaultCostCentreCode]!,
          defaultProfitCentreId:
            profitCentresByCode[sgDef.defaultProfitCentreCode]!,
          openingDate: fyWindow.priorFy.startDate,
          openingBalances:
            openingBalances.length > 0 ? openingBalances : undefined,
          bomComponents: bomComponents.length > 0 ? bomComponents : undefined,
        });

        itemsBySku[itemDef.sku] = {
          id: saved.id,
          name: saved.name,
          hsnSac: itemDef.hsnSac,
          gstRate: itemDef.gstRate,
          buyingPrice: itemDef.buyingPrice,
          sellingPrice: itemDef.sellingPrice,
          unitId,
          itemType: itemDef.itemType,
          isSerialWise: Boolean(itemDef.isSerialWise),
          isBatchWise: Boolean(itemDef.isBatchWise),
        };
      };

      const nonBomItems = sortedCatalog.filter(
        (itemDef) => !itemDef.bom || itemDef.bom.length === 0,
      );
      const bomItems = sortedCatalog.filter(
        (itemDef) => itemDef.bom && itemDef.bom.length > 0,
      );
      const ITEM_BATCH = 6;
      for (const batchList of [nonBomItems, bomItems]) {
        for (let i = 0; i < batchList.length; i += ITEM_BATCH) {
          await Promise.all(
            batchList.slice(i, i + ITEM_BATCH).map(runItemSeed),
          );
        }
      }

      // Refresh ledger map to catch `Stock-in-hand` & `Stock opening` provisioned above
      await refreshLedgerMap();
      const stockCfgOpeningId = await withTenantTx(
        sqlClient,
        companyId,
        ownerUserId,
        async (tx) => {
          const rows = await tx.execute<{
            opening_account_id: string | null;
          }>(sql`
            SELECT opening_account_id::text
            FROM stock_config
            WHERE company_id = ${companyId}::uuid
            LIMIT 1
          `);
          return rows[0]?.opening_account_id ?? null;
        },
      );
      const obAdjLedgerId =
        stockCfgOpeningId ??
        ledgersByName["Stock opening"] ??
        ledgersByName["Opening Balance Adjustment"];
      if (!obAdjLedgerId) {
        throw new Error(
          "Stock provisioner did not create stock opening equity ledger.",
        );
      }
      // Offset the ₹26,10,000.00 Cr stock journal posting so `Stock opening` nets to ₹0.00
      await setLedgerOpeningBalance(scope, {
        accountId: obAdjLedgerId,
        amount: "2610000.00",
        type: "Dr",
      });

      // 10. Register Mock GSTIN Fixtures + Create 45 Customers + 20 Suppliers + Opening AR/AP Bills
      const fixtures: Record<string, MockGstinFixture> = {};
      if (spec.gstin) {
        fixtures[spec.gstin] = {
          legalName: spec.companyName.toUpperCase(),
          tradeName: "Aranya Crafts & Gifting",
          status: "Active",
          taxpayerType: "Regular",
          constitution: "Private Limited Company",
          registrationDate: "2022-04-01",
          address:
            "Unit 14, Artisan Arcade, Sector 29, Gurugram, Haryana 122001",
          city: "Gurugram",
          pincode: "122001",
        };
      }
      for (const partyDef of SHOWCASE_PARTIES) {
        if (!partyDef.gstin) continue;
        fixtures[partyDef.gstin] = {
          legalName: partyDef.name.toUpperCase(),
          tradeName: partyDef.name,
          status:
            partyDef.gstinStatus === "Not Found"
              ? "Not Found"
              : (partyDef.gstinStatus ?? "Active"),
          taxpayerType: partyDef.gstTaxpayerType ?? "Regular",
          constitution: partyDef.constitution ?? "Private Limited Company",
          registrationDate: "2020-07-01",
          address: `Business Park Sector ${partyDef.key}, State ${partyDef.stateCode}, India`,
          notFound: partyDef.gstinStatus === "Not Found",
        };
      }
      for (const [idx, spGstin] of SPARE_PRESENTER_GSTINS.entries()) {
        fixtures[spGstin] = {
          legalName: `PRESENTER DEMO ENTERPRISE ${idx + 1} LLP`,
          tradeName: `Presenter Enterprise ${idx + 1}`,
          status: "Active",
          taxpayerType: "Regular",
          constitution: "Limited Liability Partnership (LLP)",
          registrationDate: "2021-06-15",
          address: `Tower ${idx + 1}, Cyber Hub, State ${spGstin.slice(0, 2)}, India`,
        };
      }
      registerMockGstinFixtures(fixtures);

      const partiesByKey: ShowcaseFoundationState["partiesByKey"] = {};
      for (const pDef of SHOWCASE_PARTIES) {
        const openingSum = (pDef.openingBills ?? []).reduce(
          (acc, b) => acc.plus(b.amount),
          new Decimal(0),
        );
        const created = await partyService.createParty(scope, pDef.side, {
          name: pDef.name,
          openingBalance: openingSum.gt(0) ? openingSum.toFixed(2) : "0.00",
          openingBalanceType: pDef.side === "debtor" ? "Dr" : "Cr",
          gstin: pDef.gstin,
          stateCode: pDef.stateCode,
          email: `accounts.${pDef.key.toLowerCase()}@${pDef.side}.demo.example`,
          phone: `+9198000${String(10000 + Number(pDef.key.slice(1)) + (pDef.side === "creditor" ? 500 : 0))}`,
          address: `Suite ${pDef.key}, Trade Enclave, State ${pDef.stateCode}, India`,
          creditLimit: pDef.creditLimit ?? null,
          creditPeriodDays: pDef.creditPeriodDays ?? 30,
          msmeNumber: pDef.msmeNumber ?? null,
          msmeCategory: pDef.msmeCategory ?? null,
          defaultTdsSection: pDef.defaultTdsSection ?? null,
          defaultCostCentreId: pDef.defaultCostCentreCode
            ? costCentresByCode[pDef.defaultCostCentreCode]!
            : null,
          defaultProfitCentreId: pDef.defaultProfitCentreCode
            ? profitCentresByCode[pDef.defaultProfitCentreCode]!
            : null,
        });

        partiesByKey[pDef.key] = {
          id: created.accountId,
          name: created.name,
          side: pDef.side,
          stateCode: pDef.stateCode,
        };

        // Insert opening bills if present so ageing reports break down cleanly
        if (pDef.openingBills && pDef.openingBills.length > 0) {
          await withTenantTx(sqlClient, companyId, ownerUserId, async (tx) => {
            for (const ob of pDef.openingBills!) {
              await tx.execute(sql`
                INSERT INTO account_opening_bill (
                  company_id, account_id, bill_name, amount, balance_type, due_date
                )
                VALUES (
                  ${companyId}::uuid,
                  ${created.accountId}::uuid,
                  ${ob.billName},
                  ${ob.amount}::numeric,
                  ${pDef.side === "debtor" ? "Dr" : "Cr"},
                  ${ob.dueDate}::date
                )
              `);
            }
          });
        }

        // Cache mock GSTIN lookup on key edge parties & sample counterparties
        if (
          pDef.gstin &&
          (pDef.gstinStatus === "Cancelled" ||
            pDef.key === "C01" ||
            pDef.key === "C05" ||
            pDef.key === "S01" ||
            pDef.key === "S04")
        ) {
          await lookupGstin(scope, pDef.gstin, {
            accountId: created.accountId,
            forceRefresh: true,
          });
        }
      }

      // 11. Charges, Allocation Templates, SKFs, Cycles & Budgets
      const chargesByName: Record<string, string> = {};
      for (const ch of [
        {
          name: "Packaging & Handling Charge",
          direction: "sale" as const,
          accountId: ledgersByName["Shipping & Freight Recovery"]!,
          gstHandling: "sac_rate" as const,
          sacCode: "9987",
          gstRate: "18.00",
          affectsLandedCost: false,
        },
        {
          name: "Inbound Transit Freight",
          direction: "purchase" as const,
          accountId: ledgersByName["Inbound Freight & Cartage"]!,
          gstHandling: "sac_rate" as const,
          sacCode: "996511",
          gstRate: "5.00",
          affectsLandedCost: true,
        },
        {
          name: "Laser Engraving Setup Charge",
          direction: "sale" as const,
          accountId: ledgersByName["Service Income - Engraving & Wrapping"]!,
          gstHandling: "sac_rate" as const,
          sacCode: "998314",
          gstRate: "18.00",
          affectsLandedCost: false,
        },
      ]) {
        const saved = await chargeService.createCharge(scope, ch);
        chargesByName[ch.name] = saved.id;
      }

      await saveAllocationTemplate(scope, {
        name: "60/40 Inbound-Outbound Logistics Split",
        costCategoryId: primaryCategoryId,
        rows: [
          { costCentreId: costCentresByCode["CC-LOG-IN"]!, percent: "60.00" },
          { costCentreId: costCentresByCode["CC-LOG-OUT"]!, percent: "40.00" },
        ],
      });
      await saveAllocationTemplate(scope, {
        name: "Equal 3-Way Sales Display Split",
        costCategoryId: primaryCategoryId,
        rows: [
          { costCentreId: costCentresByCode["CC-SLS-SHOW"]!, percent: "33.34" },
          { costCentreId: costCentresByCode["CC-SLS-DIG"]!, percent: "33.33" },
          { costCentreId: costCentresByCode["CC-SLS-CORP"]!, percent: "33.33" },
        ],
      });

      const skfsByCode: Record<string, string> = {};
      for (const skf of [
        { code: "SQFT", name: "Floor Area (Sq Ft)", unit: "Sq Ft" },
        { code: "HEADCOUNT", name: "Staff Headcount", unit: "FTE" },
        {
          code: "MACHINE_HRS",
          name: "Furnace & CNC Machine Hours",
          unit: "Hrs",
        },
        { code: "ORDERS", name: "Dispatched Orders Count", unit: "Orders" },
      ]) {
        const created = await createStatisticalKeyFigure(scope, skf);
        skfsByCode[created.code] = created.id;
      }

      const cyclesByName: Record<string, string> = {};
      const rentCycle = await createAllocationCycle(scope, {
        name: "Rent & Utilities (Area)",
        senderCostCentreIds: [costCentresByCode["CC-ADM-HR"]!],
        receivers: [
          {
            costCentreId: costCentresByCode["CC-PROD-WOOD"]!,
            driverType: "key_figure",
            keyFigureId: skfsByCode.SQFT!,
          },
          {
            costCentreId: costCentresByCode["CC-SLS-SHOW"]!,
            driverType: "key_figure",
            keyFigureId: skfsByCode.SQFT!,
          },
          {
            costCentreId: costCentresByCode["CC-SLS-CORP"]!,
            driverType: "key_figure",
            keyFigureId: skfsByCode.SQFT!,
          },
        ],
        displayAs: "single_allocated_line",
        schedule: "monthly",
      });
      cyclesByName[rentCycle.name] = rentCycle.id;

      const itCycle = await createAllocationCycle(scope, {
        name: "IT & Accounts Support (Headcount)",
        senderCostCentreIds: [
          costCentresByCode["CC-ADM-IT"]!,
          costCentresByCode["CC-ADM-FIN"]!,
        ],
        receivers: [
          {
            costCentreId: costCentresByCode["CC-PROD-BRASS"]!,
            driverType: "key_figure",
            keyFigureId: skfsByCode.HEADCOUNT!,
          },
          {
            costCentreId: costCentresByCode["CC-PROD-PACK"]!,
            driverType: "key_figure",
            keyFigureId: skfsByCode.HEADCOUNT!,
          },
          {
            costCentreId: costCentresByCode["CC-SLS-DIG"]!,
            driverType: "key_figure",
            keyFigureId: skfsByCode.HEADCOUNT!,
          },
        ],
        displayAs: "by_original_ledger",
        schedule: "monthly",
      });
      cyclesByName[itCycle.name] = itCycle.id;

      // Budgets for Current FY: Original (Approved) + Revised Rev 1 (Approved)
      const budgetsByKey: Record<string, string> = {};
      const ccBudgetOrig = await createBudget(scope, {
        name: "FY Department Operating Budget",
        fiscalYearName: fyWindow.currentFy.name,
        dimension: "cost_centre",
        versionLabel: "Original",
        lines: [
          {
            dimensionId: costCentresByCode["CC-PROD-WOOD"]!,
            monthsPaise: Array.from({ length: 12 }, () => 18000000), // ₹1.8L/mo -> ~₹14.4L YTD through Nov
            notes: "Woodworking timber & craft overhead",
          },
          {
            dimensionId: costCentresByCode["CC-PROD-BRASS"]!,
            monthsPaise: Array.from({ length: 12 }, () => 16000000),
            notes: "Brass casting & furnace fuel",
          },
          {
            dimensionId: costCentresByCode["CC-SLS-DIG"]!,
            // Peak Oct-Nov festive budget ₹50,000/mo -> intentional breach in active month
            monthsPaise: [
              3500000, 3500000, 3500000, 3500000, 4500000, 5000000, 5000000,
              5000000, 5000000, 3000000, 3000000, 3000000,
            ],
            notes: "Digital performance ads (Diwali peak M7-M8)",
          },
          {
            dimensionId: costCentresByCode["CC-SLS-SHOW"]!,
            monthsPaise: Array.from({ length: 12 }, () => 14000000),
          },
          {
            dimensionId: costCentresByCode["CC-ADM-HR"]!,
            monthsPaise: Array.from({ length: 12 }, () => 12000000),
          },
        ],
      });
      await approveBudget(scope, ccBudgetOrig.id);
      budgetsByKey.CC_ORIGINAL = ccBudgetOrig.id;

      const ccBudgetRev = await createRevisedBudgetVersion(
        scope,
        ccBudgetOrig.id,
        "Rev 1 (Festive Q3 Rebalance)",
      );
      await saveBudgetLines(scope, ccBudgetRev.id, [
        {
          dimensionId: costCentresByCode["CC-PROD-WOOD"]!,
          monthsPaise: Array.from({ length: 12 }, () => 19500000),
          notes: "Revised woodworking capacity for Diwali corporate orders",
        },
        {
          dimensionId: costCentresByCode["CC-PROD-BRASS"]!,
          monthsPaise: Array.from({ length: 12 }, () => 17500000),
        },
        {
          dimensionId: costCentresByCode["CC-SLS-DIG"]!,
          monthsPaise: [
            3500000, 3500000, 3500000, 3500000, 4500000, 5000000, 5000000,
            5000000, 5000000, 3500000, 3500000, 3500000,
          ],
          notes: "Digital marketing cap retained at ₹50k in peak months",
        },
        {
          dimensionId: costCentresByCode["CC-SLS-SHOW"]!,
          monthsPaise: Array.from({ length: 12 }, () => 14500000),
        },
        {
          dimensionId: costCentresByCode["CC-ADM-HR"]!,
          monthsPaise: Array.from({ length: 12 }, () => 12000000),
        },
      ]);
      await approveBudget(scope, ccBudgetRev.id);
      budgetsByKey.CC_REVISED = ccBudgetRev.id;

      const pcBudget = await createBudget(scope, {
        name: "FY Channel Revenue & Margin Plan",
        fiscalYearName: fyWindow.currentFy.name,
        dimension: "profit_centre",
        versionLabel: "Original",
        lines: [
          {
            dimensionId: profitCentresByCode["PC-D2C-SHOW"]!,
            monthsPaise: Array.from({ length: 12 }, () => 25000000),
          },
          {
            dimensionId: profitCentresByCode["PC-D2C-ONLINE"]!,
            monthsPaise: Array.from({ length: 12 }, () => 30000000),
          },
          {
            dimensionId: profitCentresByCode["PC-B2B-CORP"]!,
            monthsPaise: Array.from({ length: 12 }, () => 45000000),
          },
          {
            dimensionId: profitCentresByCode["PC-B2B-DIST"]!,
            monthsPaise: Array.from({ length: 12 }, () => 20000000),
          },
        ],
      });
      await approveBudget(scope, pcBudget.id);
      budgetsByKey.PC_ORIGINAL = pcBudget.id;

      // 12. Per-Persona Starred Favorites
      const personaStars: Record<string, string[]> = {
        owner: [
          "nav:sales.invoices",
          "nav:purchases.orders",
          "nav:accounting.cost-centres",
          "nav:accounting.budgets",
          "report:profit-loss",
        ],
        ops_admin: [
          "nav:purchases.orders",
          "nav:purchases.grn",
          "nav:inventory.stock",
          "nav:accounting.cost-centres",
        ],
        purchase_l1: [
          "nav:purchases.orders",
          "nav:purchases.bills",
          "nav:purchases.suppliers",
          "nav:inventory.items",
        ],
        senior_acc: [
          "nav:accounting.entries",
          "nav:accounting.needs-allocation",
          "nav:accounting.cost-allocation",
          "nav:accounting.gst",
          "report:trial-balance",
        ],
        sales_exec: [
          "nav:sales.invoices",
          "nav:sales.receipts",
          "nav:sales.customers",
          "report:receivables",
        ],
        store_keeper: [
          "nav:inventory.items",
          "nav:inventory.stock",
          "nav:purchases.grn",
        ],
        prod_head: [
          "nav:accounting.cost-centres",
          "nav:inventory.items",
          "nav:inventory.stock",
        ],
        ca_auditor: [
          "report:trial-balance",
          "report:balance-sheet",
          "report:profit-loss",
          "nav:accounting.gst",
          "nav:accounting.activity",
        ],
      };
      for (const [pKey, targets] of Object.entries(personaStars)) {
        const persona = personasByKey[pKey];
        if (!persona) continue;
        const pScope: ReportScope = { ...scope, userId: persona.userId };
        for (const targetKey of targets) {
          await toggleFavorite(pScope, { targetKey });
        }
      }

      return {
        companyId,
        companyName: spec.companyName,
        gstin: spec.gstin!,
        fyWindow,
        scope,
        priorScope,
        personasByKey,
        godownsByKey,
        unitsBySymbol,
        stockGroupsByKey,
        itemsBySku,
        groupsByReservedKey,
        ledgersByName,
        partiesByKey,
        bankAccountsByKey,
        segmentsByCode,
        profitCentresByCode,
        costCentresByCode,
        primaryCategoryId,
        projectCategoryId,
        skfsByCode,
        cyclesByName,
        budgetsByKey,
        chargesByName,
      };
    },
    10,
    0,
  );
}
