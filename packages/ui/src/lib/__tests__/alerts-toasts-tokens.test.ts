import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  ALERT_TOAST_PRESET_KEYS,
  DEFAULT_ALERT_TOAST_CONFIG,
  getAlertToastCssVars,
} from "../alerts-toasts-tokens";

describe("alerts-toasts.json studio tokens & motion presets", () => {
  it("defines all four canonical motion presets", () => {
    assert.deepEqual(
      [...ALERT_TOAST_PRESET_KEYS],
      ["subtle", "slide", "spring", "fade"],
    );
    for (const key of ALERT_TOAST_PRESET_KEYS) {
      const preset = DEFAULT_ALERT_TOAST_CONFIG.presets[key];
      assert.ok(preset.label.length > 0);
      assert.ok(preset.durationMs >= 100 && preset.durationMs <= 1000);
      assert.ok(preset.ease.includes("cubic-bezier"));
    }
  });

  it("serializes CSS variables for any selected motion preset", () => {
    const vars = getAlertToastCssVars({
      ...DEFAULT_ALERT_TOAST_CONFIG,
      motionPreset: "spring",
      toastWidthPx: 380,
      alertBorderLeftWidthPx: 4,
    });
    assert.equal(vars["--toast-motion-duration"], "300ms");
    assert.equal(vars["--toast-enter-scale"], "0.95");
    assert.equal(vars["--toast-enter-offset"], "20px");
    assert.equal(vars["--toast-max-width"], "380px");
    assert.equal(vars["--alert-accent-width"], "4px");
  });
});
