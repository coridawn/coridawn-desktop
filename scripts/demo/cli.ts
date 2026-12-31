import { createSql } from "../../packages/db/src/index";
import { setDemoCommunicationForceMock } from "../../packages/services/src/index";
import { computeDemoFyWindows, resolveAsOfDate } from "./framework/clock";
import { DemoLogger } from "./framework/logger";
import {
  assertSafeDemoEnvironment,
  markDemoSeedCompleted,
  removeDemoCompany,
  resolveDemoOutputDir,
  resolveDemoSpecs,
} from "./framework/safety";
import { seedShowcaseCpcLayer } from "./showcase/cpc-layer";
import { seedShowcaseBillWiseAndSalesLayer } from "./showcase/billwise-layer";
import { seedShowcaseFoundation } from "./showcase/foundation";
import { seedShowcaseTransactions } from "./showcase/simulator";
import { seedStarterCompany } from "./starter/seed-starter";
import { runDemoGuideCheck, verifyDemoShowcase } from "./verify";
import {
  generateThreeCompanyDemoDataset,
  verifyThreeCompanyDataset,
} from "./companies/index";
import { seedTrioCompany } from "./companies/seed-trio";
import type {
  DemoCliOptions,
  DemoCommand,
  DemoCompanyTarget,
  DemoSeedSummary,
} from "./framework/types";

const VALID_COMMANDS = new Set<DemoCommand>([
  "seed",
  "rebuild",
  "remove",
  "verify",
  "credentials",
  "guide-check",
  "preview-trio",
]);

function parseTarget(raw?: string): DemoCompanyTarget {
  const val = (raw ?? "all").trim().toLowerCase();
  if (val === "showcase" || val === "aranya" || val === "aranya-crafts") {
    return "showcase";
  }
  if (val === "starter" || val === "sharma" || val === "sharma-tiffin") {
    return "starter";
  }
  if (val === "trio" || val === "suite" || val === "three") {
    return "trio";
  }
  if (val === "all") return "all";
  throw new Error(
    `Unknown --company target "${raw}". Expected showcase|starter|trio|all.`,
  );
}

export function parseDemoCliArgs(argv: string[]): DemoCliOptions {
  const positional = argv.find((a) => !a.startsWith("-")) as
    DemoCommand | undefined;
  const command: DemoCommand = positional ?? "seed";
  if (!VALID_COMMANDS.has(command)) {
    throw new Error(
      `Unknown command "${command}". Expected one of: ${[...VALID_COMMANDS].join(", ")}`,
    );
  }

  let company: DemoCompanyTarget = "all";
  let rawAsOf: string | undefined;
  let seed = 20250401;
  let scale = 1;
  let months = 18;
  let dryRun = false;
  let verifyOnly = false;
  let allowRemote = false;
  let confirm: string | null = null;
  let json = false;

  for (const arg of argv) {
    if (arg.startsWith("--company=")) {
      company = parseTarget(arg.slice("--company=".length));
    } else if (arg.startsWith("--as-of=")) {
      rawAsOf = arg.slice("--as-of=".length);
    } else if (arg.startsWith("--seed=")) {
      const parsedSeed = Number(arg.slice("--seed=".length));
      if (!Number.isInteger(parsedSeed) || parsedSeed < 0) {
        throw new Error(
          `Invalid --seed value "${arg}". Expected non-negative integer.`,
        );
      }
      seed = parsedSeed;
    } else if (arg.startsWith("--scale=")) {
      const parsedScale = Number(arg.slice("--scale=".length));
      if (
        !Number.isFinite(parsedScale) ||
        parsedScale <= 0 ||
        parsedScale > 2
      ) {
        throw new Error(`Invalid --scale value "${arg}". Expected 0.1..2.0.`);
      }
      scale = parsedScale;
    } else if (arg.startsWith("--months=")) {
      const parsedMonths = Number(arg.slice("--months=".length));
      if (
        !Number.isInteger(parsedMonths) ||
        parsedMonths < 1 ||
        parsedMonths > 36
      ) {
        throw new Error(
          `Invalid --months value "${arg}". Expected integer 1..36.`,
        );
      }
      months = parsedMonths;
    } else if (arg === "--dry-run") {
      dryRun = true;
    } else if (arg === "--verify-only") {
      verifyOnly = true;
    } else if (arg === "--allow-remote") {
      allowRemote = true;
    } else if (arg.startsWith("--confirm=")) {
      confirm = arg.slice("--confirm=".length);
    } else if (arg === "--json") {
      json = true;
    }
  }

  return {
    command: verifyOnly ? "verify" : command,
    company,
    asOf: resolveAsOfDate(rawAsOf),
    seed,
    scale,
    months,
    dryRun,
    verifyOnly,
    allowRemote,
    confirm,
    json,
  };
}

