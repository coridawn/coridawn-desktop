"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ModuleBadgeIcon, type ModuleBadgeId } from "@coridawn/ui";
import { useCompanyHref, useCompanyPathname } from "@/lib/company-urls";
import {
  getSecondaryNav,
  resolveEntryHref,
  type NavIconName,
} from "@/config/nav-manifest";
import { APP_MODULE_BY_ID } from "@/config/app-modules";
import { Button } from "@coridawn/ui/components/ui/button";
import { PanelLeftIcon } from "@coridawn/ui/components/ui/icons";
import {
  Tooltip,
  TooltipPopup,
  TooltipTrigger,
} from "@coridawn/ui/components/ui/tooltip";
import { cn } from "@coridawn/ui/lib/utils";
import { getNavIcon } from "./nav-icons";
import { SecondarySidebarShell } from "./secondary-sidebar-shell";
import { useShell } from "./shell-context";
import { StarToggle } from "./star-toggle";

interface SecondaryItemVM {
  id: string;
  targetKey: string;
  title: string;
  href: string;
  icon: NavIconName;
}

interface SecondaryGroupVM {
  heading?: string;
  items: SecondaryItemVM[];
}

function SectionSidebarRow({
  item,
  index,
  parentTitle,
  isCurrent,
  isPending,
  onNavigate,
}: {
  item: SecondaryItemVM;
  index: number;
  parentTitle: string;
  isCurrent: boolean;
  isPending: boolean;
  onNavigate: (href: string) => void;
}) {
  const router = useRouter();
  const href = useCompanyHref()(item.href);
  const Icon = getNavIcon(item.icon);

  const handlePrefetch = () => {
    try {
      router.prefetch(href);
    } catch {
      // ignore
    }
  };

  return (
    <li
      className="group/row relative"
      style={{ "--nav-item-index": index } as React.CSSProperties}
    >
      <div
        data-nav-row="true"
        className={cn(
          "shell-nav-row-inner relative z-10 flex h-8 items-center justify-between gap-1 rounded-full px-3 text-sm whitespace-nowrap overflow-hidden transition-colors duration-fast",
          isCurrent
            ? "bg-primary-subtle font-semibold text-primary-subtle-foreground"
            : isPending
              ? "bg-shell-nav-hover-bg font-medium text-chrome-fg"
              : "font-medium text-shell-text hover:bg-shell-nav-hover-bg hover:text-chrome-fg",
        )}
      >
        <Link
          href={href}
          prefetch={false}
          title={item.title}
          aria-current={isCurrent ? "page" : undefined}
          onMouseEnter={handlePrefetch}
          onFocus={handlePrefetch}
          onClick={() => onNavigate(href)}
          className="flex h-full min-w-0 flex-1 items-center gap-2.5 rounded-full focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-ring focus-visible:-outline-offset-1"
        >
          <Icon
            className={cn(
              "shell-nav-icon size-4 shrink-0 transition-colors",
              isCurrent
                ? "text-primary-subtle-foreground"
                : "text-shell-text-muted group-hover/row:text-chrome-fg",
            )}
            aria-hidden={true}
          />
          <span className="truncate">{item.title}</span>
        </Link>

        <div className="hidden shrink-0 items-center group-hover/row:flex group-focus-within/row:flex">
          <StarToggle
            targetKey={item.targetKey}
            label={item.title}
            href={item.href}
            icon={item.icon}
            parentLabel={parentTitle}
            surface="light"
            className="size-6"
          />
        </div>
      </div>
    </li>
  );
}

