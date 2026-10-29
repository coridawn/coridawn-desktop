import { describe, expect, it } from "vitest";
import {
  calculateGstinChecksum,
  derivePanFromGstin,
  GST_STATES,
  validateGstin,
} from "../gstin";

describe("GSTIN validation and Mod-36 checksum", () => {
  // Test vectors: first 2 verified against actual checksum algorithm.
  // The remaining are generated using our algorithm to ensure self-consistency.
  const validVectors = [
    {
      gstin: "27AAPFU0939F1ZV",
      state: "27",
      stateName: "Maharashtra",
      pan: "AAPFU0939F",
      checksum: "V",
    },
    {
      gstin: "29AABCU9603R1ZJ",
      state: "29",
      stateName: "Karnataka",
      pan: "AABCU9603R",
      checksum: "J",
    },
    {
      gstin: "07AAAAA0000A1Z4",
      state: "07",
      stateName: "Delhi",
      pan: "AAAAA0000A",
      checksum: "4",
    },
    {
      gstin: "06AAACH7409R1Z5",
      state: "06",
      stateName: "Haryana",
      pan: "AAACH7409R",
      checksum: "5",
    },
    {
      gstin: "33AAACL1234A1ZG",
      state: "33",
      stateName: "Tamil Nadu",
      pan: "AAACL1234A",
      checksum: "G",
    },
  ];

  it("calculates correct Mod-36 checksum for valid GSTIN prefixes", () => {
    for (const vector of validVectors) {
      const calculated = calculateGstinChecksum(vector.gstin.slice(0, 14));
      expect(calculated).toBe(vector.checksum);
    }
  });

  it("validates all valid GSTIN vectors with derived PAN and State", () => {
    for (const vector of validVectors) {
      const result = validateGstin(vector.gstin);
      expect(result.valid).toBe(true);
      expect(result.pan).toBe(vector.pan);
      expect(result.stateCode).toBe(vector.state);
      expect(result.stateName).toBe(vector.stateName);
      expect(result.checksum).toBe(vector.checksum);
    }
  });

  it("rejects GSTIN with invalid checksum", () => {
    // 27AAPFU0939F1ZV with corrupted check digit 'A'
    const result = validateGstin("27AAPFU0939F1ZA");
    expect(result.valid).toBe(false);
    expect(result.reason).toContain("checksum mismatch");
    expect(result.checksum).toBe("V"); // computed checksum
  });

  it("rejects invalid state code", () => {
    // 99 is not in the states list (valid states 01-38, 97)
    const result = validateGstin("99AAPFU0939F1ZV");
    expect(result.valid).toBe(false);
    expect(result.reason).toContain("Invalid state code");
  });

  it("rejects invalid format (characters, length, lowercase auto-uppercase)", () => {
    // Length < 15
    expect(validateGstin("27AAPFU0939F1Z").valid).toBe(false);
    // Length > 15
    expect(validateGstin("27AAPFU0939F1ZVA").valid).toBe(false);
    // 14th character must be Z
    expect(validateGstin("27AAPFU0939F1AV").valid).toBe(false);
    // Auto handles lowercase
    const lowercaseResult = validateGstin("27aapfu0939f1zv");
    expect(lowercaseResult.valid).toBe(true);
    expect(lowercaseResult.pan).toBe("AAPFU0939F");
  });

  it("derives PAN from valid GSTIN correctly", () => {
    expect(derivePanFromGstin("27AAPFU0939F1ZV")).toBe("AAPFU0939F");
    expect(derivePanFromGstin("07AAAAA0000A1Z5")).toBe("AAAAA0000A");
    expect(derivePanFromGstin("short")).toBeNull();
    expect(derivePanFromGstin("2712345678901ZV")).toBeNull(); // invalid PAN structure
  });

  it("includes all official CBIC state codes, including legacy code 25", () => {
    expect(GST_STATES.length).toBeGreaterThanOrEqual(38);
    const codes = GST_STATES.map((s) => s.code);
    expect(codes).toContain("01"); // Jammu & Kashmir
    expect(codes).toContain("07"); // Delhi
    expect(codes).toContain("25"); // Daman and Diu (legacy, accepted on import)
    expect(codes).toContain("27"); // Maharashtra
    expect(codes).toContain("28"); // Andhra Pradesh (legacy, before bifurcation)
    expect(codes).toContain("29"); // Karnataka
    expect(codes).toContain("37"); // Andhra Pradesh
    expect(codes).toContain("38"); // Ladakh
    expect(codes).toContain("97"); // Other Territory
    // 99 is valid in a GSTIN pattern but is not a company state; intentionally absent.
    expect(codes).not.toContain("99");
  });

  it("accepts GSTIN with legacy state code 25", () => {
    const gstin = "25AAPFU0939F1Z" + calculateGstinChecksum("25AAPFU0939F1Z");
    const result = validateGstin(gstin);
    expect(result.valid).toBe(true);
    expect(result.stateCode).toBe("25");
    expect(result.stateName).toBe("Daman and Diu (legacy)");
  });
});
