import { createHash, generateKeyPairSync, randomUUID, sign } from "node:crypto";
import { expect, test } from "@playwright/test";
import { createCompany, signInAs } from "./support/qa-session";

const app = process.env.E2E_APP_URL ?? "http://localhost:3300";

function signV2(input: {
  deviceId: string;
  privateKey: ReturnType<typeof generateKeyPairSync>["privateKey"];
  method: string;
  pathname: string;
  rawBody: string;
}) {
  const ts = Math.floor(Date.now() / 1000);
  const nonce = `e2e-${randomUUID()}`;
  const bodyHash = createHash("sha256").update(input.rawBody).digest("hex");
  const canonical = [
    "v1",
    input.method.toUpperCase(),
    input.pathname,
    String(ts),
    nonce,
    bodyHash,
  ].join("\n");
  const sig = sign(null, Buffer.from(canonical, "utf8"), input.privateKey);
  return {
    "x-bridge-device-id": input.deviceId,
    "x-bridge-timestamp": String(ts),
    "x-bridge-nonce": nonce,
    "x-bridge-signature": sig.toString("base64"),
  };
}

test("bridge v2 UI: pair -> heartbeat -> inspect diff -> 1-click fix -> approve -> undo", async ({
  page,
}) => {
  await signInAs(page.context(), { role: "owner", name: "QA Bridge Owner" });
  await createCompany(page.context().request);

  await page.goto(`${app}/settings/bridge`);
  await expect(
    page.getByRole("heading", { name: "Desktop Bridge" }),
  ).toBeVisible();
  await expect(page.getByText("No staged sync batches yet")).toBeVisible();

  // 1. Generate Crockford pairing code in the UI Dialog
  await page.getByRole("button", { name: "Pair device" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Pair Desktop Device")).toBeVisible();
  const codeText = (
    await dialog.locator("span.tracking-wider").textContent()
  )?.trim();
  expect(codeText).toMatch(/^[0-9A-Z]{4}-[0-9A-Z]{4}$/);
  await dialog.getByRole("button", { name: "Done" }).click();

  // 2. Claim pairing code, report online heartbeat, enqueue & upload a simulated batch
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const rawPubB64 = Buffer.from(
    publicKey.export({ format: "der", type: "spki" }),
  )
    .subarray(12)
    .toString("base64");

  const claimRes = await page
    .context()
    .request.post(`${app}/api/bridge/v2/pair/claim`, {
      data: {
        code: codeText!,
        deviceName: "Playwright-Win11",
        os: "windows",
        arch: "amd64",
        agentVersion: "2.0.0",
        publicKey: rawPubB64,
        tallyPort: 9000,
      },
    });
  expect(claimRes.status()).toBe(200);
  const { deviceId } = (await claimRes.json()) as { deviceId: string };

  const hbBody = JSON.stringify({
    tallyReachable: true,
    tallyCompanyName: "Synthetic E2E Mfg Pvt Ltd",
    tallyPort: 9000,
  });
  const hbRes = await page
    .context()
    .request.post(`${app}/api/bridge/v2/heartbeat`, {
      headers: {
        "Content-Type": "application/json",
        ...signV2({
          deviceId,
          privateKey,
          method: "POST",
          pathname: "/api/bridge/v2/heartbeat",
          rawBody: hbBody,
        }),
      },
      data: hbBody,
    });
  expect(hbRes.status()).toBe(200);

  await page.getByRole("button", { name: "Sync now" }).click();
  await expect(page.getByText("Sync request queued")).toBeVisible();

  const nextRes = await page
    .context()
    .request.get(`${app}/api/bridge/v2/jobs/next`, {
      headers: signV2({
        deviceId,
        privateKey,
        method: "GET",
        pathname: "/api/bridge/v2/jobs/next",
        rawBody: "",
      }),
    });
  expect(nextRes.status()).toBe(200);
  const { job } = (await nextRes.json()) as { job: { jobId: string } };

  const bundleXml = `<?xml version="1.0" encoding="utf-8"?>
<ENVELOPE>
  <BODY>
    <DATA>
      <TALLYMESSAGE>
        <LEDGER NAME="E2E Synthetic Expense">
          <NAME>E2E Synthetic Expense</NAME>
          <GUID>guid-e2e-fix-1</GUID>
          <ALTERID>20</ALTERID>
          <PARENT>Unmapped Synthetic Group</PARENT>
          <OPENINGBALANCE>0.00</OPENINGBALANCE>
        </LEDGER>
      </TALLYMESSAGE>
    </DATA>
  </BODY>
</ENVELOPE>`;

  const chunkBody = JSON.stringify({
    entity: "bundle",
    chunkIndex: 0,
    rawXmlText: bundleXml,
  });
  const chunkRes = await page
    .context()
    .request.post(`${app}/api/bridge/v2/jobs/${job.jobId}/chunks`, {
      headers: {
        "Content-Type": "application/json",
        ...signV2({
          deviceId,
          privateKey,
          method: "POST",
          pathname: `/api/bridge/v2/jobs/${job.jobId}/chunks`,
          rawBody: chunkBody,
        }),
      },
      data: chunkBody,
    });
  expect(chunkRes.status()).toBe(200);

  const completeBody = JSON.stringify({ cursorAfter: 20 });
  const compRes = await page
    .context()
    .request.post(`${app}/api/bridge/v2/jobs/${job.jobId}/complete`, {
      headers: {
        "Content-Type": "application/json",
        ...signV2({
          deviceId,
          privateKey,
          method: "POST",
          pathname: `/api/bridge/v2/jobs/${job.jobId}/complete`,
          rawBody: completeBody,
        }),
      },
      data: completeBody,
    });
  expect(compRes.status()).toBe(200);

  // 3. Reload /settings/bridge -> inspect diff -> apply 1-click fix -> approve -> undo
  await page.reload();
  await expect(
    page.locator("tbody").getByText("Needs fixes").first(),
  ).toBeVisible({
    timeout: 10_000,
  });
  await page.getByRole("button", { name: "Inspect changes" }).first().click();

  await expect(page.getByText("E2E Synthetic Expense")).toBeVisible();
  await page
    .getByPlaceholder("Enter group, tax ID, or corrected value")
    .fill("Indirect Expenses");
  await page.getByRole("button", { name: "Apply fix" }).click();
  await expect(
    page.getByText("Item fix applied and re-validated"),
  ).toBeVisible();

  await page.getByRole("button", { name: "Approve & post" }).first().click();
  await expect(page.locator("tbody").getByText("Posted").first()).toBeVisible({
    timeout: 10_000,
  });

  await page.getByRole("button", { name: "Undo" }).first().click();
  await page.getByRole("button", { name: "Reverse batch" }).click();
  await expect(page.locator("tbody").getByText("Reversed").first()).toBeVisible(
    {
      timeout: 10_000,
    },
  );
});
