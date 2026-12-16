import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  decideWorkspaceEntryRoute,
  filterWorkspacesForHub,
  formatStateCodeChip,
  getCompanyMonogramText,
  isSwitchModeQuery,
  maskGstin,
  resolvePlanBadgeInfo,
  sortWorkspacesForHub,
  stepSelectedIndex,
} from "../lib/workspace-routing";
import {
  buildGettingStartedSteps,
  createInitialGettingStartedState,
  getGettingStartedStorageKey,
  mergeCompletedStepIds,
  parseGettingStartedStorage,
  parseMigrationSource,
  stripOnboardingParams,
  toggleStepCompleted,
} from "../lib/getting-started";

describe("Phase 1: Smart Post-Sign-In Workspace Routing", () => {
  it("redirects 0-company users to accounts onboarding with ?new=1 (preserving local dev origin)", () => {
    const prod = decideWorkspaceEntryRoute({
      workspaceCount: 0,
      accountsUrl: "https://accounts.coridawn.com",
    });
    assert.deepEqual(prod, {
      action: "redirect",
      destination: "https://accounts.coridawn.com/onboarding?new=1",
    });

    const local = decideWorkspaceEntryRoute({
      workspaceCount: 0,
      accountsUrl: "http://localhost:3001/",
    });
    assert.deepEqual(local, {
      action: "redirect",
      destination: "http://localhost:3001/onboarding?new=1",
    });
  });

  it("auto-redirects 1-company users directly into /c/[handle] and persists handle", () => {
    const decision = decideWorkspaceEntryRoute({
      workspaceCount: 1,
      firstHandle: "kaveri-traders",
      autoOpenSingleCompany: true,
      switchMode: false,
      search: "?onboarding=complete&migration=tally",
      accountsUrl: "https://accounts.coridawn.com",
    });
    assert.deepEqual(decision, {
      action: "redirect",
      destination: "/c/kaveri-traders?onboarding=complete&migration=tally",
      persistHandle: "kaveri-traders",
    });
  });

  it("honors ?switch=1 override even for single-company users", () => {
    assert.equal(isSwitchModeQuery(new URLSearchParams("switch=1")), true);
    assert.equal(isSwitchModeQuery(new URLSearchParams("")), false);

    const decision = decideWorkspaceEntryRoute({
      workspaceCount: 1,
      firstHandle: "kaveri-traders",
      autoOpenSingleCompany: true,
      switchMode: true,
      search: "?switch=1",
      accountsUrl: "https://accounts.coridawn.com",
    });
    assert.deepEqual(decision, {
      action: "rewrite_choose",
      destination: "/choose?switch=1",
    });
  });

  it("routes 2+ company users to the Workspace Hub", () => {
    const decision = decideWorkspaceEntryRoute({
      workspaceCount: 3,
      firstHandle: "kaveri-traders",
      autoOpenSingleCompany: true,
      switchMode: false,
      search: "",
      accountsUrl: "https://accounts.coridawn.com",
    });
    assert.deepEqual(decision, {
      action: "rewrite_choose",
      destination: "/choose",
    });
  });
});

describe("Phase 2: Workspace Hub Search, Pin Ordering, Keyboard Selection & Plan Badges", () => {
  const sampleCompanies = [
    {
      id: "c1",
      handle: "kaveri-traders",
      name: "Kaveri Traders",
      legalName: "Kaveri Traders Pvt Ltd",
      gstin: "07SYNTH0000A1Z3",
      stateCode: "07",
      isLastActive: false,
    },
    {
      id: "c2",
      handle: "narmada-foods",
      name: "Narmada Foods",
      legalName: "Narmada Foods LLP",
      gstin: "27DUMMY0000A1Z5",
      stateCode: "27",
      isLastActive: false,
    },
    {
      id: "c3",
      handle: "aranya-crafts",
      name: "Aranya Crafts",
      legalName: "Aranya Crafts Studio",
      gstin: null,
      stateCode: "29",
      isLastActive: false,
    },
  ];

  it("filters workspaces by name, handle, GSTIN, and state chip", () => {
    assert.deepEqual(
      filterWorkspacesForHub(sampleCompanies, "narmada").map((c) => c.id),
      ["c2"],
    );
    assert.deepEqual(
      filterWorkspacesForHub(sampleCompanies, "07SYNTH").map((c) => c.id),
      ["c1"],
    );
    assert.deepEqual(
      filterWorkspacesForHub(sampleCompanies, "DL 07").map((c) => c.id),
      ["c1"],
    );
    assert.deepEqual(
      filterWorkspacesForHub(sampleCompanies, "aranya-crafts").map((c) => c.id),
      ["c3"],
    );
  });

  it("sorts pinned workspaces first, followed by last opened workspace", () => {
    const sorted = sortWorkspacesForHub(
      sampleCompanies,
      ["c3"],
      "narmada-foods",
    );
    assert.deepEqual(
      sorted.map((c) => c.id),
      ["c3", "c2", "c1"],
    );
  });

  it("steps keyboard highlight index smoothly across ↑ / ↓", () => {
    assert.equal(stepSelectedIndex(0, 1, 3), 1);
    assert.equal(stepSelectedIndex(2, 1, 3), 0);
    assert.equal(stepSelectedIndex(0, -1, 3), 2);
    assert.equal(stepSelectedIndex(0, 1, 0), 0);
  });

  it("formats Indian state chips, masked GSTINs, and company monograms", () => {
    assert.equal(maskGstin("07SYNTH0000A1Z3"), "07SYNT…1Z3");
    assert.equal(maskGstin(null), null);
    assert.equal(formatStateCodeChip("07", null), "DL 07");
    assert.equal(formatStateCodeChip(null, "27DUMMY0000A1Z5"), "MH 27");
    assert.equal(getCompanyMonogramText("Kaveri Traders"), "KT");
    assert.equal(getCompanyMonogramText("Coridawn"), "CO");
  });

  it("resolves Free, Pro Trial, Pro, Locked, and Demo plan badges gracefully", () => {
    const freeBadge = resolvePlanBadgeInfo({
      planCode: "free",
      status: "free",
    });
    assert.deepEqual(freeBadge, {
      label: "Free",
      variant: "neutral",
      showUpgrade: true,
      isFree: true,
    });

    const proTrialBadge = resolvePlanBadgeInfo({
      planCode: "pro",
      status: "trialing",
      trialDaysLeft: 11,
    });
    assert.deepEqual(proTrialBadge, {
      label: "Pro Trial · 11d left",
      variant: "success-light",
      showUpgrade: false,
      isFree: false,
    });

    const proActive = resolvePlanBadgeInfo({
      planCode: "pro",
      status: "active",
    });
    assert.deepEqual(proActive, {
      label: "Pro",
      variant: "success-light",
      showUpgrade: false,
      isFree: false,
    });

    const locked = resolvePlanBadgeInfo({
      planCode: "starter",
      status: "locked",
    });
    assert.equal(locked.label, "Starter · Locked");
    assert.equal(locked.variant, "destructive-light");
    assert.equal(locked.showUpgrade, true);

    const demo = resolvePlanBadgeInfo({ isDemo: true });
    assert.equal(demo.label, "Scale (Demo)");
    assert.equal(demo.variant, "info-light");
  });
});

