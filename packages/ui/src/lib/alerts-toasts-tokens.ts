import alertsToastsDefaults from "../styles/alerts-toasts.json";

export type ToastMotionPreset = "subtle" | "slide" | "spring" | "fade";
export type AlertEmphasisStyle = "soft" | "left-accent";
export type StudioToastPosition =
  | "top-left"
  | "top-center"
  | "top-right"
  | "bottom-left"
  | "bottom-center"
  | "bottom-right";

export interface ToastMotionPresetSpec {
  label: string;
  description: string;
  durationMs: number;
  ease: string;
  enterScale: number;
  enterOffset: string;
}

export interface AlertToastConfig {
  motionPreset: ToastMotionPreset;
  toastPosition: StudioToastPosition;
  toastDurationMs: number;
  toastMaxStack: number;
  toastWidthPx: number;
  alertEmphasis: AlertEmphasisStyle;
  alertBorderLeftWidthPx: number;
  presets: Record<ToastMotionPreset, ToastMotionPresetSpec>;
}

export const ALERT_TOAST_PRESET_KEYS: readonly ToastMotionPreset[] = [
  "subtle",
  "slide",
  "spring",
  "fade",
] as const;

export const DEFAULT_ALERT_TOAST_CONFIG: AlertToastConfig =
  alertsToastsDefaults as AlertToastConfig;

export function getAlertToastCssVars(
  config: Pick<
    AlertToastConfig,
    "motionPreset" | "toastWidthPx" | "alertBorderLeftWidthPx" | "presets"
  >,
): Record<string, string> {
  const preset = config.presets[config.motionPreset] ?? config.presets.slide;
  return {
    "--toast-motion-duration": `${preset.durationMs}ms`,
    "--toast-motion-ease": preset.ease,
    "--toast-enter-offset": preset.enterOffset,
    "--toast-enter-scale": String(preset.enterScale),
    "--toast-max-width": `${config.toastWidthPx}px`,
    "--alert-accent-width": `${config.alertBorderLeftWidthPx}px`,
  };
}