async function runCli(argv: string[]): Promise<void> {
  const options = parseDemoCliArgs(argv);

  // Offline deterministic 18-month 3-company preview/verification mode (zero DB mutation)
  if (
    options.command === "preview-trio" ||
    (options.company === "trio" &&
      (options.dryRun || options.command === "verify"))
  ) {
    const logger = new DemoLogger(options.json);
    const dataset = generateThreeCompanyDemoDataset({
      asOf: options.asOf,
      seed: options.seed,
      months: options.months,
    });
    const report = verifyThreeCompanyDataset(dataset);
    if (options.json) {
      console.log(
        JSON.stringify(
          {
            ok: report.passed,
            seed: dataset.seed,
            asOf: dataset.asOf,
            months: dataset.months,
            companies: dataset.companies.map((c) => ({
              key: c.key,
              slug: c.slug,
              legalName: c.legalName,
              gstin: c.gstin,
              monthsCovered: c.monthsCovered,
              summary: c.summary,
              gstr2bMismatches: c.gstr2bMismatches?.length ?? 0,
            })),
            checks: report.checks,
          },
          null,
          2,
        ),
      );
    } else {
      for (const c of dataset.companies) {
        logger.info(
          `${c.slug} (${c.legalName}): ${c.summary.voucherCount} vouchers, Dr=${c.summary.totalDebit} Cr=${c.summary.totalCredit}, balanced=${c.summary.isZeroSumBalanced}`,
        );
      }
      for (const chk of report.checks) {
        logger.info(
          `[${chk.passed ? "PASS" : "FAIL"}] ${chk.companyKey ? `${chk.companyKey}: ` : ""}${chk.name} — ${chk.detail}`,
        );
      }
    }
    if (!report.passed) process.exitCode = 1;
    return;
  }

  const specs = resolveDemoSpecs(options.company);

  assertSafeDemoEnvironment({
    allowRemote: options.allowRemote,
    confirm: options.confirm,
    expectedSlugs: specs.map((s) => s.slug),
  });

  // Never allow demo seed/verify commands to touch live email/WhatsApp/SMS gateways
  setDemoCommunicationForceMock(true);

  const sql = createSql();
  const logger = new DemoLogger(options.json);

  try {
    if (options.command === "remove") {
      const removed: Array<{
        slug: string;
        removedCompanyIds: string[];
        removedUserCount: number;
      }> = [];
      for (const spec of specs) {
        const res = await logger.phase(
          `Remove ${spec.slug}`,
          () => removeDemoCompany(sql, spec),
          (r) =>
            `${r.removedCompanyIds.length} company, ${r.removedUserCount} user(s)`,
        );
        removed.push({ slug: spec.slug, ...res });
      }
      if (options.json)
        console.log(JSON.stringify({ ok: true, removed }, null, 2));
      return;
    }

    if (options.command === "credentials") {
      const { readFileSync, existsSync } = await import("node:fs");
      const { resolve } = await import("node:path");
      const credPath = resolve(
        resolveDemoOutputDir(),
        ".credentials.local.json",
      );
      if (!existsSync(credPath)) {
        throw new Error(
          `Credentials file not found at ${credPath}. Run pnpm demo:seed first.`,
        );
      }
      console.log(readFileSync(credPath, "utf8"));
      return;
    }

    if (options.command === "guide-check") {
      const check = runDemoGuideCheck();
      if (options.json) {
        console.log(JSON.stringify(check, null, 2));
      } else {
        logger.info(
          `guide-check: ${check.checkedFiles.length} file(s) present, ${check.missingFiles.length} missing`,
        );
        if (check.missingFiles.length > 0) {
          console.error("Missing files:", check.missingFiles);
        }
      }
      if (!check.ok) process.exitCode = 1;
      return;
    }

    if (options.command === "verify") {
      const showcaseSpec = specs.find((s) => s.target === "showcase");
      if (!showcaseSpec) {
        throw new Error(
          "verify currently checks showcase target (--company=showcase or all).",
        );
      }
      const report = await verifyDemoShowcase(sql, showcaseSpec, options.asOf);
      if (options.json) {
        console.log(JSON.stringify({ ok: report.passed, report }, null, 2));
      } else {
        for (const c of report.checks) {
          logger.info(
            `[${c.passed ? "PASS" : "FAIL"}] #${c.id} ${c.name} — ${c.detail}`,
          );
        }
      }
      if (!report.passed) process.exitCode = 1;
      return;
    }

    // `seed` or `rebuild`
    const fyWindow = computeDemoFyWindows(options.asOf);
    const summaries: DemoSeedSummary[] = [];
    const needsTrioDataset = specs.some((s) => s.target === "trio");
    const trioDataset = needsTrioDataset
      ? generateThreeCompanyDemoDataset({
          asOf: options.asOf,
          seed: options.seed,
          months: options.months,
        })
      : null;

    for (const spec of specs) {
      if (options.command === "rebuild") {
        await logger.phase(`Clean ${spec.slug}`, () =>
          removeDemoCompany(sql, spec),
        );
      }
      logger.info(
        `${spec.slug}: anchor asOf=${fyWindow.asOf}, priorFy=${fyWindow.priorFy.name}, currentFy=${fyWindow.currentFy.name}, seed=${options.seed}`,
      );

      let counts: Record<string, number> = {};
      if (spec.target === "showcase") {
        const state = await logger.phase(
          `Seed ${spec.slug} foundation`,
          () => seedShowcaseFoundation(sql, spec, fyWindow, options.seed),
          (s) =>
            `${Object.keys(s.itemsBySku).length} items, ${Object.keys(s.partiesByKey).length} parties`,
        );
        const sim = await logger.phase(
          `Simulate ${spec.slug} 20-month transactions`,
          () => seedShowcaseTransactions(sql, state, options.seed),
          (r) =>
            `${r.totalVouchersPosted} vouchers (${r.priorFyVoucherCount} prior, ${r.currentFyVoucherCount} current)`,
        );
        const cpc = await logger.phase(
          `Seed ${spec.slug} CPC allocations, budgets & POs`,
          () => seedShowcaseCpcLayer(sql, state),
          (r) =>
            `${r.rentCycleRunCount + r.itCycleRunCount} cycle runs, 4 PO slabs`,
        );
        const bw = await logger.phase(
          `Seed ${spec.slug} bill-wise ageing, MSME 43B(h) & sales orders`,
          () => seedShowcaseBillWiseAndSalesLayer(sql, state),
          (r) =>
            `${r.quotationsCreated} quotes, ${r.salesOrdersCreated} SOs, ${r.deliveryNotesCreated} DNs, reconciled=${r.reconciled}`,
        );
        void bw;
        await markDemoSeedCompleted(
          sql,
          spec.companyId,
          state.personasByKey.owner!.userId,
          {
            slug: spec.slug,
            asOf: fyWindow.asOf,
            seed: options.seed,
            scale: options.scale,
          },
        );
        counts = {
          personas: Object.keys(state.personasByKey).length,
          godowns: Object.keys(state.godownsByKey).length,
          stockGroups: Object.keys(state.stockGroupsByKey).length,
          items: Object.keys(state.itemsBySku).length,
          ledgers: Object.keys(state.ledgersByName).length,
          parties: Object.keys(state.partiesByKey).length,
          bankAccounts: Object.keys(state.bankAccountsByKey).length,
          segments: Object.keys(state.segmentsByCode).length,
          profitCentres: Object.keys(state.profitCentresByCode).length,
          costCentres: Object.keys(state.costCentresByCode).length,
          skfs: Object.keys(state.skfsByCode).length,
          cycles: Object.keys(state.cyclesByName).length,
          budgets: Object.keys(state.budgetsByKey).length,
          charges: Object.keys(state.chargesByName).length,
          vouchersPosted: sim.totalVouchersPosted,
          priorFyVouchers: sim.priorFyVoucherCount,
          currentFyVouchers: sim.currentFyVoucherCount,
          eInvoicesGenerated: sim.eInvoiceGeneratedCount,
          eWayBillsGenerated: sim.eWayGeneratedCount,
          bankMatched: sim.bankMatchedCount,
          bankUnmatched: sim.bankUnmatchedCount,
          communicationsLogged: sim.communicationCount,
          allocationCycleRuns: cpc.rentCycleRunCount + cpc.itCycleRunCount,
          needsAllocationItems: cpc.needsAllocationVoucherIds.length,
        };
      } else if (spec.target === "trio") {
        const companyDataset = trioDataset?.companies.find(
          (c) => c.slug === spec.slug,
        );
        if (!companyDataset) {
          throw new Error(
            `Trio dataset missing entry for slug "${spec.slug}".`,
          );
        }
        const trio = await logger.phase(
          `Seed ${spec.slug} live demo company`,
          () => seedTrioCompany(sql, spec, companyDataset),
          (r) =>
            `${r.godownCount} godowns, ${r.dense.parties} parties, ${r.itemCount} items, ${r.dense.batches} batches, ${r.vouchersPosted} posted, ${r.vouchersDraft} drafts, ${r.dense.purchaseOrders} POs, ${r.dense.salesOrders} SOs, ${r.dense.bankStatementRows} bank rows, ${r.dense.gstr2bLines} GSTR-2B, ${r.dense.workTasks} tasks, ${r.dense.automations} auto, ${r.dense.captureDocs} OCR, ${r.dense.aiChats} chats, ${r.dense.aiStagedDrafts} AI drafts`,
        );
        await markDemoSeedCompleted(sql, spec.companyId, trio.ownerUserId, {
          slug: spec.slug,
          asOf: fyWindow.asOf,
          seed: options.seed,
          scale: options.scale,
        });
        counts = {
          godowns: trio.godownCount,
          accounts: trio.accountCount,
          items: trio.itemCount,
          vouchersPosted: trio.vouchersPosted,
          vouchersDraft: trio.vouchersDraft,
          ...trio.dense,
        };
      } else {
        const starter = await logger.phase(
          `Seed ${spec.slug} starter company`,
          () => seedStarterCompany(sql, spec, fyWindow, options.seed),
          (r) =>
            `${r.itemCount} items, ${r.partyCount} parties, ${r.voucherCount} vouchers`,
        );
        await markDemoSeedCompleted(sql, spec.companyId, starter.ownerUserId, {
          slug: spec.slug,
          asOf: fyWindow.asOf,
          seed: options.seed,
          scale: options.scale,
        });
        counts = {
          items: starter.itemCount,
          parties: starter.partyCount,
          vouchersPosted: starter.voucherCount,
        };
      }

      summaries.push({
        slug: spec.slug,
        companyId: spec.companyId,
        companyName: spec.companyName,
        asOf: fyWindow.asOf,
        seed: options.seed,
        priorFy: fyWindow.priorFy.name,
        currentFy: fyWindow.currentFy.name,
        phases: logger.getTimings(),
        totalDurationMs: logger.totalDurationMs(),
        counts,
      });
    }

    if (options.json) {
      console.log(JSON.stringify({ ok: true, summaries }, null, 2));
    }
  } finally {
    await sql.end({ timeout: 5 });
  }
}

const isEntrypoint =
  process.argv[1] &&
  import.meta.url.endsWith(
    process.argv[1].replace(/\\/g, "/").split("/").pop() ?? "",
  );

if (isEntrypoint) {
  runCli(process.argv.slice(2)).catch((err) => {
    console.error(
      "[demo] FAILED:",
      err instanceof Error ? (err.stack ?? err.message) : err,
    );
    process.exit(1);
  });
}