describe("Phase 3: First-Run Getting Started Checklist Hydration & Persistence", () => {
  it("hydrates ?onboarding=complete&migration=tally with 1 of 5 completed and Tally Bridge deep link", () => {
    const migration = parseMigrationSource("tally");
    assert.equal(migration, "tally");

    const initial = createInitialGettingStartedState(migration);
    assert.equal(initial.active, true);
    assert.equal(initial.dismissed, false);
    assert.deepEqual(initial.completedIds, ["gst_profile"]);

    const steps = buildGettingStartedSteps({
      migrationSource: migration,
      isFreePlan: false,
    });
    assert.equal(steps.length, 5);
    assert.equal(steps[0]?.id, "gst_profile");
    assert.equal(steps[0]?.defaultDone, true);
    assert.equal(steps[1]?.id, "priority_action");
    assert.equal(
      steps[1]?.title,
      "Import your books via Tally/Busy Bridge",
    );
    assert.equal(steps[1]?.href, "/settings/bridge");

    const merged = mergeCompletedStepIds(initial.completedIds, steps);
    assert.equal(merged.length, 1);
  });

  it("switches dynamic priority step for invoice and none migration sources", () => {
    const invoiceSteps = buildGettingStartedSteps({
      migrationSource: parseMigrationSource("invoice"),
    });
    assert.equal(
      invoiceSteps[1]?.title,
      "Review your invoice template & numbering",
    );
    assert.equal(invoiceSteps[1]?.href, "/settings/templates");

    const defaultSteps = buildGettingStartedSteps({
      migrationSource: parseMigrationSource(undefined),
    });
    assert.equal(defaultSteps[1]?.title, "Create your first GST invoice");
    assert.equal(defaultSteps[1]?.href, "/vouchers/new?type=sales");
  });

  it("shows Free-plan upgrade prompt on team invite step when on Free plan", () => {
    const freeSteps = buildGettingStartedSteps({
      migrationSource: "none",
      isFreePlan: true,
    });
    const inviteStep = freeSteps.find((s) => s.id === "invite_team");
    assert.equal(inviteStep?.actionKind, "upgrade");
    assert.equal(inviteStep?.upgradeHref, "/billing/plans");
    assert.equal(inviteStep?.ctaLabel, "Upgrade to invite");
  });

  it("persists step completion toggles and dismiss state cleanly", () => {
    const key = getGettingStartedStorageKey("comp-123");
    assert.equal(key, "coridawn_getting_started:comp-123");

    const initial = createInitialGettingStartedState("busy");
    const afterToggle = toggleStepCompleted(
      initial.completedIds,
      "priority_action",
    );
    assert.deepEqual(afterToggle, ["gst_profile", "priority_action"]);

    const saved = JSON.stringify({
      ...initial,
      completedIds: afterToggle,
      dismissed: true,
    });
    const parsed = parseGettingStartedStorage(saved);
    assert.ok(parsed);
    assert.equal(parsed.dismissed, true);
    assert.equal(parsed.migration, "busy");
    assert.deepEqual(parsed.completedIds, ["gst_profile", "priority_action"]);
  });

  it("strips onboarding & migration params cleanly while keeping other query params", () => {
    assert.equal(
      stripOnboardingParams(
        "/c/kaveri-traders",
        "?onboarding=complete&migration=tally",
      ),
      "/c/kaveri-traders",
    );
    assert.equal(
      stripOnboardingParams(
        "/c/kaveri-traders",
        "?onboarding=complete&migration=tally&period=this_fy",
      ),
      "/c/kaveri-traders?period=this_fy",
    );
  });
});
