import { expect, test } from "@playwright/test";
import { appBaseUrl } from "../support/qa-session";

test.describe("BILLING_ENABLED flag enforcement", () => {
  test("when billing is disabled (default), routes return 404", async ({
    request,
  }) => {
    const resBilling = await request.get(`${appBaseUrl()}/billing`);
    expect(resBilling.status()).toBe(404);

    const resPlans = await request.get(`${appBaseUrl()}/billing/plans`);
    expect(resPlans.status()).toBe(404);
  });
});
