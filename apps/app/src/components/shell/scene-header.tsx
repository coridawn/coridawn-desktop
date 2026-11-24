"use client";

import { StarToggle } from "./star-toggle";

export function SceneHeader({
  icon,
  title,
  description,
  actions,
}: {
  icon: React.ReactNode;
  title: string;
  description?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <header className="flex flex-col gap-1">
      <div className="flex flex-wrap items-center gap-2">
        {icon}
        <h1 className="font-semibold text-xl">{title}</h1>
        <StarToggle />
        {actions && (
          <div className="ms-auto flex flex-wrap items-center justify-end gap-1.5 max-sm:ms-0 max-sm:w-full max-sm:justify-start">
            {actions}
          </div>
        )}
      </div>
      {description && <p className="text-sm">{description}</p>}
    </header>
  );
}
