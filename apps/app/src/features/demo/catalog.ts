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
    headlineMetric: "18 months · 3 Godowns · 3 GSTR-2B flags",
    highlights: [
      "Multi-godown transfers & batch/expiry",
      "B2B e-Invoice IRNs + B2C UPI sales",
      "3 intentional GSTR-2B mismatches",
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
    headlineMetric: "18 months · BOM · PO->GRN->Bill",
    highlights: [
      "BOM production stock journals",
      "3-way match (PO -> GRN -> Bill)",
      "MSME Udyam 43B(h) aging",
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
    headlineMetric: "18 months · TDS 194J/194C · RCM",
    highlights: [
      "TDS 194J/194C & RCM legal entries",
      "CPC project cost/profit budgets",
      "2 AI OCR drafts awaiting approval",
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
