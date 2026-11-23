import { z } from "zod";

export const PaperSizeSchema = z.enum(["A4", "A5", "Thermal80", "Thermal58"]);
export type PaperSize = z.infer<typeof PaperSizeSchema>;

export const PaperSpecSchema = z.object({
  size: PaperSizeSchema,
  orientation: z.enum(["portrait", "landscape"]).default("portrait"),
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
export type PaperSpec = z.infer<typeof PaperSpecSchema>;

export const TemplateColumnSchema = z.object({
  id: z.string(),
  label: z.string(),
  visible: z.boolean(),
  width: z.string().optional(),
  align: z.enum(["left", "center", "right"]).default("left"),
});
export type TemplateColumn = z.infer<typeof TemplateColumnSchema>;

export const TemplateDefinitionSchema = z.object({
  version: z.literal(1),
  id: z.enum([
    "modern-gst-a4",
    "thermal-pos-80mm",
    "thermal-pos-58mm",
    "classic-tally-gst",
    "minimal-service-proforma",
    "classic",
    "detailed",
    "modern",
    "minimal",
    "retail",
    "thermal80",
    "thermal58",
    "thermal",
  ]),
  name: z.string().min(1),
  category: z.enum(["gst", "trade", "service", "pos"]),
  description: z.string(),
  paperSpec: PaperSpecSchema,
  headerVariant: z.enum([
    "logoLeft",
    "logoCenter",
    "logoRight",
    "compact",
    "minimal",
  ]),
  partyLayout: z.enum(["twoColumn", "stacked", "inline", "minimal"]),
  tableStyle: z.enum(["grid", "lines", "zebra"]),
  density: z.enum(["compact", "comfortable", "spacious"]),
  columns: z.array(TemplateColumnSchema),
  showHsnSummary: z.boolean().default(true),
  showBankDetails: z.boolean().default(true),
  showUpiQr: z.boolean().default(true),
  showSignature: z.boolean().default(true),
  showTerms: z.boolean().default(true),
  showNotes: z.boolean().default(true),
  accentToken: z
    .enum(["default", "blue", "emerald", "indigo", "slate"])
    .default("default"),
});
export type TemplateDefinition = z.infer<typeof TemplateDefinitionSchema>;
