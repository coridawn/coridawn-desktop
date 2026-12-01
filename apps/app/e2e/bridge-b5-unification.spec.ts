import { expect, test } from "@playwright/test";
import { createCompany, signInAs } from "./support/qa-session";

const app = process.env.E2E_APP_URL ?? "http://localhost:3300";

test("Phase B5: Import Hub routes Bridge tab to /settings/bridge and XML upload creates Bridge v2 batch", async ({
  page,
}) => {
  await signInAs(page.context(), { role: "owner", name: "QA B5 Owner" });
  await createCompany(page.context().request);

  // 1. Verify legacy POST /api/erp-bridge/tally returns HTTP 410 Gone
  const legacyRes = await page
    .context()
    .request.post(`${app}/api/erp-bridge/tally`, {
      headers: { Origin: app },
      data: { action: "handshake" },
    });
  expect(legacyRes.status()).toBe(410);
  const legacyJson = (await legacyRes.json()) as {
    code?: string;
    redirectUrl?: string;
  };
  expect(legacyJson.code).toBe("BRIDGE_V1_DEPRECATED");
  expect(legacyJson.redirectUrl).toBe("/settings/bridge");

  // 2. Import Hub Bridge tab renders Bridge v2 Console CTA without touching /api/erp-bridge/tally
  const tallyLegacyRequests: string[] = [];
  page.on("request", (req) => {
    if (req.url().includes("/api/erp-bridge/tally")) {
      tallyLegacyRequests.push(req.url());
    }
  });

  await page.goto(`${app}/import`);
  await page.getByRole("tab", { name: "Live Tally Bridge" }).click();
  await expect(page.getByText("Desktop Bridge (v2)")).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Open Bridge Console" }),
  ).toBeVisible();
  expect(tallyLegacyRequests).toHaveLength(0);

  // 3. XML Upload through /api/erp-bridge/upload stages into BridgeSyncEngine (bridge_sync_batch)
  const syntheticXml = `<?xml version="1.0" encoding="utf-8"?>
<ENVELOPE><HEADER><TALLYREQUEST>Export Data</TALLYREQUEST></HEADER><BODY><DATA><TALLYMESSAGE>
  <LEDGER NAME="Synthetic B5 E2E Courier">
    <NAME>Synthetic B5 E2E Courier</NAME>
    <GUID>guid-b5-e2e-courier</GUID>
    <PARENT>Indirect Expenses</PARENT>
    <OPENINGBALANCE>0.00</OPENINGBALANCE>
  </LEDGER>
</TALLYMESSAGE></DATA></BODY></ENVELOPE>`;

  const uploadRes = await page
    .context()
    .request.post(`${app}/api/erp-bridge/upload`, {
      headers: { Origin: app },
      multipart: {
        file: {
          name: "b5-upload.xml",
          mimeType: "application/xml",
          buffer: Buffer.from(syntheticXml, "utf8"),
        },
      },
    });
  expect(uploadRes.status()).toBe(200);
  const uploadJson = (await uploadRes.json()) as {
    success?: boolean;
    bridgeBatchId?: string | null;
    bridgeStatus?: string | null;
  };
  expect(uploadJson.success).toBe(true);
  expect(uploadJson.bridgeBatchId).toBeTruthy();

  // 4. Confirm the uploaded batch appears on /settings/bridge
  await page.getByRole("link", { name: "Open Bridge Console" }).click();
  await page.waitForURL(/\/settings\/bridge/);
  await expect(
    page.getByRole("heading", { name: "Desktop Bridge" }),
  ).toBeVisible();
  await expect(page.getByText(/staged batch|Ready to approve/i)).toBeVisible();
});
