import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import {
  createTranslator,
  formatINR,
  formatINRCompact,
  formatNumber,
  getMessages,
  groupIndian,
  isLocale,
  normalizeNumberInput,
} from "../index";

describe("groupIndian", () => {
  it.each([
    ["0", "0"],
    ["999", "999"],
    ["1000", "1,000"],
    ["99999", "99,999"],
    ["100000", "1,00,000"],
    ["1234567", "12,34,567"],
    ["10000000", "1,00,00,000"],
    ["123456789012", "1,23,45,67,89,012"],
  ])("%s -> %s", (input, out) => expect(groupIndian(input)).toBe(out));

  it("rejects non-digits", () =>
    expect(() => groupIndian("12a")).toThrow(TypeError));
});

describe("formatINR", () => {
  it.each([
    ["0", "₹0.00"],
    ["5", "₹5.00"],
    ["1234567.5", "₹12,34,567.50"],
    ["-1234567.5", "-₹12,34,567.50"],
    ["100000", "₹1,00,000.00"],
    ["99999.995", "₹1,00,000.00"],
    ["0.005", "₹0.01"],
    ["-0.004", "₹0.00"],
    ["9999999999999999.99", "₹9,99,99,99,99,99,99,999.99"],
  ])("%s -> %s", (input, out) => expect(formatINR(input)).toBe(out));

  it("is float-free for classic float traps", () => {
    expect(formatINR(new Decimal("0.1").plus("0.2"))).toBe("₹0.30");
    expect(formatINR("1.005")).toBe("₹1.01");
  });

  it("supports options", () => {
    expect(formatINR("1234567.89", { symbol: false })).toBe("12,34,567.89");
    expect(formatINR("1234567.5", { decimals: 0 })).toBe("₹12,34,568");
  });

  it("rejects numbers and junk", () => {
    expect(() => formatINR(12.5 as unknown as string)).toThrow(TypeError);
    expect(() => formatINR("1e5")).toThrow(TypeError);
    expect(() => formatINR("12,000")).toThrow(TypeError);
    expect(() => formatINR("")).toThrow(TypeError);
  });
});

describe("formatINRCompact", () => {
  it.each([
    ["99999.99", "₹99,999.99"],
    ["100000", "₹1.00 L"],
    ["125000", "₹1.25 L"],
    ["9999999", "₹1.00 Cr"],
    ["10000000", "₹1.00 Cr"],
    ["34000000", "₹3.40 Cr"],
    ["-2550000", "-₹25.50 L"],
    ["12345678900", "₹1,234.57 Cr"],
  ])("%s -> %s", (input, out) => expect(formatINRCompact(input)).toBe(out));

  it("uses the dictionary labels", () => {
    const { money } = getMessages("en");
    expect(formatINRCompact("250000", money)).toBe("₹2.50 L");
    expect(formatINRCompact("50000000", money)).toBe("₹5.00 Cr");
  });
});

describe("formatNumber", () => {
  it.each([
    ["10000", "10,000"],
    ["100000", "1,00,000"],
    ["1234567.5", "12,34,567.5"],
    ["-1234567.50", "-12,34,567.5"],
  ])("%s -> %s", (input, output) => {
    expect(formatNumber(input)).toBe(output);
  });

  it("rounds to the requested precision", () => {
    expect(formatNumber("12345.678", 2)).toBe("12,345.68");
  });

  it("rejects invalid precision", () => {
    expect(() => formatNumber("1000", -1)).toThrow(RangeError);
  });
});

describe("normalizeNumberInput", () => {
  it.each([
    ["10000", "10000"],
    ["10,000", "10000"],
    ["1,00,000.25", "100000.25"],
    ["1,234,567.5", "1234567.5"],
    ["-12,34,567", "-1234567"],
    [".5", "0.5"],
    ["10,000.", "10000."],
  ])("%s -> %s", (input, output) => {
    expect(normalizeNumberInput(input)).toBe(output);
  });

  it.each(["", "1,2,34", "100,00", "12a", "1e5"])(
    "rejects malformed input %s",
    (input) => {
      expect(normalizeNumberInput(input)).toBeNull();
    },
  );
});

describe("i18n", () => {
  it("translates typed keys", () => {
    expect(createTranslator("en")("nav.sales")).toBe("Sales");
  });

  it("validates locales", () => {
    expect(isLocale("en")).toBe(true);
    expect(isLocale("fr")).toBe(false);
  });
});
