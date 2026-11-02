import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { isBillingEnabled } from "./billing-flag";

describe("isBillingEnabled flag", () => {
  const originalBilling = process.env.BILLING_ENABLED;
  const originalNextBilling = process.env.NEXT_PUBLIC_BILLING_ENABLED;

  beforeEach(() => {
    delete process.env.BILLING_ENABLED;
    delete process.env.NEXT_PUBLIC_BILLING_ENABLED;
  });

  afterEach(() => {
    if (originalBilling !== undefined) {
      process.env.BILLING_ENABLED = originalBilling;
    } else {
      delete process.env.BILLING_ENABLED;
    }
    if (originalNextBilling !== undefined) {
      process.env.NEXT_PUBLIC_BILLING_ENABLED = originalNextBilling;
    } else {
      delete process.env.NEXT_PUBLIC_BILLING_ENABLED;
    }
  });

  it("returns false by default when flag is undefined or empty", () => {
    assert.equal(isBillingEnabled(), false);
    process.env.BILLING_ENABLED = "";
    assert.equal(isBillingEnabled(), false);
  });

  it("returns false when set to explicit 'false' or '0'", () => {
    process.env.BILLING_ENABLED = "false";
    assert.equal(isBillingEnabled(), false);

    process.env.BILLING_ENABLED = "0";
    assert.equal(isBillingEnabled(), false);
  });

  it("returns true when BILLING_ENABLED is 'true' or '1'", () => {
    process.env.BILLING_ENABLED = "true";
    assert.equal(isBillingEnabled(), true);

    process.env.BILLING_ENABLED = "1";
    assert.equal(isBillingEnabled(), true);
  });

  it("returns true when NEXT_PUBLIC_BILLING_ENABLED is 'true' or '1'", () => {
    process.env.NEXT_PUBLIC_BILLING_ENABLED = "true";
    assert.equal(isBillingEnabled(), true);

    process.env.NEXT_PUBLIC_BILLING_ENABLED = "1";
    assert.equal(isBillingEnabled(), true);
  });
});
