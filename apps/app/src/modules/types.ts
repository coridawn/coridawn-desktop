import type { NavItem } from "@/components/shell/nav";

/** A command-palette entry contributed by a lane module. */
export type ModuleCommand = {
  /** Unique within the module, e.g. "new-sale". The palette prefixes it with the module id. */
  id: string;
  label: string;
  /** Where the command takes the user. Omit for commands that open a panel instead. */
  href?: string;
  /** Question handed to the AI panel when the command has no href. */
  ask?: string;
  keywords?: string[];
};

/**
 * What a lane owns in the shell. Each lane exports one of these from
 * `apps/app/src/modules/<lane>/module.ts`; `pnpm gen:modules` combines them into
 * `components/shell/modules.generated.ts`, which is never edited by hand.
 */
export type AppModule = {
  /** Lane id, also the directory name: transactions, reports, stock, ai, gst, automation. */
  id: string;
  /** Sidebar group heading. Omitted entries join the Accounting group instead. */
  group?: string;
  nav: NavItem[];
  commands: ModuleCommand[];
};
