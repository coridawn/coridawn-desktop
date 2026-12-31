import { type ClassValue, clsx } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      rounded: [
        {
          rounded: [
            "control",
            "card",
            "frame",
            "popover",
            "modal",
            "rail-tile",
          ],
        },
      ],
      shadow: [
        {
          shadow: [
            "0",
            "100",
            "200",
            "300",
            "400",
            "500",
            "600",
            "bevel-100",
            "inset-100",
            "inset-200",
            "button",
            "button-hover",
            "button-inset",
            "button-disabled",
            "button-primary",
            "btn-primary-emphasis",
            "btn-primary-emphasis-inset",
            "btn-primary-emphasis-inset-hover",
            "btn-primary-emphasis-inset-active",
            "btn-ai-inset",
            "button-critical",
            "button-success",
            "input",
            "input-strong",
            "input-focus",
            "input-disabled",
            "input-critical",
            "input-error",
            "input-ai",
            "toolbar-action",
            "page-button",
            "container",
            "section",
            "banner",
            "popover",
            "dialog",
            "toast",
            "tooltip",
          ],
        },
      ],
      size: [
        {
          size: [
            "control-micro",
            "control-compact",
            "control-xs",
            "control-sm",
            "control",
            "control-default",
            "control-primary",
            "control-md",
            "control-lg",
            "control-xl",
          ],
        },
      ],
      h: [
        {
          h: [
            "control-micro",
            "control-compact",
            "control-xs",
            "control-sm",
            "control",
            "control-default",
            "control-primary",
            "control-md",
            "control-lg",
            "control-xl",
          ],
        },
      ],
      "font-size": [
        {
          text: [
            "3xs",
            "2xs",
            "kbd",
            "rail-label",
            "home-pill",
            "micro",
            "nav",
            "caption",
            "label",
            "body",
            "body-lg",
            "table",
            "heading-sm",
            "heading",
            "title",
            "display",
            "section",
            "badge",
            "meta",
            "kpi",
            "th",
          ],
        },
      ],
    },
  },
});

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
