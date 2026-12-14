import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_DATE_RANGE_PRESETS,
  formatDateRangeString,
  formatViewMonth,
  isDateAllowed,
  parseCalendarDate,
  parseDateRangeString,
  parseViewMonth,
  toIsoDateLocal,
} from "../date-rules";

describe("Polaris 2.0 date-rules", () => {
  it("parses and formats ISO and dd/MM/yyyy dates safely", () => {
    const iso = parseCalendarDate("2026-09-15");
    assert.ok(iso);
    assert.equal(toIsoDateLocal(iso), "2026-09-15");

    const dmy = parseCalendarDate("15/09/2026");
    assert.ok(dmy);
    assert.equal(toIsoDateLocal(dmy), "2026-09-15");

    assert.equal(parseCalendarDate("2026-02-30"), undefined);
  });

  it("evaluates allow / disallow ranges including partial dates and unbounded ends", () => {
    assert.equal(isDateAllowed("2026-09-13", { allow: "2026-09-13" }), true);
    assert.equal(isDateAllowed("2026-09-15", { allow: "2026-09-13" }), false);

    // Month and year shorthands
    assert.equal(isDateAllowed("2026-09-01", { allow: "2026-09" }), true);
    assert.equal(isDateAllowed("2026-10-01", { allow: "2026-09" }), false);

    // Unbounded ranges & partial ends (Polaris spec: 2024-- and --2024)
    assert.equal(
      isDateAllowed("2025-05-01", {
        allow: "2024-02--2025",
        disallow: "2025-05-01",
      }),
      false,
    );
    assert.equal(
      isDateAllowed("2025-05-02", {
        allow: "2024-02--2025",
        disallow: "2025-05-01",
      }),
      true,
    );
    assert.equal(isDateAllowed("2024-01-15", { disallow: "--2024-02" }), false);
    assert.equal(isDateAllowed("2024-03-01", { disallow: "--2024-02" }), true);
  });

  it("intersects allowDays and disallowDays (named days & numeric [0, 6])", () => {
    assert.equal(
      isDateAllowed("2026-09-19", { disallowDays: "saturday, sunday" }),
      false,
    );
    assert.equal(
      isDateAllowed("2026-09-20", { disallowDays: "[0, 6]" }),
      false,
    );
    assert.equal(isDateAllowed("2026-09-21", { disallowDays: "[0, 6]" }), true);

    assert.equal(
      isDateAllowed("2026-09-19", { allowDays: "saturday, sunday" }),
      true,
    );
    assert.equal(
      isDateAllowed("2026-09-21", { allowDays: "saturday, sunday" }),
      false,
    );
  });

  it("parses and formats Polaris range strings and YYYY-MM view months", () => {
    const r = parseDateRangeString("2026-09-04--2026-09-17");
    assert.equal(r.fromIso, "2026-09-04");
    assert.equal(r.toIso, "2026-09-17");
    assert.equal(formatDateRangeString(r.from, r.to), "2026-09-04--2026-09-17");

    const openStart = parseDateRangeString("2026-09-04--");
    assert.equal(openStart.fromIso, "2026-09-04");
    assert.equal(openStart.to, undefined);
    assert.equal(
      formatDateRangeString(openStart.from, undefined),
      "2026-09-04--",
    );

    const vm = parseViewMonth("2026-09");
    assert.ok(vm);
    assert.equal(formatViewMonth(vm), "2026-09");
  });

  it("returns complete, chronological ranges for every built-in preset", () => {
    for (const preset of DEFAULT_DATE_RANGE_PRESETS) {
      const range = preset.getRange();
      const parsed = parseDateRangeString(`${range.from}--${range.to}`);
      assert.ok(parsed.from, `${preset.id} should return a start date`);
      assert.ok(parsed.to, `${preset.id} should return an end date`);
      assert.ok(
        range.from <= range.to,
        `${preset.id} should return an ordered range`,
      );
      assert.equal(parsed.fromIso, range.from);
      assert.equal(parsed.toIso, range.to);
    }
  });

  it("uses month/FY-to-date and inclusive rolling windows at a stable reference date", () => {
    const reference = new Date(2026, 11, 13, 12);
    const byId = Object.fromEntries(
      DEFAULT_DATE_RANGE_PRESETS.map((preset) => [
        preset.id,
        preset.getRange(reference),
      ]),
    );

    assert.deepEqual(byId.today, { from: "2026-12-13", to: "2026-12-13" });
    assert.deepEqual(byId.yesterday, {
      from: "2026-12-12",
      to: "2026-12-12",
    });
    assert.deepEqual(byId["last-7-days"], {
      from: "2026-12-07",
      to: "2026-12-13",
    });
    assert.deepEqual(byId["last-30-days"], {
      from: "2026-11-14",
      to: "2026-12-13",
    });
    assert.deepEqual(byId["this-month"], {
      from: "2026-12-01",
      to: "2026-12-13",
    });
    assert.deepEqual(byId["last-month"], {
      from: "2026-11-01",
      to: "2026-11-30",
    });
    assert.deepEqual(byId["this-fy"], {
      from: "2026-04-01",
      to: "2026-12-13",
    });
    assert.deepEqual(byId["last-fy"], {
      from: "2025-04-01",
      to: "2026-03-31",
    });
  });
});
