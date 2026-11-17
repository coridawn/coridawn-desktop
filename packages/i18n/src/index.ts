import { en, type Messages } from "./messages/en";
import { hi } from "./messages/hi";

export const locales = ["en", "hi"] as const;
export type Locale = (typeof locales)[number];
export const defaultLocale: Locale = "en";

const dictionaries: Record<Locale, Messages> = { en, hi };

export function isLocale(value: unknown): value is Locale {
  return (
    typeof value === "string" && (locales as readonly string[]).includes(value)
  );
}

export function getMessages(locale: Locale): Messages {
  return dictionaries[locale];
}

type Leaves<T, P extends string = ""> = {
  [K in keyof T & string]: T[K] extends string
    ? `${P}${K}`
    : Leaves<T[K], `${P}${K}.`>;
}[keyof T & string];
export type MessageKey = Leaves<Messages>;

/** Typed lookup: t("nav.home"). Falls back to English, then to the key. */
export function createTranslator(locale: Locale) {
  return function t(key: MessageKey): string {
    const read = (dict: Messages): string | undefined => {
      let node: unknown = dict;
      for (const part of key.split(".")) {
        node = (node as Record<string, unknown> | undefined)?.[part];
      }
      return typeof node === "string" ? node : undefined;
    };
    return read(dictionaries[locale]) ?? read(en) ?? key;
  };
}

export type { Messages };
export { formatDate } from "./date";
export {
  amountToWordsINR,
  formatINR,
  formatINRCompact,
  formatNumber,
  groupIndian,
  normalizeNumberInput,
} from "./inr";
