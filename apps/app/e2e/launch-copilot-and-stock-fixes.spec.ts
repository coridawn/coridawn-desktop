import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { expect, test } from "@playwright/test";
import { createSql, schema, withTenantTx } from "@coridawn/db";
import {
  appBaseUrl,
  assertQaDatabase,
  createCompany,
  resetCompany,
  signInAs,
} from "./support/qa-session";

function encodeUiSse(chunks: unknown[]): string {
  return (
    chunks.map((c) => `data: ${JSON.stringify(c)}\n\n`).join("") +
    "data: [DONE]\n\n"
  );
}

test.describe("Stock Group Unfiltered Table Fix & Copilot Overhaul", () => {
  test("stock group unfiltered table shows >10 records + newly created group, and copilot Sidekick UX/Review/Feedback work end-to-end", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    assertQaDatabase();
    await page.setViewportSize({ width: 1440, height: 900 });

    const session = await signInAs(page.context(), { role: "owner" });
    const company = await createCompany(page.context().request, {
      legalName: `QA Copilot & Groups ${randomUUID().slice(0, 8)}`,
    });

    try {
      // Seed 12 stock groups (roots + nested children) directly via tenant tx to test >10 pagination
      const sql = createSql();
      await withTenantTx(sql, company.companyId, session.userId, async (tx) => {
        const [root] = await tx
          .insert(schema.stockGroup)
          .values({
            companyId: company.companyId,
            name: "QA Bulk Root Group",
            depth: 1,
            hierarchyPath: "root",
            shouldQuantitiesBeAdded: true,
            isActive: true,
          })
          .returning({ id: schema.stockGroup.id });

        for (let i = 1; i <= 11; i++) {
          await tx.insert(schema.stockGroup).values({
            companyId: company.companyId,
            name: `QA Unfiltered Group ${String(i).padStart(2, "0")}`,
            parentId: i <= 5 ? root!.id : null,
            parentName: i <= 5 ? "QA Bulk Root Group" : null,
            depth: i <= 5 ? 2 : 1,
            shouldQuantitiesBeAdded: true,
            isActive: true,
          });
        }
      });

      // 1. Verify Unfiltered Stock Group Table shows >10 rows & newly created group immediately + after reload
      await page.goto(`${appBaseUrl()}/inventory/groups`, {
        waitUntil: "networkidle",
      });
      await expect(
        page.getByRole("heading", { name: "Stock groups" }),
      ).toBeVisible();

      await page.getByRole("button", { name: "Table", exact: true }).click();
      await expect(
        page.getByText("QA Unfiltered Group 11").first(),
      ).toBeVisible({
        timeout: 10_000,
      });

      const groupDialog = page.getByRole("dialog");
      await page
        .getByRole("button", { name: "Add stock group", exact: true })
        .click();
      await expect(groupDialog).toBeVisible();
      await groupDialog
        .getByLabel(/Group name/i)
        .fill("QA Instant Visible Group");
      await groupDialog
        .getByRole("button", { name: /Create stock group|Save/i })
        .click();
      await expect(groupDialog).toBeHidden({ timeout: 10_000 });
      await expect(
        page.getByText("QA Instant Visible Group").first(),
      ).toBeVisible({
        timeout: 10_000,
      });

      await page.reload({ waitUntil: "networkidle" });
      await page.getByRole("button", { name: "Table", exact: true }).click();
      await expect(
        page.getByText("QA Instant Visible Group").first(),
      ).toBeVisible({
        timeout: 10_000,
      });

      // 2. Deterministic Copilot UI Stream Verification (Clarification Dock, Todo Plan, Staged Workspace Change -> Real Save)
      let turnCounter = 0;
      await page.route("**/api/assistant/chat", async (route) => {
        if (route.request().method() !== "POST") {
          return route.continue();
        }
        turnCounter += 1;
        const body =
          turnCounter === 1
            ? encodeUiSse([
                { type: "start" },
                {
                  type: "data-scout-title",
                  data: { title: "Create Solar Panel Item" },
                },
                {
                  type: "data-scout-todo",
                  data: {
                    kind: "todo_plan",
                    title: "To-dos",
                    items: [
                      {
                        id: "t1",
                        label: "Check HSN & GST slab",
                        status: "done",
                        subtasks: [
                          {
                            id: "st1",
                            label: "HSN 8541 at 12%",
                            status: "done",
                          },
                        ],
                      },
                      {
                        id: "t2",
                        label: "Stage item for Review Mode",
                        status: "in_progress",
                      },
                    ],
                  },
                },
                {
                  type: "data-scout-staged-change",
                  data: {
                    kind: "staged_workspace_change",
                    stagedId: "chg-e2e-item-1",
                    entityType: "stock_item",
                    label: "Solar Panel 450W",
                    summary: "Stock item · GST 12% · ₹12500.00",
                    routeHint: "/items",
                    status: "ready",
                    fields: {
                      name: "Solar Panel 450W",
                      itemType: "stock",
                      hsnSac: "8541",
                      gstRate: "12",
                      unitSymbol: "Nos",
                      sellingPrice: "12500.00",
                    },
                  },
                },
                {
                  type: "data-scout-clarification",
                  data: {
                    kind: "clarifying_question",
                    question: "Should I apply regular taxable GST or Exempt?",
                    allowCustomInput: true,
                    dismissible: true,
                    options: [
                      {
                        id: "opt-1",
                        label: "Taxable 12% GST",
                        promptValue: "Use standard 12% GST for Solar Panel",
                        description: "Recommended under HSN 8541",
                      },
                      {
                        id: "opt-2",
                        label: "Taxable 18% GST",
                        promptValue: "Use 18% GST rate instead",
                      },
                    ],
                  },
                },
                { type: "text-start", id: "txt-1" },
                {
                  type: "text-delta",
                  id: "txt-1",
                  delta:
                    "### Staged Solar Panel Item\n\nPrepared **Solar Panel 450W** (HSN 8541, ₹12,500.00) in **Workspace changes** for your review.",
                },
                { type: "text-end", id: "txt-1" },
                {
                  type: "finish",
                  messageMetadata: {
                    ttftMs: 45,
                    totalMs: 120,
                    modelId: "gemini-4-hydrogen",
                    provider: "vertex",
                    usedFallback: false,
                    totalTokens: 150,
                    sources: [],
                    suggestions: [],
                  },
                },
              ])
            : encodeUiSse([
                { type: "start" },
                { type: "text-start", id: "txt-2" },
                {
                  type: "text-delta",
                  id: "txt-2",
                  delta:
                    "Verified: **Solar Panel 450W** is now active in your item catalog.",
                },
                { type: "text-end", id: "txt-2" },
                {
                  type: "finish",
                  messageMetadata: {
                    ttftMs: 30,
                    totalMs: 60,
                    modelId: "gemini-4-hydrogen",
                    provider: "vertex",
                    usedFallback: false,
                    totalTokens: 60,
                    sources: [],
                    suggestions: [],
                  },
                },
              ]);

        return route.fulfill({
          status: 200,
          headers: {
            "Content-Type": "text/event-stream; charset=utf-8",
            "x-vercel-ai-ui-message-stream": "v1",
            "X-Scout-Chat-Title": "Create Solar Panel Item",
          },
          body,
        });
      });

      // Open Copilot panel cleanly via keyboard shortcut (Ctrl+/)
      await page.keyboard.press("Control+/");
      const panel = page.getByTestId("ai-panel");
      await expect(panel).toBeVisible({ timeout: 10_000 });

      // Assert zero overlap between Live Voice button & Send button in composer
      const sendBox = await page.getByTestId("ai-send-btn").boundingBox();
      const voiceBox = await page
        .getByTestId("copilot-live-voice-btn")
        .boundingBox();
      expect(sendBox).not.toBeNull();
      expect(voiceBox).not.toBeNull();
      if (sendBox && voiceBox) {
        expect(voiceBox.x).toBeGreaterThanOrEqual(
          sendBox.x + sendBox.width - 2,
        );
      }

      // Send prompt & verify top-anchor spacer, Todo card, Staged card, Clarification dock, and clean Markdown
      const composer = panel.locator("textarea").first();
      await composer.fill("Add Solar Panel 450W item for me");
      await page.getByTestId("ai-send-btn").click();

      await expect(page.getByTestId("copilot-todo-plan-card")).toBeVisible({
        timeout: 10_000,
      });
      await expect(
        page.getByTestId("copilot-clarification-dock"),
      ).toBeVisible();
      await expect(
        page.getByTestId("copilot-staged-changes-card"),
      ).toBeVisible();
      await expect(
        page.getByTestId("copilot-top-anchor-spacer"),
      ).toBeAttached();
      await expect(
        panel.getByText(/Prepared\s+Solar Panel 450W/),
      ).toBeVisible();

      // Test Clarification Dock option click sends natural language (zero raw tool slugs)
      await page.getByTestId("clarification-option-1").click();
      await expect(
        panel.getByText("Use standard 12% GST for Solar Panel"),
      ).toBeVisible();

      // Test Workspace Change Review Mode -> Real DB Save -> Saved ✓ + Verification Turn
      await page.getByTestId("copilot-start-review-btn").click();
      const reviewFrame = page.getByTestId("workspace-review-frame");
      await expect(reviewFrame).toBeVisible();
      await page.getByTestId("workspace-review-save-btn").click();
      await expect(reviewFrame).toBeHidden({ timeout: 15_000 });
      await expect(panel.getByText("Saved ✓")).toBeVisible({ timeout: 10_000 });

      // Verify item actually persisted in live hisab_qa Postgres
      const itemsInDb = await withTenantTx(
        sql,
        company.companyId,
        session.userId,
        (tx) =>
          tx
            .select({ name: schema.stockItem.name })
            .from(schema.stockItem)
            .where(eq(schema.stockItem.companyId, company.companyId)),
      );
      expect(itemsInDb.some((r) => r.name === "Solar Panel 450W")).toBe(true);

      // Test Thumbs Down Feedback chips -> AI Memory & Preferences Dialog
      await page.getByTestId("copilot-thumbs-down-btn").first().click();
      const fbDrawer = page.getByTestId("copilot-feedback-drawer");
      await expect(fbDrawer).toBeVisible();
      await fbDrawer.getByRole("button", { name: "Too wordy" }).click();

      await page.getByTestId("ai-memory-btn").click();
      const memDialog = page.getByTestId("copilot-memory-dialog");
      await expect(memDialog).toBeVisible();
      await expect(memDialog.getByText(/response verbosity/i)).toBeVisible({
        timeout: 10_000,
      });
      await memDialog.getByRole("button", { name: "Done" }).click();

      // Check Dark Mode & Mobile (390px) responsive layout with reduced motion
      await page.emulateMedia({
        colorScheme: "dark",
        reducedMotion: "reduce",
      });
      await page.setViewportSize({ width: 390, height: 844 });
      await expect(page.getByTestId("copilot-live-voice-btn")).toBeVisible();
    } finally {
      await resetCompany(company.companyId);
    }
  });
});
