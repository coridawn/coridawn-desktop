import { generateKeyPairSync } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  ALLOWED_CHAT_VERTEX_MODELS,
  MAX_VERTEX_MODEL,
  assertAllowedModel,
  getScoutModelConfig,
  resolveCappedModel,
  resolveScoutModel,
  selectThinkingLevelForTask,
} from "../sdk/provider";
import { buildFailoverChain } from "../sdk/model-router";
import {
  STATIC_SCOUT_SYSTEM_PREFIX,
  splitPromptPrefixAndSuffix,
} from "../sdk/prompt";
import { pruneCompletedToolPayloads } from "../sdk/turn-summarizer";
import {
  normalizeGenaiThinkingLevel,
  normalizeThinkingLevel,
} from "../thinking-level";

const { privateKey: TEST_RSA_PEM } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
  privateKeyEncoding: { type: "pkcs8", format: "pem" },
  publicKeyEncoding: { type: "spki", format: "pem" },
});

const VERTEX_TEST_ENV: NodeJS.ProcessEnv = {
  GOOGLE_CLOUD_PROJECT: "triple-skein-516314-m3",
  GOOGLE_CLIENT_EMAIL: "indi@demo.iam.gserviceaccount.com",
  GOOGLE_PRIVATE_KEY: TEST_RSA_PEM,
  INDI_VERTEX_CHAT_LOCATION: "global",
};

