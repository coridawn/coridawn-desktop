import { expect, test } from "@playwright/test";
import { accountsBaseUrl, appBaseUrl } from "../support/qa-session";

test("app and accounts expose non-cacheable liveness health endpoints", async ({
  request,
}) => {
  const responses = await Promise.all([
    request.get(`${appBaseUrl()}/api/health`),
    request.get(`${accountsBaseUrl()}/api/health`),
  ]);

  for (const response of responses) {
    expect(response.status()).toBe(200);
    expect(await response.json()).toStrictEqual({ status: "ok" });
    expect(response.headers()["cache-control"]).toBe("no-store");
  }
});
