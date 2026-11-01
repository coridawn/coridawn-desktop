import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { appBaseUrl, assertQaDatabase } from "../support/qa-session";

test("job runner rejects requests without its configured secret", async ({
  request,
}) => {
  assertQaDatabase();

  const unauthenticated = await request.post(`${appBaseUrl()}/api/jobs/run`);
  expect(unauthenticated.status()).toBe(401);
  expect(await unauthenticated.json()).toEqual({
    ok: false,
    error:
      "Not authorised. Set JOB_RUNNER_SECRET for the local scheduler, or QSTASH_CURRENT_SIGNING_KEY for QStash.",
  });

  const wrongSecret = await request.post(`${appBaseUrl()}/api/jobs/run`, {
    headers: { authorization: `Bearer ${randomUUID()}` },
  });
  expect(wrongSecret.status()).toBe(401);
  expect(await wrongSecret.json()).toEqual({
    ok: false,
    error:
      "Not authorised. Set JOB_RUNNER_SECRET for the local scheduler, or QSTASH_CURRENT_SIGNING_KEY for QStash.",
  });
});
