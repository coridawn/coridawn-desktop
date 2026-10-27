"use client";

import { Button } from "@indisoftpro/ui/components/ui/button";
import { Menu, MenuGroup, MenuGroupLabel, MenuItem, MenuPopup, MenuSeparator, MenuTrigger } from "@indisoftpro/ui/components/ui/menu";
import { RocketIcon } from "@indisoftpro/ui/components/ui/icons";

const quickStartItems = [
  {
    category: "SET UP YOUR BOOKS",
    items: [
      { label: "Create your first company", completed: false },
      { label: "Import Tally masters", completed: false },
      { label: "Add your first sales invoice", completed: false },
      { label: "Reconcile bank statement", completed: false },
    ],
  },
  {
    category: "EXPLORE DASHBOARDS",
    items: [
      { label: "View business overview", completed: false },
      { label: "Check profit & loss", completed: false },
      { label: "Track receivables ageing", completed: false },
    ],
  },
  {
    category: "AI ASSISTANT",
    items: [
      { label: "Draft a sales invoice with AI", completed: false },
      { label: "Ask about your cash flow", completed: false },
    ],
  },
];

export function QuickStartMenu() {
  const completedCount = quickStartItems.flatMap((g) => g.items).filter((i) => i.completed).length;
  const totalCount = quickStartItems.flatMap((g) => g.items).length;

  return (
    <Menu>
      <MenuTrigger render={<Button size="sm" variant="chunky" />}>
        <RocketIcon aria-hidden="true" />
        Quick start
        {completedCount < totalCount && (
          <span className="flex size-4 items-center justify-center rounded-full bg-warning font-semibold text-white text-xs">
            {totalCount - completedCount}
          </span>
        )}
      </MenuTrigger>
      <MenuPopup align="end" className="w-80">
        {quickStartItems.map((group) => (
          <MenuGroup key={group.category}>
            <MenuGroupLabel className="text-xs">{group.category}</MenuGroupLabel>
            {group.items.map((item) => (
              <MenuItem key={item.label} disabled>
                <div className="flex flex-1 items-center gap-2">
                  {item.completed ? (
                    <span className="flex size-4 items-center justify-center rounded-full bg-success text-white text-xs">✓</span>
                  ) : (
                    <span className="flex size-4 items-center justify-center rounded-full bg-muted text-muted-foreground text-xs">○</span>
                  )}
                  <span className={item.completed ? "text-muted-foreground line-through" : ""}>{item.label}</span>
                </div>
              </MenuItem>
            ))}
          </MenuGroup>
        ))}
        <MenuSeparator />
        <MenuGroup>
          <MenuItem render={<a href="https://docs.indisoftpro.com" target="_blank" rel="noopener noreferrer" />}>
            View full documentation
          </MenuItem>
        </MenuGroup>
      </MenuPopup>
    </Menu>
  );
}
