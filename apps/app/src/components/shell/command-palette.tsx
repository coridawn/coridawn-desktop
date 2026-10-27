"use client";

import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  Command,
  CommandDialog,
  CommandDialogPopup,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
  CommandPanel,
} from "@indisoftpro/ui/components/ui/command";
import { Kbd, KbdGroup } from "@indisoftpro/ui/components/ui/kbd";
import { SearchIcon } from "@indisoftpro/ui/components/ui/icons";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { accountingNav, primaryNav } from "./nav";

const items = [...primaryNav, ...accountingNav, { href: "/settings", label: "Settings" }].map((n) => ({
  value: n.href,
  label: `Go to ${n.label}`,
}));

export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return (
    <>
      <Button aria-label="Search" className="ms-auto" onClick={() => setOpen(true)} size="xs" variant="ghost">
        <SearchIcon aria-hidden="true" />
        <KbdGroup>
          <Kbd>Ctrl</Kbd>
          <Kbd>K</Kbd>
        </KbdGroup>
      </Button>
      <CommandDialog onOpenChange={setOpen} open={open}>
        <CommandDialogPopup>
          <Command items={items}>
            <CommandInput placeholder="Search pages and actions…" />
            <CommandPanel>
              <CommandEmpty>No results.</CommandEmpty>
              <CommandList>
                {(item: (typeof items)[number]) => (
                  <CommandItem
                    key={item.value}
                    onClick={() => {
                      setOpen(false);
                      router.push(item.value);
                    }}
                    value={item.value}
                  >
                    {item.label}
                  </CommandItem>
                )}
              </CommandList>
            </CommandPanel>
          </Command>
        </CommandDialogPopup>
      </CommandDialog>
    </>
  );
}
