"use client";

import * as React from "react";
import { GST_STATE_MAP } from "@coridawn/tax";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Skeleton } from "@coridawn/ui/components/ui/skeleton";
import {
  CheckCircleIcon,
  CrownIcon,
  LightningIcon,
  PackageIcon,
  ReceiptIcon,
  ShieldCheckIcon,
  SparkleIcon,
  TagIcon,
  WarehouseIcon,
} from "@coridawn/ui/components/ui/icons/fill";
import { CoridawnSquircleMark } from "@coridawn/ui/components/ui/icons/brand";
import { cn } from "@coridawn/ui/lib/utils";
import type { OnboardingWizardState } from "../types";

function computeInitials(raw: string): string {
  const words = raw
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return "";
  if (words.length === 1) return words[0]!.slice(0, 2).toUpperCase();
  return `${words[0]![0] ?? ""}${words[1]![0] ?? ""}`.toUpperCase();
}

export function WorkspaceSidebarPreview({
  state,
  className,
}: {
  state: OnboardingWizardState;
  className?: string;
}) {
  const displayName = (state.tradeName || state.legalName).trim();
  const initials = computeInitials(displayName);
  const stateName = state.stateCode
    ? GST_STATE_MAP.get(state.stateCode) ?? null
    : null;
  const isGstVerified = Boolean(
    state.gstRegistered && state.gstVerifiedStatus && state.gstin.length === 15,
  );
  const presets = state.aiTailorResult;

  const unlockedModules: Array<{ label: string; icon: React.ComponentType<{ className?: string }> }> = [];
  if (presets?.enableBatches) {
    unlockedModules.push({ label: "Batch & Expiry", icon: PackageIcon });
  }
  if (presets?.enableSerialNumbers) {
    unlockedModules.push({ label: "IMEI & Serials", icon: TagIcon });
  }
  if (presets?.enableCostCenters) {
    unlockedModules.push({ label: "Cost & Profit Centres", icon: WarehouseIcon });
  }

  return (
    <aside
      aria-label="Live workspace preview"
      className={cn(
        "flex h-full w-full flex-col justify-between rounded-2xl border border-border bg-shell-bg p-4 text-shell-text",
        className,
      )}
    >
      <div className="flex flex-col gap-4">
        {/* Top Workspace Identity Header */}
        <div className="flex items-center gap-2.5 rounded-xl bg-card p-2.5 shadow-100">
          {initials ? (
            <span
              aria-hidden="true"
              className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-sky-600 font-bold text-xs tracking-tight text-white"
            >
              {initials}
            </span>
          ) : (
            <CoridawnSquircleMark size="md" />
          )}

          <div className="min-w-0 flex-1">
            {displayName ? (
              <p className="truncate font-semibold text-sm text-foreground">
                {displayName}
              </p>
            ) : (
              <Skeleton className="h-4 w-28" />
            )}

            <div className="mt-1 flex flex-wrap items-center gap-1.5">
              <span className="rounded bg-surface-secondary px-1.5 py-0.5 text-2xs font-medium text-muted-foreground tabular-nums">
                FY 2026–27
              </span>
              {state.handle && (
                <span className="truncate text-2xs text-muted-foreground tabular-nums">
                  /{state.handle}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Statutory Status Strip */}
        <div className="flex flex-wrap items-center gap-1.5">
          {isGstVerified ? (
            <Badge variant="success-light" size="xs" className="gap-1">
              <CheckCircleIcon className="size-3" aria-hidden="true" />
              <span>
                GST Verified{stateName ? ` · ${stateName}` : ""}
              </span>
            </Badge>
          ) : stateName ? (
            <Badge variant="secondary" size="xs" className="gap-1">
              <ShieldCheckIcon className="size-3 text-muted-foreground" aria-hidden="true" />
              <span>
                {state.gstRegistered ? "GSTIN" : "Unregistered"} · {stateName}
              </span>
            </Badge>
          ) : (
            <Skeleton className="h-5 w-32 rounded-full" />
          )}
        </div>

        {/* Simulated Coridawn Workspace Navigation */}
        <div className="flex flex-col gap-1">
          <span className="px-2 font-medium text-2xs uppercase tracking-wider text-muted-foreground">
            Workspace
          </span>
          {[
            { label: "Home & Cash Flow", active: true, icon: LightningIcon },
            { label: "Sales & Invoices", active: false, icon: ReceiptIcon },
            { label: "GST Returns (1 / 2B / 3B)", active: false, icon: ShieldCheckIcon },
            { label: "Items & Stock", active: false, icon: PackageIcon },
          ].map((nav) => {
            const Icon = nav.icon;
            return (
              <div
                key={nav.label}
                className={cn(
                  "flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs transition-colors",
                  nav.active
                    ? "bg-card font-medium text-foreground shadow-100"
                    : "text-muted-foreground",
                )}
              >
                <Icon
                  className={cn(
                    "size-3.5 shrink-0",
                    nav.active ? "text-primary" : "text-muted-foreground",
                  )}
                  aria-hidden="true"
                />
                <span className="truncate">{nav.label}</span>
              </div>
            );
          })}
        </div>

        {/* Unlocked AI Industry Modules */}
        <div className="flex flex-col gap-1.5 border-t border-border pt-3">
          <div className="flex items-center justify-between px-1">
            <span className="flex items-center gap-1 font-medium text-2xs uppercase tracking-wider text-ai">
              <SparkleIcon className="size-3" aria-hidden="true" />
              <span>AI Tailored Modules</span>
            </span>
          </div>

          {presets ? (
            <div className="flex flex-col gap-1.5">
              {unlockedModules.length > 0 ? (
                unlockedModules.map((mod) => {
                  const Icon = mod.icon;
                  return (
                    <div
                      key={mod.label}
                      className="flex items-center gap-2 rounded-lg border border-ai-field-border bg-ai-field-bg/60 px-2.5 py-1.5 text-xs font-medium text-ai"
                    >
                      <Icon className="size-3.5 shrink-0" aria-hidden="true" />
                      <span className="truncate">{mod.label}</span>
                    </div>
                  );
                })
              ) : (
                <div className="rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs text-muted-foreground">
                  Standard GST Books &amp; Stock
                </div>
              )}

              <div className="flex flex-wrap gap-1 pt-0.5">
                {presets.defaultGstRates.slice(0, 4).map((rate) => (
                  <span
                    key={rate}
                    className="rounded bg-card px-1.5 py-0.5 text-2xs font-medium text-foreground tabular-nums"
                  >
                    {rate}% GST
                  </span>
                ))}
                {presets.unitsOfMeasure.slice(0, 3).map((uqc) => (
                  <span
                    key={uqc}
                    className="rounded bg-sky-50 px-1.5 py-0.5 text-2xs font-medium text-sky-800 tabular-nums"
                  >
                    {uqc}
                  </span>
                ))}
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-1.5 px-1">
              <Skeleton className="h-6 w-full rounded-lg" />
              <div className="flex gap-1.5">
                <Skeleton className="h-4 w-12" />
                <Skeleton className="h-4 w-12" />
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Plan Footer Badge */}
      <div className="mt-4 flex items-center justify-between rounded-xl border border-border bg-card px-3 py-2 text-xs">
        <div className="flex items-center gap-2 min-w-0">
          {state.selectedPlan === "pro_trial" ? (
            <CrownIcon className="size-4 shrink-0 text-primary" aria-hidden="true" />
          ) : (
            <SparkleIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          )}
          <span className="truncate font-medium text-foreground">
            {state.selectedPlan === "pro_trial"
              ? "Pro · 14-day Trial"
              : state.selectedPlan === "free"
                ? "Free Plan"
                : "Plan pending"}
          </span>
        </div>
        {state.selectedPlan === "pro_trial" ? (
          <Badge variant="info-light" size="xs">
            Pro
          </Badge>
        ) : state.selectedPlan === "free" ? (
          <Badge variant="success-light" size="xs">
            Free
          </Badge>
        ) : null}
      </div>
    </aside>
  );
}
