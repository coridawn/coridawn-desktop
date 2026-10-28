"use client";

import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  Command,
  CommandDialog,
  CommandDialogPopup,
  CommandEmpty,
  CommandFooter,
  CommandGroup,
  CommandGroupLabel,
  CommandInput,
  CommandItem,
  CommandList,
  CommandPanel,
} from "@indisoftpro/ui/components/ui/command";
import { Kbd } from "@indisoftpro/ui/components/ui/kbd";
import { useSidebar } from "@indisoftpro/ui/components/ui/sidebar";
import {
  SearchIcon,
  SettingsIcon,
  SparklesIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { useAiPanel } from "./ai-panel-context";
import { accountingNav, primaryNav, starredNav } from "./nav";
import { cn } from "@indisoftpro/ui/lib/utils";

type PaletteIcon = React.FC<{ className?: string }>;

interface PaletteItem {
  value: string;
  label: string;
  meta: string;
  icon: PaletteIcon;
  href?: string;
  ai?: boolean;
}

interface PaletteGroup {
  label: string;
  items: PaletteItem[];
}

function toPaletteItem(meta: string) {
  return (item: {
    href: string;
    label: string;
    icon: PaletteIcon;
  }): PaletteItem => ({
    href: item.href,
    icon: item.icon,
    label: item.label,
    meta,
    value: item.href,
  });
}

const actions: PaletteItem[] = [
  {
    ai: true,
    icon: SparklesIcon,
    label: "Ask the AI assistant",
    meta: "Action",
    value: "action:ai",
  },
  {
    href: "/settings",
    icon: SettingsIcon,
    label: "Open settings",
    meta: "Action",
    value: "/settings",
  },
];

const askAi: PaletteItem = {
  ai: true,
  icon: SparklesIcon,
  label: "Ask the AI assistant",
  meta: "AI",
  value: "action:ai",
};

/**
 * Ctrl/Cmd+K search, modelled on the reference palette: grouped results with a category
 * column, an AI fallback and a keyboard-hint footer.
 */
export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const router = useRouter();
  const { setOpen: setAiOpen } = useAiPanel();
  const { state } = useSidebar();
  const collapsed = state === "collapsed";

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen((current) => !current);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const groups = useMemo<PaletteGroup[]>(() => {
    const needle = query.trim().toLowerCase();
    const matches = (label: string) => label.toLowerCase().includes(needle);
    const all: PaletteGroup[] = [
      {
        items: starredNav
          .map(toPaletteItem("Starred"))
          .filter((item) => matches(item.label)),
        label: "Starred",
      },
      {
        items: primaryNav
          .map(toPaletteItem("Page"))
          .filter((item) => matches(item.label)),
        label: "Pages",
      },
      {
        items: accountingNav
          .map(toPaletteItem("Accounting"))
          .filter((item) => matches(item.label)),
        label: "Accounting",
      },
      {
        items: actions.filter((item) => matches(item.label)),
        label: "Actions",
      },
    ];
    const found = all.filter((group) => group.items.length > 0);
    if (found.length === 0 && needle) {
      return [{ items: [askAi], label: "Ask AI" }];
    }
    return found;
  }, [query]);

  const itemValues = useMemo(
    () => groups.flatMap((group) => group.items.map((item) => item.value)),
    [groups],
  );

  const select = (item: PaletteItem) => {
    setOpen(false);
    setQuery("");
    if (item.ai) {
      setAiOpen(true);
      return;
    }
    if (item.href) router.push(item.href);
  };

  return (
    <>
      <Button
        aria-label="Search"
        onClick={() => setOpen(true)}
        size="sm"
        variant="ghost"
        className={cn(
          "ms-auto flex gap-2",
          collapsed ? "w-full justify-center" : "pl-1.5 pr-1",
        )}
      >
        <SearchIcon
          aria-hidden="true"
          className="text-muted-foreground size-4"
          strokeWidth={2}
        />
        {!collapsed && (
          <span className="flex px-1 py-px text-xs items-center justify-center rounded bg-white border border-gray-400 border-b-2">
            Ctrl K
          </span>
        )}
      </Button>
      <CommandDialog
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) setQuery("");
        }}
        open={open}
      >
        <CommandDialogPopup>
          <Command
            items={itemValues}
            mode="none"
            onValueChange={setQuery}
            value={query}
          >
            <CommandInput placeholder="Search pages, reports and actions…" />
            <CommandPanel>
              <CommandEmpty>
                No results. Try a report or module name.
              </CommandEmpty>
              <CommandList>
                {groups.map((group) => (
                  <CommandGroup key={group.label}>
                    <CommandGroupLabel className="font-semibold text-xs uppercase tracking-wide">
                      {group.label}
                    </CommandGroupLabel>
                    {group.items.map((item) => {
                      const Icon = item.icon;
                      return (
                        <CommandItem
                          className="gap-2"
                          key={item.value}
                          onClick={() => select(item)}
                          value={item.value}
                        >
                          <Icon
                            aria-hidden="true"
                            className="size-4 text-muted-foreground"
                          />
                          <span className="truncate">{item.label}</span>
                          <span className="ms-auto ps-3 text-muted-foreground text-xs">
                            {item.meta}
                          </span>
                        </CommandItem>
                      );
                    })}
                  </CommandGroup>
                ))}
              </CommandList>
            </CommandPanel>
            <CommandFooter>
              <div className="flex flex-wrap items-center gap-3">
                <span className="flex items-center gap-1">
                  <Kbd>↑</Kbd>
                  <Kbd>↓</Kbd>
                  navigate
                </span>
                <span className="flex items-center gap-1">
                  <Kbd>↵</Kbd>
                  open
                </span>
                <span className="flex items-center gap-1">
                  <Kbd>Esc</Kbd>
                  close
                </span>
              </div>
              <span className="flex items-center gap-1">
                <Kbd>Ctrl</Kbd>
                <Kbd>K</Kbd>
                search
              </span>
            </CommandFooter>
          </Command>
        </CommandDialogPopup>
      </CommandDialog>
    </>
  );
}
