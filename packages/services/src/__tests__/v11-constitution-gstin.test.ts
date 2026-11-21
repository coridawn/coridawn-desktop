import { afterEach, describe, expect, it } from "vitest";
import {
  BUSINESS_CONSTITUTIONS,
  checkPanConstitutionWarning,
  mapGstinConstitutionToCanonical,
} from "@indisoftpro/contracts";
import {
  lookupPublicGstinForOnboarding,
  resolveGstinProviderMode,
} from "../gst/gstin-lookup";

describe("v11 Phase 3: Business Constitution (8 options) & GSTIN Auto-Fetch (S1, S2)", () => {
  const prevGstinProvider = process.env.GSTIN_PROVIDER;
  const prevIndiProvider = process.env.INDI_GSTIN_PROVIDER;

  afterEach(() => {
    if (prevGstinProvider === undefined) delete process.env.GSTIN_PROVIDER;
    else process.env.GSTIN_PROVIDER = prevGstinProvider;
    if (prevIndiProvider === undefined) delete process.env.INDI_GSTIN_PROVIDER;
    else process.env.INDI_GSTIN_PROVIDER = prevIndiProvider;
  });

  it("exposes all 8 canonical Indian business constitutions including Public Ltd, HUF, and Others", () => {
    const values = BUSINESS_CONSTITUTIONS.map((c) => c.value);
    expect(values).toEqual([
      "proprietorship",
      "partnership",
      "llp",
      "pvt_ltd",
      "public_ltd",
      "opc",
      "huf",
      "others",
    ]);
  });

  it("emits a soft PAN 4th-char warning only when PAN entity code differs from selected constitution", () => {
    expect(checkPanConstitutionWarning("AAJCT1081G", "pvt_ltd")).toBeNull();
    expect(checkPanConstitutionWarning("AAJCT1081G", "public_ltd")).toBeNull();
    expect(checkPanConstitutionWarning("AAJCT1081G", "opc")).toBeNull();
    expect(
      checkPanConstitutionWarning("ABCPK1234A", "proprietorship"),
    ).toBeNull();
    expect(checkPanConstitutionWarning("ABCFK1234A", "llp")).toBeNull();
    expect(checkPanConstitutionWarning("ABCHK1234A", "huf")).toBeNull();

    const warn = checkPanConstitutionWarning("AAJCT1081G", "proprietorship");
    expect(warn).toMatch(/PAN 4th character "C"/i);
    expect(warn).toMatch(/Proprietorship/i);
  });

  it("maps GST portal constitution strings to canonical options and preserves custom text under Others", () => {
    expect(mapGstinConstitutionToCanonical("Public Limited Company")).toEqual({
      constitution: "public_ltd",
      constitutionOther: null,
    });
    expect(mapGstinConstitutionToCanonical("Hindu Undivided Family")).toEqual({
      constitution: "huf",
      constitutionOther: null,
    });
    expect(mapGstinConstitutionToCanonical("Charitable Trust")).toEqual({
      constitution: "others",
      constitutionOther: "Charitable Trust",
    });
  });

  it("honors GSTIN_PROVIDER=mock and auto-populates 06AAJCT1081G1ZF fixture", async () => {
    process.env.GSTIN_PROVIDER = "mock";
    expect(resolveGstinProviderMode()).toBe("mock");

    const res = await lookupPublicGstinForOnboarding("06AAJCT1081G1ZF");
    expect(res.valid).toBe(true);
    expect(res.isMock).toBe(true);
    expect(res.stateCode).toBe("06");
    expect(res.pan).toBe("AAJCT1081G");
    expect(res.legalName).toBe("DEV ENTERPRISES PRIVATE LIMITED");
    expect(res.tradeName).toBe("Dev Enterprises");
    expect(res.canonicalConstitution).toBe("pvt_ltd");
    expect(res.status).toBe("Active");
  });
});
