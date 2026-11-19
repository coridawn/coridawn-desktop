import { describe, it, expect } from "vitest";
import {
  mapRawErrorToHuman,
  mapErrorMessageToHuman,
  resolveTargetId,
} from "../errors/error-mapper";

describe("Phase B: Human-Friendly Error Mapper", () => {
  const UUID_REGEX =
    /[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/;
  const JSON_DUMP_REGEX = /[{}[\]"]{3,}/;

  it("1. Maps raw Zod JSON dump on lines.0.accountId to a ledger-mapping message", () => {
    const rawZodDump = JSON.stringify([
      {
        code: "invalid_format",
        format: "uuid",
        path: ["lines", 0, "accountId"],
        message: "Invalid UUID",
      },
    ]);

    const mapped = mapRawErrorToHuman(rawZodDump);
    expect(mapped.length).toBeGreaterThan(0);
    expect(mapped[0].plainMessage).toBe(
      "A ledger account for this voucher line is invalid. Check the item, party, or default account mapping.",
    );
    expect(mapped[0].fieldPath).toBe("lines.0.accountId");
    expect(mapped[0].targetId).toBe("line-0-item");

    // Strict zero JSON dumps or UUID regexes
    expect(mapped[0].plainMessage).not.toMatch(JSON_DUMP_REGEX);
    expect(mapped[0].plainMessage).not.toMatch(UUID_REGEX);
    expect(mapped[0].plainMessage).not.toContain("invalid_format");
  });

  it("maps plain lines.accountId errors to ledger-mapping guidance", () => {
    const mapped = mapRawErrorToHuman("lines.0.accountId must be a valid UUID");

    expect(mapped[0].plainMessage).toBe(
      "A ledger account for this voucher line is invalid. Check the item, party, or default account mapping.",
    );
  });

  it("2. Maps Zod uuid format error on partyAccountId without raw dumps", () => {
    const rawZodDump = JSON.stringify([
      {
        code: "invalid_format",
        format: "uuid",
        path: ["partyAccountId"],
        message: "Invalid UUID format: 12345",
      },
    ]);

    const mapped = mapRawErrorToHuman(rawZodDump);
    expect(mapped.length).toBe(1);
    expect(mapped[0].plainMessage).toBe(
      "Select a customer or supplier for this document.",
    );
    expect(mapped[0].targetId).toBe("party-selector-trigger");

    expect(mapped[0].plainMessage).not.toMatch(JSON_DUMP_REGEX);
    expect(mapped[0].plainMessage).not.toMatch(UUID_REGEX);
  });

  it("3. Maps 'no sundry debtors group / Seed the masters' error to helpful message", () => {
    const rawError =
      "This company has no sundry debtors group. Seed the masters first.";

    const mapped = mapRawErrorToHuman(rawError);
    expect(mapped.length).toBe(1);
    expect(mapped[0].plainMessage).toBe(
      "We couldn't set up your account books. Please retry — we've been notified.",
    );
    expect(mapped[0].plainMessage).not.toContain("sundry debtors");
    expect(mapped[0].plainMessage).not.toContain("Seed the masters first");
    expect(mapped[0].plainMessage).not.toMatch(JSON_DUMP_REGEX);
  });

  it("4. Maps PostgreSQL foreign key constraint violation cleanly", () => {
    const rawDbError =
      'insert or update on table "voucher_line" violates foreign key constraint "voucher_line_account_id_fkey" Key (account_id)=(a1b2c3d4-e5f6-7890-abcd-ef1234567890) is not present in table "account".';

    const mapped = mapRawErrorToHuman(rawDbError);
    expect(mapped.length).toBe(1);
    expect(mapped[0].plainMessage).toBe(
      "A selected ledger, item or contact could not be found. Please re-select.",
    );
    expect(mapped[0].plainMessage).not.toMatch(UUID_REGEX);
    expect(mapped[0].plainMessage).not.toContain(
      "violates foreign key constraint",
    );
  });

  it("5. Maps PostgreSQL unique constraint duplicate voucher number to actionable guidance", () => {
    const rawDbError =
      'duplicate key value violates unique constraint "voucher_company_id_number_unique" Key (company_id, voucher_number)=(f47ac10b-58cc-4372-a567-0e02b2c3d479, INV/26-27/0001) already exists.';

    const mapped = mapRawErrorToHuman(rawDbError);
    expect(mapped.length).toBe(1);
    expect(mapped[0].plainMessage).toBe(
      "A document with this number already exists. Please choose a unique number.",
    );
    expect(mapped[0].targetId).toBe("voucher-number-input");
    expect(mapped[0].plainMessage).not.toMatch(UUID_REGEX);
    expect(mapped[0].plainMessage).not.toContain("duplicate key value");
  });

  it("Helper: resolveTargetId maps form fields to exact DOM IDs", () => {
    expect(resolveTargetId("lines.0.accountId")).toBe("line-0-item");
    expect(resolveTargetId("lines.2.quantity")).toBe("line-2-qty");
    expect(resolveTargetId("lines.1.rate")).toBe("line-1-rate");
    expect(resolveTargetId("partyAccountId")).toBe("party-selector-trigger");
    expect(resolveTargetId("voucherNumber")).toBe("voucher-number-input");
    expect(resolveTargetId("date")).toBe("date-issue-input");
    expect(resolveTargetId("dueDate")).toBe("date-due-input");
  });

  it("Helper: mapErrorMessageToHuman produces single clean string", () => {
    const rawError =
      "This company has no sundry debtors group. Seed the masters first.";
    const singleMsg = mapErrorMessageToHuman(rawError);
    expect(singleMsg).toBe(
      "We couldn't set up your account books. Please retry — we've been notified.",
    );
  });
});
