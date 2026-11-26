import { z } from "zod";

export const assistLevelSchema = z.enum(["off", "quiet", "helpful"]);
export type AssistLevel = z.infer<typeof assistLevelSchema>;

export const assistOutcomeSchema = z.enum([
  "shown",
  "accepted",
  "dismissed",
  "muted",
  "undone",
  "error",
  "skipped",
]);
export type AssistOutcome = z.infer<typeof assistOutcomeSchema>;

export const assistModeSchema = z.enum(["local", "hosted"]);
export type AssistMode = z.infer<typeof assistModeSchema>;

export const userAssistPrefDtoSchema = z.object({
  assistLevel: assistLevelSchema,
  mutedKeys: z.array(z.string()),
  updatedAt: z.string().nullable(),
});
export type UserAssistPrefDto = z.infer<typeof userAssistPrefDtoSchema>;

export const updateUserAssistPrefSchema = z.object({
  assistLevel: assistLevelSchema.optional(),
  muteKey: z.string().min(1).max(80).optional(),
  unmuteKey: z.string().min(1).max(80).optional(),
  resetMuted: z.boolean().optional(),
});
export type UpdateUserAssistPrefInput = z.infer<
  typeof updateUserAssistPrefSchema
>;

export const palSuggestRequestSchema = z.object({
  action: z.literal("suggest"),
  fieldKey: z.string().min(1).max(80),
  value: z.string().max(500).default(""),
  inputType: z.string().max(40).optional(),
  fieldName: z.string().max(80).optional(),
  explicit: z.boolean().optional().default(false),
  context: z.record(z.string(), z.string().max(120)).optional(),
});
export type PalSuggestRequest = z.infer<typeof palSuggestRequestSchema>;

export const palOutcomeRequestSchema = z.object({
  action: z.literal("outcome"),
  fieldKey: z.string().min(1).max(80),
  inputHash: z.string().min(1).max(128),
  mode: assistModeSchema,
  outcome: assistOutcomeSchema,
  tokensUsed: z.number().int().min(0).max(50_000).optional().default(0),
  latencyMs: z.number().int().min(0).max(60_000).optional().default(0),
});
export type PalOutcomeRequest = z.infer<typeof palOutcomeRequestSchema>;

export const palSuggestionDtoSchema = z.object({
  fieldKey: z.string(),
  suggestedValue: z.string().nullable(),
  hintTitle: z.string(),
  hintDetail: z.string(),
  mode: assistModeSchema,
  confidence: z.enum(["deterministic", "high", "medium"]),
  inputHash: z.string(),
  tokensUsed: z.number().int(),
  latencyMs: z.number().int(),
});
export type PalSuggestionDto = z.infer<typeof palSuggestionDtoSchema>;

export const palSuggestResponseSchema = z.object({
  blocked: z.boolean(),
  muted: z.boolean(),
  assistLevel: assistLevelSchema,
  suggestion: palSuggestionDtoSchema.nullable(),
});
export type PalSuggestResponse = z.infer<typeof palSuggestResponseSchema>;
