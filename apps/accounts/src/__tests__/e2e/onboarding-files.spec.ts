import { rm, writeFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { eq } from "drizzle-orm";
import { createDb, schema } from "@indisoftpro/db";
import {
  accountsBaseUrl,
  assertQaDatabase,
  ensurePhaseThreeTwoEvidenceDirectory,
  signInAs,
} from "../../../../app/e2e/support/qa-session";

const accounts = accountsBaseUrl();

const tallyXml = `<ENVELOPE>
  <HEADER><TALLYREQUEST>Export Data</TALLYREQUEST></HEADER>
  <BODY><DATA><TALLYMESSAGE xmlns:UDF="TallyUDF"><COMPANY>
    <NAME>QA XML Import Company</NAME>
    <STATENAME>Maharashtra</STATENAME>
    <GSTIN>27AAPFU0939F1ZV</GSTIN>
    <INCOMETAXNUMBER>AAPFU0939F</INCOMETAXNUMBER>
    <STARTINGFROM>20260401</STARTINGFROM>
    <BOOKSFROM>20260401</BOOKSFROM>
    <CURRENCYNAME>INR</CURRENCYNAME>
  </COMPANY></TALLYMESSAGE></DATA></BODY>
</ENVELOPE>`;

async function openFileImportStep(page: Page) {
  const owner = await signInAs(page.context(), { role: "owner" });
  await page.goto(`${accounts}/onboarding`);
  await page.getByText("Upload a XML or CSV file", { exact: true }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(
    page.getByRole("heading", { name: "Upload Company File" }),
  ).toBeVisible();
  return owner;
}

async function chooseFile(
  page: Page,
  file: { name: string; mimeType: string; buffer: Buffer } | string,
): Promise<void> {
  const fileChooserPromise = page.waitForEvent("filechooser");
  await page.getByText("Drop your file here, or browse").click();
  const fileChooser = await fileChooserPromise;
  await fileChooser.setFiles(file);
}

test.describe("R3 Onboarding file import E2E", () => {
  test("rejects foreign-origin uploads without creating an import job", async ({
    page,
  }) => {
    assertQaDatabase();
    const owner = await openFileImportStep(page);
    const db = createDb();
    const before = await db
      .select({ id: schema.importJob.id })
      .from(schema.importJob)
      .where(eq(schema.importJob.userId, owner.userId));

    const response = await page.context().request.post(
      `${accounts}/api/onboarding/import/file`,
      {
        headers: { origin: "https://evil.example" },
        multipart: {
          file: {
            name: "foreign-origin.xml",
            mimeType: "application/xml",
            buffer: Buffer.from(tallyXml),
          },
        },
      },
    );

    expect(response.status()).toBe(403);
    await expect(response.json()).resolves.toMatchObject({
      code: "INVALID_ORIGIN",
      error: "Invalid request origin",
    });

    const after = await db
      .select({ id: schema.importJob.id })
      .from(schema.importJob)
      .where(eq(schema.importJob.userId, owner.userId));
    expect(after.map(({ id }) => id).sort()).toEqual(
      before.map(({ id }) => id).sort(),
    );
  });

  test("valid Tally XML upload prefills the review step and persists its import job", async ({
    page,
  }) => {
    assertQaDatabase();
    const owner = await openFileImportStep(page);
    const uploadResponsePromise = page.waitForResponse(
      (response) =>
        response.url() === `${accounts}/api/onboarding/import/file` &&
        response.request().method() === "POST",
    );
    await chooseFile(page, {
      name: "qa-tally-export.xml",
      mimeType: "application/xml",
      buffer: Buffer.from(tallyXml),
    });
    const uploadResponse = await uploadResponsePromise;
    expect(uploadResponse.status()).toBe(200);
    await expect(
      page.getByRole("heading", { name: "Review Company Details" }),
    ).toBeVisible();
    await expect(page.getByLabel("Legal Company Name")).toHaveValue(
      "QA XML Import Company",
    );
    await expect(page.getByLabel("GSTIN")).toHaveValue("27AAPFU0939F1ZV");
    await expect(page.getByLabel("Fiscal Year Start")).toHaveValue(
      "01/04/2026",
    );
    await page.screenshot({
      path: `${ensurePhaseThreeTwoEvidenceDirectory()}/tally-xml-import.png`,
      fullPage: true,
    });

    const db = createDb();
    const jobs = await db
      .select()
      .from(schema.importJob)
      .where(eq(schema.importJob.userId, owner.userId));
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({
      sourceType: "tally_xml",
      status: "profile_ready",
      companyProfile: {
        legalName: "QA XML Import Company",
        gstin: "27AAPFU0939F1ZV",
        stateCode: "27",
        sourceAdapter: "tally_xml",
      },
    });
  });

  test("valid CSV template upload prefills company details and persists its import job", async ({
    page,
  }) => {
    assertQaDatabase();
    const owner = await openFileImportStep(page);
    const csv = [
      "legal_name,gstin,state_code,address,fy_start,books_begin_date",
      "QA CSV Import Company,27AAPFU0939F1ZV,27,Andheri Mumbai,2026-07-01,2026-05-15",
    ].join("\n");
    const uploadResponsePromise = page.waitForResponse(
      (response) =>
        response.url() === `${accounts}/api/onboarding/import/file` &&
        response.request().method() === "POST",
    );
    await chooseFile(page, {
      name: "indisoftpro-template.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(csv),
    });
    const uploadResponse = await uploadResponsePromise;
    expect(uploadResponse.status()).toBe(200);
    await expect(
      page.getByRole("heading", { name: "Review Company Details" }),
    ).toBeVisible();
    await expect(page.getByLabel("Legal Company Name")).toHaveValue(
      "QA CSV Import Company",
    );
    await expect(page.getByLabel("Fiscal Year Start")).toHaveValue(
      "01/07/2026",
    );
    await expect(page.getByLabel("Books Beginning Date")).toHaveValue(
      "15/05/2026",
    );
    await page.screenshot({
      path: `${ensurePhaseThreeTwoEvidenceDirectory()}/csv-import.png`,
      fullPage: true,
    });

    const db = createDb();
    const jobs = await db
      .select()
      .from(schema.importJob)
      .where(eq(schema.importJob.userId, owner.userId));
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({
      sourceType: "csv_template",
      status: "profile_ready",
      companyProfile: {
        legalName: "QA CSV Import Company",
        stateCode: "27",
        fyStart: "2026-07-01",
        booksBeginDate: "2026-05-15",
        sourceAdapter: "csv_template",
      },
    });
  });

  test("proprietary folders and ZIP or unsupported files are rejected with guidance", async ({
    page,
  }, testInfo) => {
    assertQaDatabase();
    const owner = await openFileImportStep(page);
    const uploadRequests: string[] = [];
    const recordUploadRequest = (request: { url(): string }) => {
      if (request.url() === `${accounts}/api/onboarding/import/file`) {
        uploadRequests.push(request.url());
      }
    };
    page.on("request", recordUploadRequest);

    await chooseFile(page, {
      name: "COMPANY.900",
      mimeType: "application/octet-stream",
      buffer: Buffer.from("synthetic proprietary Tally folder data"),
    });
    await expect(
      page.getByText(/native data folder or backup cannot be read directly/i),
    ).toBeVisible();
    expect(uploadRequests).toHaveLength(0);

    const zipResponsePromise = page.waitForResponse(
      (response) =>
        response.url() === `${accounts}/api/onboarding/import/file` &&
        response.request().method() === "POST",
    );
    await chooseFile(page, {
      name: "proprietary-export.zip",
      mimeType: "application/zip",
      buffer: Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00, 0x00]),
    });
    const zipResponse = await zipResponsePromise;
    expect(zipResponse.status()).toBe(422);
    await expect(page.getByText(/ZIP archives are not supported/i)).toBeVisible();

    const unsupportedResponsePromise = page.waitForResponse(
      (response) =>
        response.url() === `${accounts}/api/onboarding/import/file` &&
        response.request().method() === "POST",
    );
    await chooseFile(page, {
      name: "invalid-tally-export.xml",
      mimeType: "application/xml",
      buffer: Buffer.from("<root><unsupported>fixture</unsupported></root>"),
    });
    const unsupportedResponse = await unsupportedResponsePromise;
    expect(unsupportedResponse.status()).toBe(422);
    await expect(page.getByText(/Unsupported file format/i)).toBeVisible();
    expect(uploadRequests).toHaveLength(2);

    const oversizedFilePath = testInfo.outputPath("oversized-import.xml");
    await writeFile(
      oversizedFilePath,
      Buffer.alloc(50 * 1024 * 1024 + 1),
    );
    try {
      await chooseFile(page, oversizedFilePath);
      await expect(
        page.getByText("File exceeds the maximum size limit of 50 MB."),
      ).toBeVisible();
      expect(uploadRequests).toHaveLength(2);
    } finally {
      await rm(oversizedFilePath, { force: true });
    }

    page.off("request", recordUploadRequest);

    const jobs = await createDb()
      .select()
      .from(schema.importJob)
      .where(eq(schema.importJob.userId, owner.userId));
    expect(jobs).toHaveLength(0);
    await page.screenshot({
      path: `${ensurePhaseThreeTwoEvidenceDirectory()}/unsupported-files.png`,
      fullPage: true,
    });
  });
});
