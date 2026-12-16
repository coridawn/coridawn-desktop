import assert from "node:assert/strict";
import { describe, it } from "node:test";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";

// Allow tsx classic JSX transform inside workspace UI components when run directly via node:test
(globalThis as unknown as { React: typeof React }).React = React;

import { GettingStartedCard } from "../components/onboarding/getting-started-card";
import { PendingInvitationsBanner } from "../components/workspace-hub/pending-invitations-banner";

describe("Workspace Hub & Getting Started Component Rendering", () => {
  it("renders GettingStartedCard for ?onboarding=complete&migration=tally with 1 of 5 completed and Tally/Busy Bridge CTA", () => {
    const html = renderToStaticMarkup(
      React.createElement(GettingStartedCard, {
        companyId: "comp-tally-1",
        companyName: "Kaveri Traders",
        migrationSource: "tally",
        initialOnboardingComplete: true,
        isFreePlan: false,
      }),
    );

    assert.equal(html.includes("Getting Started with Kaveri Traders"), true);
    assert.equal(html.includes("1 of 5 completed"), true);
    assert.equal(
      html.includes("Import your books via Tally/Busy Bridge"),
      true,
    );
    assert.equal(html.includes("Open Bridge"), true);
    assert.equal(html.includes("/settings/bridge"), true);
    assert.equal(html.includes("Invite member"), true);
  });

  it("renders Free-plan upgrade prompt inside GettingStartedCard when isFreePlan is true", () => {
    const html = renderToStaticMarkup(
      React.createElement(GettingStartedCard, {
        companyId: "comp-free-1",
        companyName: "Narmada Foods",
        migrationSource: "invoice",
        initialOnboardingComplete: true,
        isFreePlan: true,
      }),
    );

    assert.equal(
      html.includes("Review your invoice template &amp; numbering"),
      true,
    );
    assert.equal(html.includes("Upgrade to invite"), true);
    assert.equal(html.includes("/billing/plans"), true);
  });

  it("renders PendingInvitationsBanner with Accept and Decline actions when invitations exist", () => {
    const html = renderToStaticMarkup(
      React.createElement(PendingInvitationsBanner, {
        invitations: [
          {
            id: "inv-1",
            token: "tok-1234567890123456",
            companyId: "comp-1",
            companyName: "Aranya Crafts",
            companyHandle: "aranya-crafts",
            role: "accountant",
            isExternalAccountant: true,
            invitedByLabel: "Meenakshi Iyer",
          },
        ],
      }),
    );

    assert.equal(html.includes("Pending workspace invitation"), true);
    assert.equal(html.includes("Aranya Crafts"), true);
    assert.equal(html.includes("External CA"), true);
    assert.equal(html.includes("Accept"), true);
    assert.equal(html.includes("Decline"), true);
  });

  it("renders empty markup when PendingInvitationsBanner has 0 invitations", () => {
    const html = renderToStaticMarkup(
      React.createElement(PendingInvitationsBanner, {
        invitations: [],
      }),
    );
    assert.equal(html, "");
  });
});
