import http from "node:http";
import type { AddressInfo } from "node:net";
import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import {
  appBaseUrl,
  assertQaDatabase,
  createQaCompanyMembership,
  resetCompany,
  signInAs,
} from "../support/qa-session";

test.describe("ERP Bridge: Master.json, UTF-16 XML, and Live Tally Bridge E2E", () => {
  test("uploads Master.json from /import and links straight into Import Centre", async ({
    page,
  }) => {
    assertQaDatabase();
    await page.setViewportSize({ width: 1440, height: 900 });
    const bootstrap = await signInAs(page.context(), { role: "owner" });
    const company = await createQaCompanyMembership(bootstrap.userId, {
      legalName: `QA JSON Import ${randomUUID()}`,
    });
    await signInAs(page.context(), {
      companyId: company.companyId,
      role: "owner",
    });

    try {
      await page.goto(`${appBaseUrl()}/import`);
      const masterJson = JSON.stringify({
        ENVELOPE: {
          HEADER: { TALLYREQUEST: "Import Data" },
          BODY: {
            IMPORTDATA: {
              REQUESTDESC: {
                STATICVARIABLES: {
                  SVCURRENTCOMPANY: "Nav Bharat Trading Corporation- Mundka",
                },
              },
              REQUESTDATA: {
                TALLYMESSAGE: [
                  {
                    COMPANY: {
                      NAME: "Nav Bharat Trading Corporation- Mundka",
                      STATENAME: "Delhi",
                      GSTIN: "07AABCN1234F1Z5",
                    },
                  },
                  {
                    GROUP: { NAME: "Sundry Debtors", PARENT: "Current Assets" },
                  },
                  {
                    LEDGER: {
                      NAME: "North Star Enterprises",
                      PARENT: "Sundry Debtors",
                      PARTYGSTIN: "07AAACN5055K1Z2",
                      OPENINGBALANCE: "-8400.00",
                    },
                  },
                  {
                    UNIT: { NAME: "Nos", SYMBOL: "Nos", ISSIMPLEUNIT: "Yes" },
                  },
                  {
                    STOCKITEM: {
                      NAME: "Copper Submersible Pump",
                      BASEUNITS: "Nos",
                      HSNCODE: "8413",
                    },
                  },
                ],
              },
            },
          },
        },
      });

      const fileInput = page.locator('input[type="file"]').first();
      await fileInput.setInputFiles({
        name: "Master.json",
        mimeType: "application/json",
        buffer: Buffer.from(masterJson, "utf-8"),
      });

      const uploadPromise = page.waitForResponse(
        (res) =>
          res.url().endsWith("/api/erp-bridge/upload") &&
          res.request().method() === "POST",
      );
      await page.getByRole("button", { name: "Stage & Review Import" }).click();
      const uploadRes = await uploadPromise;
      expect(uploadRes.status()).toBe(200);

      await page.waitForURL(/\/import\/[0-9a-f-]+$/);
      await expect(
        page.getByText("Company setup is not finished"),
      ).toHaveCount(0);
      await expect(
        page.getByText("Data received — ready to commit"),
      ).toBeVisible();
      await expect(
        page.getByRole("row", { name: /Ledgers & parties/ }),
      ).toContainText("1");

      // Also verify UTF-16 LE BOM Tally XML upload via API
      const utf16Xml = `<ENVELOPE><HEADER><TALLYREQUEST>Export</TALLYREQUEST></HEADER><BODY><DATA><GROUP NAME="Indirect Expenses"><PARENT>&#4; Primary</PARENT></GROUP><LEDGER NAME="Freight"><PARENT>Indirect Expenses</PARENT></LEDGER></DATA></BODY></ENVELOPE>`;
      const utf16Buf = Buffer.concat([
        Buffer.from([0xff, 0xfe]),
        Buffer.from(utf16Xml, "utf16le"),
      ]);
      const utf16Res = await page
        .context()
        .request.post(`${appBaseUrl()}/api/erp-bridge/upload`, {
          headers: { origin: new URL(appBaseUrl()).origin },
          multipart: {
            file: {
              name: "DayBook-utf16.xml",
              mimeType: "application/xml",
              buffer: utf16Buf,
            },
          },
        });
      expect(utf16Res.status()).toBe(200);
      const utf16Json = (await utf16Res.json()) as {
        success: boolean;
        reconciliation: { counts: { groups: number; accounts: number } };
      };
      expect(utf16Json.success).toBe(true);
      expect(utf16Json.reconciliation.counts.groups).toBe(1);
      expect(utf16Json.reconciliation.counts.accounts).toBe(1);
    } finally {
      await resetCompany(company.companyId);
    }
  });

  test("Live Tally Bridge tab uses inline TDL collections without 'List of Units' errors", async ({
    page,
  }) => {
    assertQaDatabase();
    await page.setViewportSize({ width: 1440, height: 900 });
    const bootstrap = await signInAs(page.context(), { role: "owner" });
    const company = await createQaCompanyMembership(bootstrap.userId, {
      legalName: `QA Live Bridge ${randomUUID()}`,
    });
    await signInAs(page.context(), {
      companyId: company.companyId,
      role: "owner",
    });

    const receivedBodies: string[] = [];
    const server = http.createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on("data", (c: Buffer) => chunks.push(c));
      req.on("end", () => {
        const body = Buffer.concat(chunks).toString("utf-8");
        receivedBodies.push(body);
        res.writeHead(200, {
          "Content-Type": "text/xml; charset=utf-8",
          Server: "TallyPrime/4.1",
        });
        if (body.includes("List of Companies")) {
          res.end(
            `<ENVELOPE><BODY><DATA><SVCURRENTCOMPANY>Nav Bharat Trading Corporation- Mundka</SVCURRENTCOMPANY><COLLECTION><COMPANY NAME="Nav Bharat Trading Corporation- Mundka"><NAME>Nav Bharat Trading Corporation- Mundka</NAME><STATENAME>Delhi</STATENAME><GSTIN>07AABCN1234F1Z5</GSTIN></COMPANY></COLLECTION></DATA></BODY></ENVELOPE>`,
          );
          return;
        }
        if (body.includes("<TYPE>Group</TYPE>")) {
          res.end(
            `<ENVELOPE><BODY><DATA><GROUP NAME="Sundry Debtors"><PARENT>Current Assets</PARENT></GROUP></DATA></BODY></ENVELOPE>`,
          );
          return;
        }
        if (body.includes("<TYPE>Ledger</TYPE>")) {
          res.end(
            `<ENVELOPE><BODY><DATA><LEDGER NAME="Acme Delhi"><PARENT>Sundry Debtors</PARENT></LEDGER></DATA></BODY></ENVELOPE>`,
          );
          return;
        }
        if (body.includes("<TYPE>Unit</TYPE>")) {
          res.end(
            `<ENVELOPE><BODY><DATA><UNIT NAME="Nos"><SYMBOL>Nos</SYMBOL></UNIT></DATA></BODY></ENVELOPE>`,
          );
          return;
        }
        res.end(`<ENVELOPE><BODY><DATA></DATA></BODY></ENVELOPE>`);
      });
    });

    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const port = (server.address() as AddressInfo).port;

    try {
      await page.goto(`${appBaseUrl()}/import`);
      await page.getByRole("tab", { name: "Live Tally Bridge" }).click();
      await page.locator("#bridge-port").fill(String(port));

      await page.getByRole("button", { name: "Test Connection" }).click();
      await expect(page.getByText(/Connected · TallyPrime/)).toBeVisible();

      const syncPromise = page.waitForResponse(
        (res) =>
          res.url().endsWith("/api/erp-bridge/tally") &&
          res.request().method() === "POST",
      );
      await page
        .getByRole("button", { name: "Extract & Stage to Import Centre" })
        .click();
      const syncRes = await syncPromise;
      expect(syncRes.status()).toBe(200);

      await page.waitForURL(/\/import\/[0-9a-f-]+$/);
      await expect(
        page.getByText("Data received — ready to commit"),
      ).toBeVisible();

      expect(receivedBodies.some((b) => b.includes("List of Units"))).toBe(false);
      expect(receivedBodies.some((b) => b.includes("<TYPE>Unit</TYPE>"))).toBe(true);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await resetCompany(company.companyId);
    }
  });
});
