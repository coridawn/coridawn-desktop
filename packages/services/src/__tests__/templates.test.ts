import { describe, it, expect } from "vitest";
import { z } from "zod";

const PaperSpecSchema = z.object({
  size: z.enum(["A4", "A5", "Thermal80", "Thermal58"]),
  orientation: z.enum(["portrait", "landscape"]),
  widthMm: z.number().positive(),
  heightMm: z.number().positive().nullable(),
  widthPx: z.number().positive(),
  heightPx: z.number().positive().nullable(),
  marginsMm: z.object({
    top: z.number().min(0),
    right: z.number().min(0),
    bottom: z.number().min(0),
    left: z.number().min(0),
  }),
});

const TemplateDefinitionSchema = z.object({
  version: z.literal(1),
  id: z.enum(["classic", "detailed", "modern", "minimal", "retail", "thermal80"]),
  name: z.string().min(1),
  category: z.enum(["gst", "trade", "service", "pos"]),
  description: z.string(),
  paperSpec: PaperSpecSchema,
  headerVariant: z.enum(["logoLeft", "logoCenter", "logoRight", "compact", "minimal"]),
  partyLayout: z.enum(["twoColumn", "stacked", "inline", "minimal"]),
  tableStyle: z.enum(["grid", "lines", "zebra"]),
  density: z.enum(["compact", "comfortable", "spacious"]),
  columns: z.array(
    z.object({
      id: z.string(),
      label: z.string(),
      visible: z.boolean(),
      width: z.string().optional(),
      align: z.enum(["left", "center", "right"]).default("left"),
    }),
  ),
  showHsnSummary: z.boolean(),
  showBankDetails: z.boolean(),
  showUpiQr: z.boolean(),
  showSignature: z.boolean(),
  showTerms: z.boolean(),
  showNotes: z.boolean(),
  accentToken: z.enum(["default", "blue", "emerald", "indigo", "slate"]),
});

describe("Templates Engine & Built-ins Gate (W3 / D13)", () => {
  it("verifies that all 6 built-in templates satisfy the TemplateDefinition schema", async () => {
    const { BUILTIN_TEMPLATES, getTemplateDefinition } = await import(
      "../../../../apps/app/src/modules/transactions/components/entry-flow/v3/templates/registry"
    );

    const templateIds = Object.keys(BUILTIN_TEMPLATES);
    expect(templateIds).toContain("classic");
    expect(templateIds).toContain("detailed");
    expect(templateIds).toContain("modern");
    expect(templateIds).toContain("minimal");
    expect(templateIds).toContain("retail");
    expect(templateIds).toContain("thermal80");

    for (const [id, tpl] of Object.entries(BUILTIN_TEMPLATES)) {
      const parsed = TemplateDefinitionSchema.safeParse(tpl);
      expect(parsed.success, `Template ${id} must satisfy schema`).toBe(true);
    }

    // Default template verification (D13: Default must be Classic GST Invoice, never thermal)
    const defaultTemplate = getTemplateDefinition();
    expect(defaultTemplate.id).toBe("classic");
    expect(defaultTemplate.paperSpec.size).toBe("A4");
    expect(defaultTemplate.paperSpec.widthPx).toBe(794);
    expect(defaultTemplate.paperSpec.heightPx).toBe(1123);

    // Thermal spec verification (D13: Thermal template changes paper spec to 80mm roll)
    const thermal = BUILTIN_TEMPLATES.thermal80!;
    expect(thermal.paperSpec.size).toBe("Thermal80");
    expect(thermal.paperSpec.widthMm).toBe(80);
    expect(thermal.paperSpec.widthPx).toBe(302);
    expect(thermal.paperSpec.heightMm).toBeNull();
    expect(thermal.paperSpec.heightPx).toBeNull();
  });
});