describe("Model Ceiling & Thinking-Level Guardrails", () => {
  it("keeps every tier and failover chain strictly within the approved allowlist", async () => {
    expect(MAX_VERTEX_MODEL).toBe("gemini-4-hydrogen");
    expect(Array.from(ALLOWED_CHAT_VERTEX_MODELS).sort()).toEqual([
      "gemini-3.5-flash-lite",
      "gemini-3.8-flash",
      "gemini-4-hydrogen",
    ]);

    const cfg = getScoutModelConfig(VERTEX_TEST_ENV);
    expect(ALLOWED_CHAT_VERTEX_MODELS.has(cfg.liteModel)).toBe(true);
    expect(ALLOWED_CHAT_VERTEX_MODELS.has(cfg.fastModel)).toBe(true);
    expect(ALLOWED_CHAT_VERTEX_MODELS.has(cfg.smartModel)).toBe(true);
    expect(ALLOWED_CHAT_VERTEX_MODELS.has(cfg.auditModel)).toBe(true);
    expect(cfg.auditModel).toBe("gemini-4-hydrogen");

    for (const tier of ["lite", "fast", "smart", "audit"] as const) {
      const chain = await buildFailoverChain(tier, { env: VERTEX_TEST_ENV });
      expect(chain.length).toBeGreaterThan(0);
      for (const candidate of chain) {
        if (candidate.providerLabel === "vertex") {
          expect(ALLOWED_CHAT_VERTEX_MODELS.has(candidate.modelId)).toBe(true);
        }
      }
    }
  });

  it("clamps disallowed higher-tier or pro models to gemini-4-hydrogen", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const disallowed = [
        "gemini-4-neon",
        "gemini-4-carbon",
        "gemini-4-argon",
        "gemini-2.5-pro",
        "gemini-3.5-pro",
        "gemini-ultra",
      ];

      for (const model of disallowed) {
        expect(assertAllowedModel(model)).toBe("gemini-4-hydrogen");
        expect(resolveCappedModel(model)).toBe("gemini-4-hydrogen");
      }

      const pollutedEnv: NodeJS.ProcessEnv = {
        ...VERTEX_TEST_ENV,
        INDI_MODEL_LITE: "gemini-4-carbon",
        INDI_MODEL_FAST: "gemini-4-argon",
        INDI_MODEL_SMART: "gemini-4-neon",
        INDI_MODEL_AUDIT: "gemini-2.5-pro",
      };

      const cfg = getScoutModelConfig(pollutedEnv);
      expect(cfg.liteModel).toBe("gemini-3.5-flash-lite");
      expect(cfg.fastModel).toBe("gemini-3.8-flash");
      expect(cfg.smartModel).toBe("gemini-4-hydrogen");
      expect(cfg.auditModel).toBe("gemini-4-hydrogen");

      const smartTarget = await resolveScoutModel("smart", undefined, {
        env: pollutedEnv,
      });
      expect(smartTarget?.modelId).toBe("gemini-4-hydrogen");
      expect(warnSpy).toHaveBeenCalled();
    } finally {
      warnSpy.mockRestore();
    }
  });

  it("normalizes thinkingLevel per model capability without invalid enums", () => {
    // gemini-3.5-flash-lite: minimal | low | medium | high (no xhigh)
    expect(normalizeThinkingLevel("gemini-3.5-flash-lite", "minimal")).toBe(
      "minimal",
    );
    expect(normalizeThinkingLevel("gemini-3.5-flash-lite", "xhigh")).toBe(
      "high",
    );
    expect(
      normalizeGenaiThinkingLevel("gemini-3.5-flash-lite", "MINIMAL"),
    ).toBe("MINIMAL");
    expect(normalizeGenaiThinkingLevel("gemini-3.5-flash-lite", "XHIGH")).toBe(
      "HIGH",
    );

    // gemini-3.8-flash: low | medium | high (no minimal, no xhigh)
    expect(normalizeThinkingLevel("gemini-3.8-flash", "minimal")).toBe("low");
    expect(normalizeThinkingLevel("gemini-3.8-flash", "xhigh")).toBe("high");
    expect(normalizeGenaiThinkingLevel("gemini-3.8-flash", "MINIMAL")).toBe(
      "LOW",
    );
    expect(normalizeGenaiThinkingLevel("gemini-3.8-flash", "XHIGH")).toBe(
      "HIGH",
    );

    // gemini-4-hydrogen: low | medium | high | xhigh (no minimal)
    expect(normalizeThinkingLevel("gemini-4-hydrogen", "minimal")).toBe("low");
    expect(normalizeThinkingLevel("gemini-4-hydrogen", "medium")).toBe(
      "medium",
    );
    expect(normalizeThinkingLevel("gemini-4-hydrogen", "high")).toBe("high");
    expect(normalizeThinkingLevel("gemini-4-hydrogen", "xhigh")).toBe("xhigh");
    expect(normalizeGenaiThinkingLevel("gemini-4-hydrogen", "MINIMAL")).toBe(
      "LOW",
    );
    expect(normalizeGenaiThinkingLevel("gemini-4-hydrogen", "XHIGH")).toBe(
      "XHIGH",
    );
  });

  it("uses explicit medium in Auto mode, high on audit/repair, and gated xhigh", () => {
    expect(
      selectThinkingLevelForTask("Stage 5 P&L allocations", "smart", "auto"),
    ).toBe("medium");

    expect(
      selectThinkingLevelForTask(
        "Create a MacBook Air stock item",
        "fast",
        "auto",
      ),
    ).toBe("low");

    expect(
      selectThinkingLevelForTask("Reconcile GSTR-2B mismatch", "smart", "auto"),
    ).toBe("high");

    expect(
      selectThinkingLevelForTask("Retry staged voucher", "smart", "auto", {
        isValidatorRepair: true,
      }),
    ).toBe("high");

    expect(selectThinkingLevelForTask("Audit ledger", "audit", "smart")).toBe(
      "high",
    );

    expect(
      selectThinkingLevelForTask("Deep forensic audit", "audit", "smart", {
        deepForensicOptIn: true,
      }),
    ).toBe("xhigh");
  });

  it("contains zero production references to gemini-4-neon, gemini-4-carbon, or gemini-4-argon", () => {
    const repoRoot = path.resolve(__dirname, "../../../..");
    const scanDirs = [
      path.join(repoRoot, "packages", "ai", "src"),
      path.join(repoRoot, "apps", "app", "src"),
    ];
    const disallowedPattern = /\bgemini-4-(?:neon|carbon|argon)\b/i;
    const violations: string[] = [];

    function walk(dir: string) {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          if (entry.name === "__tests__" || entry.name === "node_modules") {
            continue;
          }
          walk(fullPath);
        } else if (/\.(?:ts|tsx|js|jsx|mjs|cjs)$/.test(entry.name)) {
          const normalized = fullPath.replace(/\\/g, "/");
          // provider.ts defines the explicit DISALLOWED_HIGHER_TIER_PATTERN blocklist
          if (normalized.endsWith("/packages/ai/src/sdk/provider.ts")) {
            continue;
          }
          const content = fs.readFileSync(fullPath, "utf8");
          if (disallowedPattern.test(content)) {
            violations.push(normalized);
          }
        }
      }
    }

    for (const dir of scanDirs) {
      if (fs.existsSync(dir)) walk(dir);
    }

    expect(violations).toEqual([]);
  });

  it("keeps STATIC_SCOUT_SYSTEM_PREFIX byte-identical across consecutive turns and prunes completed tool JSON", () => {
    const turn1 = splitPromptPrefixAndSuffix({
      companyName: "Synthetic Demo Traders",
      gstin: "27SYNTH0000A1Z5",
      todayIso: "2026-12-13",
      pageContext: { pathname: "/items", pageTitle: "Items" },
    });
    const turn2 = splitPromptPrefixAndSuffix({
      companyName: "Synthetic Demo Traders",
      gstin: "27SYNTH0000A1Z5",
      todayIso: "2026-12-14",
      pageContext: { pathname: "/vouchers/new", pageTitle: "New Voucher" },
    });

    expect(turn1.staticPrefix).toBe(STATIC_SCOUT_SYSTEM_PREFIX);
    expect(turn2.staticPrefix).toBe(turn1.staticPrefix);
    expect(turn2.tenantContext).toBe(turn1.tenantContext);
    expect(turn2.dynamicSuffix).not.toBe(turn1.dynamicSuffix);

    const history = [
      {
        id: "u1",
        role: "user" as const,
        parts: [{ type: "text" as const, text: "Stage MacBook Air" }],
      },
      {
        id: "a1",
        role: "assistant" as const,
        parts: [
          { type: "reasoning" as const, text: "Internal reasoning steps..." },
          {
            type: "tool-stage_draft_item" as const,
            toolCallId: "tc-1",
            state: "output-available" as const,
            input: { name: "MacBook Air", gstRate: "18" },
            output: {
              kind: "staged_workspace_change",
              stagedId: "chg-123",
              entityType: "stock_item",
              label: "MacBook Air",
              status: "ready",
              fields: { description: "x".repeat(600) },
            },
          },
          { type: "text" as const, text: "Staged MacBook Air for review." },
        ],
      },
      {
        id: "u2",
        role: "user" as const,
        parts: [{ type: "text" as const, text: "Change price to 92900" }],
      },
    ];

    const pruned = pruneCompletedToolPayloads(history as never);
    const a1Text = JSON.stringify(pruned[1]);
    expect(a1Text).not.toContain("x".repeat(50));
    expect(a1Text).not.toContain("Internal reasoning");
    expect(a1Text).toContain("chg-123");
    expect(a1Text).toContain("MacBook Air");
  });
});
