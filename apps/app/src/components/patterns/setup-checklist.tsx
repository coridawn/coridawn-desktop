"use client";

import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  Popover,
  PopoverDescription,
  PopoverPopup,
  PopoverTitle,
  PopoverTrigger,
} from "@indisoftpro/ui/components/ui/popover";
import { RocketIcon, SparklesIcon } from "@indisoftpro/ui/components/ui/icons";
import Link from "next/link";
import { useState } from "react";
import { useAiPanel } from "../shell/ai-panel-context";

const setup = [
  { href: "/vouchers/new", label: "Add your first entry" },
  { href: "/settings/books", label: "Enter opening balances" },
  { href: "/settings/general", label: "Check your company details" },
] as const;

const tryMore = [
  { href: "/reports", label: "Open your reports" },
  { href: "/banking", label: "Reconcile a bank statement" },
  { href: "/items", label: "Add the items you sell" },
] as const;

function ActionRow({
  href,
  label,
  onClick,
}: {
  href: string;
  label: string;
  onClick: () => void;
}) {
  return (
    <li>
      <Link
        className="flex items-center gap-2 rounded-sm px-2 py-1.5 text-sm hover:bg-accent"
        href={href}
        onClick={onClick}
      >
        <RocketIcon
          aria-hidden="true"
          className="size-4 shrink-0 text-muted-foreground"
        />
        {label}
      </Link>
    </li>
  );
}

/**
 * Quick start popover: the real places to begin, with no invented progress.
 * Completion is not tracked yet, so nothing here claims a step is done.
 */
export function SetupChecklist() {
  const { setOpen: setAiOpen } = useAiPanel();
  const [hidden, setHidden] = useState(false);
  const [open, setOpen] = useState(false);

  if (hidden) return null;

  const close = () => setOpen(false);

  return (
    <Popover onOpenChange={setOpen} open={open}>
      <PopoverTrigger render={<Button size="sm" variant="chunky" />}>
        <RocketIcon aria-hidden="true" />
        Quick start
      </PopoverTrigger>
      <PopoverPopup align="end" className="w-80">
        <div className="-mx-4 -my-4 flex flex-col">
          <div className="flex flex-col gap-1 border-b px-4 pt-3 pb-3">
            <div className="flex items-center gap-2">
              <RocketIcon aria-hidden="true" className="size-4" />
              <PopoverTitle className="text-sm">Quick start</PopoverTitle>
            </div>
            <PopoverDescription className="text-muted-foreground text-xs">
              Shortcuts into the screens you need first.
            </PopoverDescription>
          </div>

          <div className="flex max-h-96 flex-col gap-2 overflow-y-auto px-2 py-2">
            <section>
              <h3 className="px-2 py-1 font-semibold text-muted-foreground text-xs uppercase tracking-wide">
                Set up your books
              </h3>
              <ul>
                {setup.map((item) => (
                  <ActionRow
                    href={item.href}
                    key={item.label}
                    label={item.label}
                    onClick={close}
                  />
                ))}
              </ul>
            </section>

            <section>
              <h3 className="px-2 py-1 font-semibold text-muted-foreground text-xs uppercase tracking-wide">
                Try more
              </h3>
              <ul>
                {tryMore.map((item) => (
                  <ActionRow
                    href={item.href}
                    key={item.label}
                    label={item.label}
                    onClick={close}
                  />
                ))}
                <li>
                  <Button
                    className="h-auto w-full justify-start gap-2 px-2 py-1.5 font-normal"
                    onClick={() => {
                      close();
                      setAiOpen(true);
                    }}
                    size="sm"
                    variant="ghost"
                  >
                    <SparklesIcon
                      aria-hidden="true"
                      className="size-4 shrink-0 text-muted-foreground"
                    />
                    Ask the AI assistant
                  </Button>
                </li>
              </ul>
            </section>
          </div>

          <div className="flex items-center justify-end gap-2 border-t px-4 py-2">
            <Button
              onClick={() => {
                close();
                setHidden(true);
              }}
              size="xs"
              variant="ghost"
            >
              Hide
            </Button>
          </div>
        </div>
      </PopoverPopup>
    </Popover>
  );
}
