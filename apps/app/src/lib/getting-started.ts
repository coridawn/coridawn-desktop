export type MigrationSource =
  | "none"
  | "tally"
  | "busy"
  | "vyapaar"
  | "invoice";

export type GettingStartedStepId =
  | "gst_profile"
  | "priority_action"
  | "items_or_scan"
  | "pair_phone"
  | "invite_team";

export interface GettingStartedStep {
  id: GettingStartedStepId;
  title: string;
  description: string;
  ctaLabel: string;
  href?: string;
  actionKind: "link" | "companion" | "upgrade";
  upgradeHref?: string;
  badgeText?: string;
  defaultDone: boolean;
}

export interface GettingStartedStorageState {
  active: boolean;
  dismissed: boolean;
  collapsed: boolean;
  migration: MigrationSource;
  completedIds: GettingStartedStepId[];
}

export function parseMigrationSource(
  raw: string | null | undefined,
): MigrationSource {
  const clean = (raw ?? "").trim().toLowerCase();
  if (
    clean === "tally" ||
    clean === "busy" ||
    clean === "vyapaar" ||
    clean === "invoice"
  ) {
    return clean;
  }
  return "none";
}

export function getGettingStartedStorageKey(companyId: string): string {
  return `coridawn_getting_started:${companyId}`;
}

export function createInitialGettingStartedState(
  migration: MigrationSource,
): GettingStartedStorageState {
  return {
    active: true,
    dismissed: false,
    collapsed: false,
    migration,
    completedIds: ["gst_profile"],
  };
}

export function buildGettingStartedSteps(params: {
  migrationSource: MigrationSource;
  isFreePlan?: boolean;
  hasItems?: boolean;
  hasSalesInvoice?: boolean;
}): GettingStartedStep[] {
  const priorityStep: GettingStartedStep =
    params.migrationSource === "tally" ||
    params.migrationSource === "busy" ||
    params.migrationSource === "vyapaar"
      ? {
          id: "priority_action",
          title: "Import your books via Tally/Busy Bridge",
          description:
            "Sync your ledgers, stock items, and vouchers directly from TallyPrime or Busy XML.",
          ctaLabel: "Open Bridge",
          href: "/settings/bridge",
          actionKind: "link",
          badgeText:
            params.migrationSource === "tally"
              ? "Tally"
              : params.migrationSource === "busy"
                ? "Busy"
                : "Vyapaar",
          defaultDone: false,
        }
      : params.migrationSource === "invoice"
        ? {
            id: "priority_action",
            title: "Review your invoice template & numbering",
            description:
              "Confirm your GST header, bank QR details, and FY invoice prefix before billing.",
            ctaLabel: "Review template",
            href: "/settings/templates",
            actionKind: "link",
            defaultDone: false,
          }
        : {
            id: "priority_action",
            title: "Create your first GST invoice",
            description:
              "Issue a tax invoice with automatic CGST, SGST, or IGST and UPI QR.",
            ctaLabel: "Create invoice",
            href: "/vouchers/new?type=sales",
            actionKind: "link",
            defaultDone: Boolean(params.hasSalesInvoice),
          };

  return [
    {
      id: "gst_profile",
      title: "Workspace & GST profile configured",
      description:
        "Company identity, state code, and financial year are ready for GST compliance.",
      ctaLabel: "Edit profile",
      href: "/settings/profile",
      actionKind: "link",
      defaultDone: true,
    },
    priorityStep,
    {
      id: "items_or_scan",
      title: "Add your first items or scan a bill with Coridawn AI",
      description:
        "Create HSN-coded items or upload a supplier bill in Capture Inbox for AI extraction.",
      ctaLabel: "Add item",
      href: "/items/new",
      actionKind: "link",
      defaultDone: Boolean(params.hasItems),
    },
    {
      id: "pair_phone",
      title: "Pair your phone camera for barcode & bill scanning",
      description:
        "Scan a QR once to stream live barcodes and bill photos straight into your books.",
      ctaLabel: "Pair phone",
      href: "/capture/inbox",
      actionKind: "companion",
      defaultDone: false,
    },
    params.isFreePlan
      ? {
          id: "invite_team",
          title: "Invite your CA or team member",
          description:
            "Free plan includes 1 user. Upgrade to Starter or Pro to add team members & CA seats.",
          ctaLabel: "Upgrade to invite",
          href: "/settings/team",
          upgradeHref: "/billing/plans",
          actionKind: "upgrade",
          badgeText: "Pro feature",
          defaultDone: false,
        }
      : {
          id: "invite_team",
          title: "Invite your CA or team member",
          description:
            "Collaborate with your Chartered Accountant or billing staff with role-based access.",
          ctaLabel: "Invite member",
          href: "/settings/team",
          actionKind: "link",
          defaultDone: false,
        },
  ];
}

export function mergeCompletedStepIds(
  persisted: readonly GettingStartedStepId[],
  steps: readonly GettingStartedStep[],
): GettingStartedStepId[] {
  const set = new Set<GettingStartedStepId>(persisted);
  set.add("gst_profile");
  for (const step of steps) {
    if (step.defaultDone) {
      set.add(step.id);
    }
  }
  return Array.from(set);
}

export function toggleStepCompleted(
  current: readonly GettingStartedStepId[],
  stepId: GettingStartedStepId,
): GettingStartedStepId[] {
  const set = new Set(current);
  if (set.has(stepId)) {
    set.delete(stepId);
  } else {
    set.add(stepId);
  }
  return Array.from(set);
}

export function parseGettingStartedStorage(
  raw: string | null,
): GettingStartedStorageState | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<GettingStartedStorageState>;
    if (typeof parsed !== "object" || parsed === null) return null;
    const completedIds = Array.isArray(parsed.completedIds)
      ? parsed.completedIds.filter(
          (id): id is GettingStartedStepId =>
            id === "gst_profile" ||
            id === "priority_action" ||
            id === "items_or_scan" ||
            id === "pair_phone" ||
            id === "invite_team",
        )
      : ["gst_profile" as const];
    return {
      active: Boolean(parsed.active),
      dismissed: Boolean(parsed.dismissed),
      collapsed: Boolean(parsed.collapsed),
      migration: parseMigrationSource(parsed.migration),
      completedIds,
    };
  } catch {
    return null;
  }
}

export function stripOnboardingParams(
  pathname: string,
  search: string,
): string {
  const params = new URLSearchParams(
    search.startsWith("?") ? search.slice(1) : search,
  );
  params.delete("onboarding");
  params.delete("migration");
  const qs = params.toString();
  return qs ? `${pathname}?${qs}` : pathname;
}
