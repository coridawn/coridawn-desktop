import { z } from "zod";

export const HEALTH_SCORE_PILLAR_KEYS = [
  "gst_record",
  "collections",
  "books_cleanliness",
  "expense_discipline",
] as const;
export const healthScorePillarKeySchema = z.enum(HEALTH_SCORE_PILLAR_KEYS);
export type HealthScorePillarKey = z.infer<typeof healthScorePillarKeySchema>;

export const healthScorePillarStatusSchema = z.enum([
  "ok",
  "building",
  "not_applicable",
]);
export type HealthScorePillarStatus = z.infer<
  typeof healthScorePillarStatusSchema
>;

export const HEALTH_SCORE_BANDS = [
  "building",
  "getting_started",
  "steady",
  "strong",
  "excellent",
] as const;
export const healthScoreBandSchema = z.enum(HEALTH_SCORE_BANDS);
export type HealthScoreBand = z.infer<typeof healthScoreBandSchema>;

export const healthScorePillarResultSchema = z.object({
  key: healthScorePillarKeySchema,
  status: healthScorePillarStatusSchema,
  score0to100: z.number().min(0).max(100).nullable(),
  baseWeight: z.number().int().min(0).max(100),
  effectiveWeight: z.number().min(0).max(1),
  weightedContribution: z.number().min(0).max(1000).nullable(),
  inputs: z.record(z.string(), z.unknown()),
  reasons: z.array(z.string()),
});
export type HealthScorePillarResult = z.infer<
  typeof healthScorePillarResultSchema
>;

export const healthScoreOpportunitySchema = z.object({
  key: z.enum([
    "match_bank_rows",
    "clear_aged_drafts",
    "allocate_cpc_receipts",
    "collect_overdue_receivables",
    "reconcile_gstr2b",
    "unlock_gst_record",
  ]),
  pillar: healthScorePillarKeySchema,
  actionCount: z.number().int().nonnegative(),
  effortWeight: z.number().positive(),
  estimatedDeltaPoints: z.number().int().nonnegative(),
});
export type HealthScoreOpportunity = z.infer<
  typeof healthScoreOpportunitySchema
>;

export const healthScoreSnapshotDtoSchema = z.object({
  id: z.string().uuid().optional(),
  formulaVersion: z.string(),
  snapshotIstDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  score: z.number().int().min(0).max(1000).nullable(),
  band: healthScoreBandSchema,
  isBuildingHistory: z.boolean(),
  isGstRegistered: z.boolean(),
  activeAreasCount: z.number().int().min(0).max(4),
  applicableAreasCount: z.number().int().min(0).max(4),
  pillars: z.record(healthScorePillarKeySchema, healthScorePillarResultSchema),
  weightsUsed: z.record(healthScorePillarKeySchema, z.number()),
  opportunities: z.array(healthScoreOpportunitySchema),
  explainer: z.string(),
  inputsHash: z.string(),
  computedAt: z.string(),
});
export type HealthScoreSnapshotDto = z.infer<
  typeof healthScoreSnapshotDtoSchema
>;

export const WORK_XP_SOURCE_TYPES = [
  "task_completed",
  "auto_task_resolved",
  "bank_row_matched",
  "clean_import_committed",
  "duplicate_resolved",
  "gst_filing_recorded",
] as const;
export const workXpSourceTypeSchema = z.enum(WORK_XP_SOURCE_TYPES);
export type WorkXpSourceType = z.infer<typeof workXpSourceTypeSchema>;

export const WORK_BADGE_KEYS = [
  "first_task_done",
  "ten_tasks_done",
  "fifty_tasks_done",
  "inbox_zero",
  "streak_7d",
  "streak_30d",
  "duplicate_slayer",
  "clean_importer",
  "bank_matcher",
  "gst_on_time",
  "score_steady",
  "score_strong",
] as const;
export const workBadgeKeySchema = z.enum(WORK_BADGE_KEYS);
export type WorkBadgeKey = z.infer<typeof workBadgeKeySchema>;

export const workBadgeDtoSchema = z.object({
  key: workBadgeKeySchema,
  title: z.string(),
  description: z.string(),
  unlocked: z.boolean(),
  unlockedAt: z.string().nullable(),
});
export type WorkBadgeDto = z.infer<typeof workBadgeDtoSchema>;

export const workXpSummaryDtoSchema = z.object({
  totalXp: z.number().int().nonnegative(),
  todayXp: z.number().int().nonnegative(),
  dailyCap: z.number().int().positive(),
  level: z.number().int().positive(),
  xpIntoLevel: z.number().int().nonnegative(),
  xpForNextLevel: z.number().int().nonnegative(),
  streakDays: z.number().int().nonnegative(),
  badges: z.array(workBadgeDtoSchema),
});
export type WorkXpSummaryDto = z.infer<typeof workXpSummaryDtoSchema>;

export const workScorePrefDtoSchema = z.object({
  showXpUi: z.boolean(),
  pulseOptIn: z.boolean(),
  updatedAt: z.string().nullable(),
});
export type WorkScorePrefDto = z.infer<typeof workScorePrefDtoSchema>;

export const updateWorkScorePrefSchema = z.object({
  showXpUi: z.boolean().optional(),
  pulseOptIn: z.boolean().optional(),
});
export type UpdateWorkScorePrefInput = z.infer<
  typeof updateWorkScorePrefSchema
>;

export const workScorePayloadDtoSchema = z.object({
  score: healthScoreSnapshotDtoSchema,
  xp: workXpSummaryDtoSchema,
  pref: workScorePrefDtoSchema,
  teamPulseEnabled: z.boolean(),
});
export type WorkScorePayloadDto = z.infer<typeof workScorePayloadDtoSchema>;

export const teamPulseMemberRowSchema = z.object({
  userId: z.string(),
  name: z.string(),
  role: z.string(),
  completed7dCount: z.number().int().nonnegative(),
  completed30dCount: z.number().int().nonnegative(),
  xp7d: z.number().int().nonnegative(),
  xpTotal: z.number().int().nonnegative(),
  isSelf: z.boolean(),
});
export type TeamPulseMemberRowDto = z.infer<typeof teamPulseMemberRowSchema>;

export const teamPulsePayloadDtoSchema = z.object({
  enabled: z.boolean(),
  optedInCount: z.number().int().nonnegative(),
  members: z.array(teamPulseMemberRowSchema),
});
export type TeamPulsePayloadDto = z.infer<typeof teamPulsePayloadDtoSchema>;