export function SectionSidebar(): React.ReactElement | null {
  const pathname = useCompanyPathname();
  const searchParams = useSearchParams();
  const hrefFor = useCompanyHref();
  const {
    activeModuleId,
    activeSectionId,
    activeChildId,
    isSecondaryVisible,
    hideAdvanced,
    cpcEnabled,
    toggleSecondary,
    pendingHref,
    notifyNavigationStart,
  } = useShell();

  const [mounted, setMounted] = React.useState(false);
  const prevKeyRef = React.useRef<string | null>(null);

  React.useEffect(() => {
    setMounted(true);
  }, []);

  const currentModuleKey = activeModuleId ?? activeSectionId;
  const isCrossFading = mounted && prevKeyRef.current !== currentModuleKey;
  React.useEffect(() => {
    prevKeyRef.current = currentModuleKey;
  }, [currentModuleKey]);

  const model = React.useMemo((): {
    id: string;
    badgeId: ModuleBadgeId;
    title: string;
    groups: SecondaryGroupVM[];
  } | null => {
    if (!currentModuleKey) return null;

    // Preserve comprehensive grouped taxonomy for Reports from nav-manifest.ts
    if (currentModuleKey === "reports") {
      const sec = getSecondaryNav("reports", { hideAdvanced, cpcEnabled });
      if (sec) {
        return {
          id: "reports",
          badgeId: "reports",
          title: sec.parent.title,
          groups: sec.groups.map((grp) => ({
            heading: grp.heading,
            items: grp.items.map((item) => ({
              id: item.id,
              targetKey: `nav:${item.id}`,
              title: item.title,
              href: resolveEntryHref(item),
              icon: item.icon,
            })),
          })),
        };
      }
    }

    const mod = activeModuleId ? APP_MODULE_BY_ID.get(activeModuleId) : null;
    if (mod) {
      return {
        id: mod.id,
        badgeId: mod.id,
        title: mod.title,
        groups: mod.groups.map((grp) => ({
          heading: grp.heading,
          items: grp.items.map((item) => ({
            id: item.id,
            targetKey: `nav:${item.id}`,
            title: item.title,
            href: item.href,
            icon: item.icon,
          })),
        })),
      };
    }

    if (activeSectionId) {
      const sec = getSecondaryNav(activeSectionId, {
        hideAdvanced,
        cpcEnabled,
      });
      if (sec) {
        return {
          id: sec.parent.id,
          badgeId: (activeModuleId ?? "accounting") as ModuleBadgeId,
          title: sec.parent.title,
          groups: sec.groups.map((grp) => ({
            heading: grp.heading,
            items: grp.items.map((item) => ({
              id: item.id,
              targetKey: `nav:${item.id}`,
              title: item.title,
              href: resolveEntryHref(item),
              icon: item.icon,
            })),
          })),
        };
      }
    }

    return null;
  }, [
    activeModuleId,
    activeSectionId,
    cpcEnabled,
    currentModuleKey,
    hideAdvanced,
  ]);

  if (!isSecondaryVisible || !model) {
    return null;
  }

  const queryTab = searchParams?.get("tab");
  const fullPathWithTab = queryTab ? `${pathname}?tab=${queryTab}` : pathname;

  return (
    <SecondarySidebarShell
      ariaLabel={`${model.title} navigation`}
      widthClassName="w-nav-secondary"
      navActiveKey={`${model.id}|${activeChildId ?? ""}|${fullPathWithTab}`}
      entering={mounted && !isCrossFading}
      transparentCanvas={false}
      className={cn(
        "border-0 bg-transparent",
        isCrossFading && "animate-in fade-in-50 duration-150 ease-standard",
      )}
      header={
        <div
          data-secondary-header={model.id}
          className="flex h-9 items-center justify-between gap-2 px-1"
        >
          <div className="flex min-w-0 items-center gap-2">
            <ModuleBadgeIcon
              module={model.badgeId}
              variant="medallion"
              surface="none"
              size="sm"
            />
            <span className="truncate text-sm font-semibold tracking-tight text-foreground">
              {model.title}
            </span>
          </div>

          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  type="button"
                  size="icon"
                  variant="tertiary"
                  data-secondary-collapse="true"
                  aria-label={`Collapse ${model.title} sidebar`}
                  onClick={() => toggleSecondary()}
                  className="size-7 shrink-0 rounded-lg text-muted-foreground hover:bg-surface-hover hover:text-foreground"
                />
              }
            >
              <PanelLeftIcon className="size-4" aria-hidden="true" />
            </TooltipTrigger>
            <TooltipPopup side="right">Hide menu (])</TooltipPopup>
          </Tooltip>
        </div>
      }
    >
      <div
        id={`section-nav-${model.id}`}
        data-secondary-section={model.id}
        className="flex flex-col gap-3"
        onKeyDown={(e) => {
          if (e.key === "Escape" || e.key === "ArrowLeft") {
            const primaryParent = document.querySelector<HTMLElement>(
              `[data-nav-parent="${model.id}"]`,
            );
            if (primaryParent) {
              e.preventDefault();
              primaryParent.focus();
            }
          }
        }}
      >
        {(() => {
          let itemIndex = 0;
          return model.groups.map((group, groupIdx) => {
            const headingId = group.heading
              ? `nav-heading-${model.id}-${groupIdx}`
              : undefined;

            return (
              <div
                key={group.heading ?? `group-${groupIdx}`}
                className="flex flex-col"
              >
                {group.heading && (
                  <div
                    id={headingId}
                    className="px-3 pt-1.5 pb-1 text-xs font-semibold text-shell-text-muted select-none"
                  >
                    {group.heading}
                  </div>
                )}
                <ul
                  aria-labelledby={headingId}
                  className="flex flex-col gap-0.5"
                >
                  {group.items.map((item) => {
                    const cleanHref = item.href.split(/[?#]/)[0] || "/";
                    const hasQuery = item.href.includes("?");
                    const isCurrent = hasQuery
                      ? fullPathWithTab === item.href
                      : pathname === cleanHref ||
                        (cleanHref !== "/" &&
                          cleanHref !== "/gst" &&
                          cleanHref !== "/reports" &&
                          pathname.startsWith(`${cleanHref}/`));

                    const dest = hrefFor(item.href);
                    const isPending =
                      !isCurrent &&
                      pendingHref !== null &&
                      pendingHref.split(/[?#]/)[0] === dest.split(/[?#]/)[0];

                    return (
                      <SectionSidebarRow
                        key={item.id}
                        item={item}
                        index={itemIndex++}
                        parentTitle={model.title}
                        isCurrent={isCurrent}
                        isPending={isPending}
                        onNavigate={notifyNavigationStart}
                      />
                    );
                  })}
                </ul>
              </div>
            );
          });
        })()}
      </div>
    </SecondarySidebarShell>
  );
}
