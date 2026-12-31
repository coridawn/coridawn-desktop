import type { DemoWorkspaceItem, DemoWorkspaceKey } from "./types";

export const DEMO_WORKSPACE_CATALOG: ReadonlyArray<DemoWorkspaceItem> = [
  {
    key: "fmcg_distributor",
    slug: "apex-distributors",
    companyId: "demo-apex-distributors",
    legalName: "Apex Precision Distributors Pvt. Ltd.",
    shortName: "Apex Dist.",
    monogram: "AP",
    stateName: "Maharashtra",
    stateCode: "27",
    archetypeLabel: "FMCG & B2B Wholesale",
    headlineMetric: "18 months · 3 Godowns · Batch/Expiry · 5 GSTR-2B Flags",
    highlights: [
      "Multi-godown transfers, batch expiry & alt units (CTN/PCS)",
      "B2B e-Invoice IRNs, e-Way Bills & dealer credit ageing",
      "GSTR-2B mismatches, Capture OCR, Bank Reco & Scout AI drafts",
    ],
    tone: "info",
    shortcutDigit: "1",
    unreadDraftCount: 3,
  },
  {
    key: "manufacturing_sme",
    slug: "kora-components",
    companyId: "demo-kora-components",
    legalName: "Kora Precision Components Pvt. Ltd.",
    shortName: "Kora Mfg.",
    monogram: "KC",
    stateName: "Gujarat",
    stateCode: "24",
    archetypeLabel: "Manufacturing SME",
    headlineMetric: "18 months · BOM · 3-Way Match · CPC · MSME 43B(h)",
    highlights: [
      "Multi-level BOM, scrap & precision production journals",
      "Full PO -> GRN -> Bill 3-way match across 6 lifecycle states",
      "CPC budgets, Export LUT & overdue MSME 43B(h) alerts",
    ],
    tone: "success",
    shortcutDigit: "2",
    unreadDraftCount: 1,
  },
  {
    key: "services_agency",
    slug: "verma-advisory",
    companyId: "demo-verma-advisory",
    legalName: "Verma & Co. Advisory LLP",
    shortName: "Verma Adv.",
    monogram: "VA",
    stateName: "Delhi",
    stateCode: "07",
    archetypeLabel: "GST Services & Advisory",
    headlineMetric: "18 months · TDS/RCM · CPC Budgets · Doc Studio · AI",
    highlights: [
      "TDS 194J/194C/194I/194H + Advocate & SaaS Import RCM",
      "Practice CPC budgets, Capture OCR & retainer automations",
      "Document Studio templates + 3 Scout AI drafts ready to approve",
    ],
    tone: "primary",
    shortcutDigit: "3",
    unreadDraftCount: 2,
  },
];

export function resolveDemoWorkspace(
  keyOrSlugOrId?: string | null,
): DemoWorkspaceItem {
  if (!keyOrSlugOrId) return DEMO_WORKSPACE_CATALOG[0]!;
  const needle = keyOrSlugOrId.trim().toLowerCase();
  return (
    DEMO_WORKSPACE_CATALOG.find(
      (w) =>
        w.key.toLowerCase() === needle ||
        w.slug.toLowerCase() === needle ||
        w.companyId.toLowerCase() === needle,
    ) ?? DEMO_WORKSPACE_CATALOG[0]!
  );
}

export function buildSwitcherRailState(
  workspaces: ReadonlyArray<DemoWorkspaceItem>,
  activeKeyOrId?: string | null,
): DemoWorkspaceItem[] {
  if (workspaces.length === 0) return [];
  const active = activeKeyOrId
    ? workspaces.find(
        (w) => w.key === activeKeyOrId || w.companyId === activeKeyOrId,
      )
    : undefined;
  const resolvedActiveKey = active?.key ?? workspaces[0]!.key;
  return workspaces.map((w) => ({
    ...w,
    isActive: w.key === resolvedActiveKey,
  }));
}

export function getWorkspaceByShortcutDigit(
  workspaces: ReadonlyArray<DemoWorkspaceItem>,
  digit: string,
): DemoWorkspaceItem | null {
  return workspaces.find((w) => w.shortcutDigit === digit) ?? null;
}

export function getToneBadgeVariant(
  tone: DemoWorkspaceItem["tone"],
): "info-light" | "success-light" | "primary-light" | "warning-light" {
  switch (tone) {
    case "info":
      return "info-light";
    case "success":
      return "success-light";
    case "warning":
      return "warning-light";
    case "primary":
    default:
      return "primary-light";
  }
}

export function getWorkspaceKeyFromSlug(slug: string): DemoWorkspaceKey | null {
  const match = DEMO_WORKSPACE_CATALOG.find((w) => w.slug === slug);
  return match?.key ?? null;
}
