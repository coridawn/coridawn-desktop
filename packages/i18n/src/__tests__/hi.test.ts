import { describe, expect, it } from "vitest";
import { createTranslator } from "../index";

describe("Hindi UI dictionary (hi)", () => {
  it("translates core navigation and common labels", () => {
    const t = createTranslator("hi");
    expect(t("nav.home")).toBe("होम");
    expect(t("nav.sales")).toBe("बिक्री");
    expect(t("nav.purchases")).toBe("खरीद");
    expect(t("nav.reports")).toBe("रिपोर्ट्स");
    expect(t("nav.settings")).toBe("सेटिंग्स");
  });
});
