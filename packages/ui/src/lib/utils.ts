import { type ClassValue, clsx } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      rounded: [{ rounded: ["control", "card", "frame", "popover", "modal"] }],
      "font-size": [
        {
          text: [
            "3xs",
            "2xs",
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
