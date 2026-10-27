"use client";

import * as React from "react";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  CopyIcon,
  CheckIcon,
  BuildingIcon,
  Loader2Icon,
  ArrowRightIcon,
  ChevronLeftIcon,
} from "@indisoftpro/ui/components/ui/icons";
import type { ImportCompanyProfile } from "@/lib/import/adapter";

export interface StepBridgeProps {
  onBack: () => void;
  onProfileReceived: (profile: ImportCompanyProfile, jobId: string) => void;
}

export function StepBridge({ onBack, onProfileReceived }: StepBridgeProps) {
  const [pairCode, setPairCode] = React.useState<string | null>(null);
  const [copied, setCopied] = React.useState(false);
  const [copiedCmd, setCopiedCmd] = React.useState(false);
  const [cloudOrigin] = React.useState<string>(() => {
    if (typeof window !== "undefined") {
      return window.location.origin;
    }
    return "";
  });
  const [jobId, setJobId] = React.useState<string | null>(null);
  const [status, setStatus] = React.useState<"generating" | "waiting_bridge" | "companies_ready" | "fetching_profile">("generating");
  const [companies, setCompanies] = React.useState<string[]>([]);
  const [selectedCompany, setSelectedCompany] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const bridgeCliCommand = React.useMemo(() => {
    const code = pairCode || "<code>";
    if (cloudOrigin && !cloudOrigin.includes("accounts.indisoftpro.com")) {
      return `tally-bridge --cloud ${cloudOrigin} --code ${code}`;
    }
    return `tally-bridge --code ${code}`;
  }, [cloudOrigin, pairCode]);

  // 1. Always generate a fresh 6-digit pairing code on mount.
  //    We never re-use a code from a previous session draft — codes are
  //    10-minute single-use tokens and the draft's importJobId from a prior
  //    session would be stale (already claimed or expired).
  React.useEffect(() => {
    let active = true;
    async function initPairCode() {
      try {
        const res = await fetch("/api/onboarding/pair", { method: "POST" });
        if (!res.ok) throw new Error("Failed to generate pairing code");
        const data = await res.json();
        if (active) {
          setPairCode(data.code);
          // Reset jobId so we do not poll a stale job from a previous session
          setJobId(null);
          setStatus("waiting_bridge");
        }
      } catch (err: unknown) {
        if (active) {
          setError(err instanceof Error ? err.message : "Error initializing pairing");
        }
      }
    }
    initPairCode();
    return () => {
      active = false;
    };
  }, []);

  // 2. Poll for bridge claim and company list
  React.useEffect(() => {
    if (status !== "waiting_bridge") return;

    let active = true;
    const interval = setInterval(async () => {
      try {
        let currentJobId = jobId;

        // Check if bridge claimed our pair code
        if (!currentJobId && pairCode) {
          const pairRes = await fetch(`/api/onboarding/pair?code=${pairCode}`);
          if (pairRes.ok) {
            const pairData = await pairRes.json();
            if (pairData.claimed && pairData.jobId) {
              currentJobId = pairData.jobId;
              if (active) {
                setJobId(pairData.jobId);
              }
            }
          }
        }

        // If we have a jobId, check for companies uploaded by bridge
        if (currentJobId) {
          const compRes = await fetch(`/api/onboarding/bridge/${currentJobId}/companies`);
          if (compRes.ok) {
            const compData = await compRes.json();
            if (compData.companies && compData.companies.length > 0 && active) {
              setCompanies(compData.companies);
              setStatus("companies_ready");
            }
          }
        }
      } catch {
        // Polling retry
      }
    }, 2000);

    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [status, jobId, pairCode]);

  const handleCopyCode = () => {
    if (!pairCode) return;
    navigator.clipboard.writeText(pairCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleSelectCompany = async (companyName: string) => {
    if (!jobId) return;
    setSelectedCompany(companyName);
    setStatus("fetching_profile");

    try {
      // 1. Send selected company
      const selRes = await fetch(`/api/onboarding/bridge/${jobId}/selected`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ companyName }),
      });
      if (!selRes.ok) throw new Error("Failed to send company selection to bridge");

      // 2. Poll for profile
      for (let i = 0; i < 30; i++) {
        await new Promise((r) => setTimeout(r, 1500));
        const profRes = await fetch(`/api/onboarding/bridge/${jobId}/profile`);
        if (profRes.ok) {
          const profData = await profRes.json();
          if (profData.profile) {
            onProfileReceived(profData.profile, jobId);
            return;
          }
        }
      }
      throw new Error("Timed out waiting for company profile from TallyPrime");
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Error connecting to company");
      setStatus("companies_ready");
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-semibold text-2xl text-foreground">Connect to TallyPrime</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Our Go bridge agent communicates with TallyPrime via outbound HTTPS. No inbound ports required.
          </p>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">
          {error}
        </div>
      )}

      {/* Step A: Pair Code & Instructions */}
      <div className="rounded-xl border border-border bg-card p-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-border pb-5">
          <div>
            <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
              Pairing Code
            </span>
            <div className="mt-1 flex items-center gap-3">
              <span className="font-mono font-bold text-3xl tracking-widest text-primary">
                {pairCode || "••••••"}
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleCopyCode}
                disabled={!pairCode}
                className="gap-1.5 text-xs"
              >
                {copied ? <CheckIcon className="size-3.5" /> : <CopyIcon className="size-3.5" />}
                {copied ? "Copied" : "Copy"}
              </Button>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            {status === "waiting_bridge" && (
              <span className="flex items-center gap-2 rounded-full border border-border bg-surface px-3 py-1 text-xs">
                <Loader2Icon className="size-3.5 animate-spin text-primary" />
                Waiting for bridge to connect...
              </span>
            )}
            {status === "companies_ready" && (
              <span className="flex items-center gap-2 rounded-full border border-emerald-500/20 bg-emerald-500/10 px-3 py-1 text-xs text-emerald-600 dark:text-emerald-400">
                <CheckIcon className="size-3.5" />
                Bridge Connected
              </span>
            )}
          </div>
        </div>

        {/* Instructions */}
        <div className="pt-4 text-xs text-foreground">
          <span className="font-medium text-muted-foreground uppercase tracking-wider text-[11px]">
            TallyPrime Configuration (One-time setup per official Tally help):
          </span>
          <ol className="mt-2.5 flex flex-col gap-2 list-decimal list-inside text-muted-foreground">
            <li>
              In TallyPrime, press <strong className="text-foreground">F1 (Help)</strong> &gt;{" "}
              <strong className="text-foreground">Settings</strong> &gt;{" "}
              <strong className="text-foreground">Connectivity</strong>.
            </li>
            <li>
              Set <strong className="text-foreground">TallyPrime acts as</strong> to{" "}
              <strong className="text-foreground">Both</strong> (or Server).
            </li>
            <li>
              Set Port to <strong className="text-foreground font-mono">9000</strong> (default) and accept.
            </li>
            <li>
              Run the agent on your Windows PC:
              <div className="mt-1.5 flex items-center justify-between gap-2 rounded-md border border-border bg-surface p-2 font-mono text-[11px] text-foreground">
                <code className="select-all overflow-x-auto">{bridgeCliCommand}</code>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    navigator.clipboard.writeText(bridgeCliCommand);
                    setCopiedCmd(true);
                    setTimeout(() => setCopiedCmd(false), 2000);
                  }}
                  className="h-6 shrink-0 gap-1 px-2 text-[10px]"
                >
                  {copiedCmd ? <CheckIcon className="size-3" /> : <CopyIcon className="size-3" />}
                  {copiedCmd ? "Copied" : "Copy command"}
                </Button>
              </div>
            </li>
          </ol>
        </div>
      </div>

      {/* Step B: Company Selection */}
      {(status === "companies_ready" || status === "fetching_profile") && (
        <div className="flex flex-col gap-3 rounded-xl border border-primary/20 bg-primary/5 p-5">
          <div>
            <h3 className="font-semibold text-sm text-foreground">Select Company to Import</h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              Found {companies.length} open company(ies) in your local TallyPrime instance.
            </p>
          </div>

          <div className="grid gap-2">
            {companies.map((comp) => (
              <Button
                key={comp}
                type="button"
                variant="outline"
                onClick={() => handleSelectCompany(comp)}
                disabled={status === "fetching_profile"}
                className={`flex h-auto items-center justify-between rounded-lg border p-3 text-start text-xs font-medium transition-all ${
                  selectedCompany === comp
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-card hover:border-primary/50 text-foreground"
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <BuildingIcon className="size-4 shrink-0" />
                  <span>{comp}</span>
                </div>
                {selectedCompany === comp ? (
                  <Loader2Icon className="size-4 animate-spin" />
                ) : (
                  <ArrowRightIcon className="size-4 text-muted-foreground" />
                )}
              </Button>
            ))}
          </div>
        </div>
      )}

      <div className="flex items-center justify-between pt-2">
        <Button onClick={onBack} variant="outline" className="gap-2">
          <ChevronLeftIcon className="size-4" />
          Back
        </Button>
      </div>
    </div>
  );
}
