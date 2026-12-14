import { describe, expect, it } from "vitest";
import {
  buildScoutCompactSystemPrompt,
  createSafeDeltaFilter,
  sanitizeToolSlugLeakage,
} from "../server";
import {
  isUuidLike,
  resolveRouteAtlasEntry,
  sanitizePageContextSnapshot,
  stripUuidsFromText,
} from "../index";

describe("Phase 2 Copilot Brain: Zero Hallucination, Persona Hook & Tool-Slug Guardrails", () => {
  it("injects empty-workspace zero-hallucination guard when entity counts are zero", () => {
    const prompt = buildScoutCompactSystemPrompt({
      companyName: "Fresh Startup Pvt Ltd",
      gstin: null,
      workspaceSnapshot: {
        fyLabel: "FY 2026-27",
        stateCode: "27",
        userRole: "owner",
        counts: { parties: 0, items: 0, stockGroups: 0, vouchers: 0 },
      },
      authorizedCompanies: [
        { id: "c1", name: "Fresh Startup Pvt Ltd", role: "owner", gstin: null },
        {
          id: "c2",
          name: "Sister Concern LLP",
          role: "admin",
          gstin: "27ABCDE1234F1Z5",
        },
      ],
    });

    expect(prompt).toContain("EMPTY WORKSPACE NOTICE");
    expect(prompt).toContain(
      "Parties=0 | Items=0 | Stock Groups=0 | Vouchers=0",
    );
    expect(prompt).toContain("AUTHORIZED COMPANIES FOR THIS USER");
    expect(prompt).toContain("Sister Concern LLP");
  });

  it("preserves personaToneBlock strictly AFTER CORE RULES for gamification compatibility", () => {
    const prompt = buildScoutCompactSystemPrompt({
      companyName: "Demo Co",
      personaToneBlock: "PERSONA_TONE: Encouraging Founder Co-Pilot",
    });

    const coreIdx = prompt.indexOf("CORE RULES:");
    const personaIdx = prompt.indexOf(
      "PERSONA_TONE: Encouraging Founder Co-Pilot",
    );
    expect(coreIdx).toBeGreaterThan(-1);
    expect(personaIdx).toBeGreaterThan(coreIdx);
  });

  it("caps injected userPreferences at ~150 tokens cleanly", () => {
    const longPrefs = Array.from({ length: 12 }, (_, idx) =>
      `Preference number ${idx + 1} with detailed accounting instructions for concise tables and INR figures`.slice(
        0,
        110,
      ),
    );
    const prompt = buildScoutCompactSystemPrompt({
      companyName: "Demo Co",
      userPreferences: longPrefs,
    });
    const sectionStart = prompt.indexOf("USER PREFERENCES");
    expect(sectionStart).toBeGreaterThan(-1);
    const section = prompt.slice(sectionStart);
    expect(section.length).toBeLessThanOrEqual(700);
  });

  it("strips raw snake_case tool slugs in delta streams and structured helpers", () => {
    expect(
      sanitizeToolSlugLeakage(
        "Running `draft_invoice` and `stage_draft_item` now",
      ),
    ).toBe("Running draft invoice and stage draft item now");
    const delta = createSafeDeltaFilter();
    const out = [
      delta("Preparing "),
      delta("`create_invoice_draft` "),
      delta("for you."),
    ].join("");
    expect(out).toBe("Preparing create invoice draft for you.");
    expect(out).not.toContain("create_invoice_draft");
  });

  it("blocks hyphenated and space-separated UUIDs from route atlas, context snapshots, and text sanitizers", () => {
    const rawUuid = "2d28d753-00bd-4ae1-800f-3d309336addf";
    const spacedUuid = "2d28d753 00bd 4ae1 800f 3d309336addf";
    expect(isUuidLike(rawUuid)).toBe(true);
    expect(isUuidLike(spacedUuid)).toBe(true);
    expect(isUuidLike("2d28d75300bd4ae1800f3d309336addf")).toBe(true);
    expect(isUuidLike("cost-centres")).toBe(false);
    expect(isUuidLike("assistant")).toBe(false);

    expect(sanitizeToolSlugLeakage(`Viewing ${spacedUuid} via get_gst_summary`)).toBe(
      "Viewing via get gst summary",
    );
    expect(stripUuidsFromText(`/assistant/${rawUuid} ${spacedUuid}`)).toBe(
      "/assistant",
    );
    expect(resolveRouteAtlasEntry(`/assistant/${rawUuid}`).title).toBe(
      "Coridawn Scout",
    );
    const snap = sanitizePageContextSnapshot({
      pathname: `/assistant/${rawUuid}`,
      pageTitle: spacedUuid,
    });
    expect(snap?.pageTitle).toBe("Coridawn Scout");
    expect(snap?.pathname).toBe("/assistant");
  });
});
