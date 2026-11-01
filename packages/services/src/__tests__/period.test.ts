import { describe, expect, it } from "vitest";
import type { Clock } from "@indisoftpro/contracts";
import { resolvePeriod } from "../period";

function clock(today: string): Clock {
  return {
    now: () => new Date(`${today}T12:00:00+05:30`),
    today: () => today,
  };
}

describe("resolvePeriod financial quarter", () => {
  it.each([
    ["2026-04-01", "2026-04-01"],
    ["2026-06-30", "2026-04-01"],
    ["2026-07-01", "2026-07-01"],
    ["2026-09-30", "2026-07-01"],
    ["2026-10-01", "2026-10-01"],
    ["2026-12-31", "2026-10-01"],
    ["2027-01-01", "2027-01-01"],
    ["2027-03-31", "2027-01-01"],
  ])("starts the quarter for %s on %s", (today, from) => {
    expect(resolvePeriod(clock(today), "this_quarter")).toMatchObject({
      key: "this_quarter",
      from,
      to: today,
      compareFrom: null,
      compareTo: null,
    });
  });

  it("compares the same-length interval immediately before the quarter", () => {
    expect(
      resolvePeriod(clock("2026-11-01"), "this_quarter", { compare: true }),
    ).toMatchObject({
      from: "2026-10-01",
      to: "2026-11-01",
      compareFrom: "2026-08-30",
      compareTo: "2026-09-30",
    });
  });
});
