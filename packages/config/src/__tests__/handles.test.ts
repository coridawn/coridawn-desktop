import { describe, expect, it } from "vitest";
import {
  companyHref,
  extractCompanyHandleFromUrlOrReferer,
  isValidCompanyHandle,
  slugifyCompanyHandle,
  stripCompanyPrefix,
} from "../handles";

describe("company handles and URL helpers", () => {
  it("slugifies company names while avoiding short or reserved slugs", () => {
    expect(slugifyCompanyHandle("Aranya Crafts & Gifting Pvt Ltd")).toBe(
      "aranya-crafts-and-gifting-pvt-ltd",
    );
    expect(slugifyCompanyHandle("API")).toBe("api-co");
    expect(slugifyCompanyHandle("A")).toBe("a-biz");
    expect(isValidCompanyHandle("aranya-crafts")).toBe(true);
    expect(isValidCompanyHandle("onboarding")).toBe(false);
    expect(isValidCompanyHandle("a")).toBe(false);
  });

  it("builds and strips /c/{handle}/... URLs consistently", () => {
    expect(companyHref("aranya-crafts", "/")).toBe("/c/aranya-crafts");
    expect(companyHref("aranya-crafts", "/sales/invoices?status=open")).toBe(
      "/c/aranya-crafts/sales/invoices?status=open",
    );
    expect(companyHref("aranya-crafts", "/choose")).toBe("/choose");
    expect(companyHref("aranya-crafts", "https://example.com/a")).toBe(
      "https://example.com/a",
    );

    expect(stripCompanyPrefix("/c/aranya-crafts")).toEqual({
      handle: "aranya-crafts",
      path: "/",
    });
    expect(stripCompanyPrefix("/c/aranya-crafts/sales/invoices")).toEqual({
      handle: "aranya-crafts",
      path: "/sales/invoices",
    });
    expect(
      extractCompanyHandleFromUrlOrReferer(
        "http://localhost:3000/c/sharma-tiffin/items",
      ),
    ).toBe("sharma-tiffin");
  });
});
