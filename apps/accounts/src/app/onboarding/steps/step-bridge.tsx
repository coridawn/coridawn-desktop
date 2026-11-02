"use client";

import * as React from "react";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  CodeBlock,
  CodeBlockHeader,
  CodeBlockTitle,
  CodeBlockActions,
  CodeBlockCopyButton,
  CodeBlockContent,
} from "@indisoftpro/ui/components/ui/code-block";
import {
  CopyIcon,
  CheckIcon,
  Loader2Icon,
  ChevronLeftIcon,
  TerminalIcon,
  ChevronRightIcon,
} from "@indisoftpro/ui/components/ui/icons";
import {
  BuildingApartmentIcon,
  StorefrontIcon,
} from "@indisoftpro/ui/components/ui/icons/duotone";

import type { ImportCompanyProfile } from "@/lib/import/adapter";
import { cn } from "@indisoftpro/ui/lib/utils";
import { useHighlightedCode } from "@indisoftpro/ui/hooks/use-highlighted-code";

export interface StepBridgeProps {
  onBack: () => void;
  onProfileReceived: (profile: ImportCompanyProfile, jobId: string) => void;
}

function getCompanyIcon(companyName: string) {
  const lower = companyName.toLowerCase();
  const storeKeywords = [
    "store",
    "shop",
    "retail",
    "mart",
    "outlet",
    "boutique",
    "emporium",
    "bazaar",
    "market",
    "traders",
    "supermarket",
  ];
  if (storeKeywords.some((keyword) => lower.includes(keyword))) {
    return StorefrontIcon;
  }
  return BuildingApartmentIcon;
}

function buildBridgeCliCommand(
  pairCode: string | null,
  cloudOrigin: string,
): string {
  const code = pairCode?.trim() || "<code>";

  const args = ["tally-bridge", "--code", code];

  if (cloudOrigin.trim()) {
    try {
      const origin = new URL(cloudOrigin);
      const hostname = origin.hostname.toLowerCase();

      if (hostname !== "accounts.indisoftpro.com") {
        args.push("--cloud", origin.origin);
      }
    } catch {
      // Omit an invalid cloud URL.
    }
  }

  return args.join(" ");
}

export function StepBridge({ onBack, onProfileReceived }: StepBridgeProps) {
  const [pairCode, setPairCode] = React.useState<string | null>(null);
  const [copied, setCopied] = React.useState(false);
  const [cloudOrigin] = React.useState<string>(() => {
    if (typeof window !== "undefined") {
      return window.location.origin;
    }
    return "";
  });
  const [jobId, setJobId] = React.useState<string | null>(null);
  const [status, setStatus] = React.useState<
    "generating" | "waiting_bridge" | "companies_ready" | "fetching_profile"
  >("generating");
  const [companies, setCompanies] = React.useState<string[]>([]);
  const [selectedCompany, setSelectedCompany] = React.useState<string | null>(
    null,
  );
  const [error, setError] = React.useState<string | null>(null);

  const bridgeCliCommand = React.useMemo(
    () => buildBridgeCliCommand(pairCode, cloudOrigin),
    [pairCode, cloudOrigin],
  );

  const highlightedCode = useHighlightedCode(bridgeCliCommand, "bash");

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
          setError(
            err instanceof Error ? err.message : "Error initializing pairing",
          );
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
          const compRes = await fetch(
            `/api/onboarding/bridge/${currentJobId}/companies`,
          );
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
      if (!selRes.ok)
        throw new Error("Failed to send company selection to bridge");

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
      setError(
        err instanceof Error ? err.message : "Error connecting to company",
      );
      setStatus("companies_ready");
    }
  };

  return (
    <div className="flex flex-col h-full gap-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-semibold text-xl text-foreground">
            Connect to Tally Prime
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Our Go bridge agent communicates with Tally Prime via outbound
            HTTPS. No inbound ports required.
          </p>
        </div>
      </div>

      {error && (
        <div className="rounded-lg bg-destructive/8 p-3 text-xs text-destructive">
          {error}
        </div>
      )}

      {/* Step A: Pair Code & Instructions */}
      <div>
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-border pb-5">
          <div>
            <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
              Pairing Code
            </span>
            <div className="mt-1 flex items-center gap-3">
              <div className="flex items-center gap-1.5">
                {Array.from(pairCode ?? "⨯⨯⨯⨯⨯⨯").map((char, index) => (
                  <div
                    key={`${index}-${char}`}
                    className="flex h-12 w-10 items-center font-semibold text-2xl justify-center rounded-xl border-2 border-b-4 border-border bg-white"
                  >
                    {char}
                  </div>
                ))}
              </div>

              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleCopyCode}
                disabled={!pairCode}
                className="gap-1.5 text-xs"
              >
                {copied ? (
                  <CheckIcon className="size-4" strokeWidth={2} />
                ) : (
                  <CopyIcon className="size-4" strokeWidth={2} />
                )}
                {copied ? "Copied" : "Copy"}
              </Button>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            {status === "waiting_bridge" && (
              <span className="flex items-center gap-1 rounded-full font-semibold bg-card px-2 py-1.5 text-xs">
                <Loader2Icon className="size-4 animate-spin text-primary" />
                Waiting for bridge to connect
              </span>
            )}
            {status === "companies_ready" && (
              <span className="flex items-center gap-1 rounded-full text-success-foreground font-semibold bg-success/10 px-2 py-1.5 text-xs">
                <CheckIcon className="size-4" strokeWidth={2} />
                Bridge Connected
              </span>
            )}
          </div>
        </div>

        {/* Instructions */}
        {!(status === "companies_ready" || status === "fetching_profile") && (
          <div className="pt-4 text-xs text-foreground">
            <span className="font-medium text-muted-foreground uppercase tracking-wider text-xs">
              Tally Prime Configuration:
            </span>
            <ol className="mt-2.5 flex flex-col gap-2 list-decimal list-inside text-muted-foreground">
              <li>
                In Tally Prime, press{" "}
                <strong className="text-foreground">F1 (Help)</strong> &gt;{" "}
                <strong className="text-foreground">Settings</strong> &gt;{" "}
                <strong className="text-foreground">Connectivity</strong>.
              </li>
              <li>
                Set{" "}
                <strong className="text-foreground">Tally Prime acts as</strong>{" "}
                to <strong className="text-foreground">Both</strong> (or
                Server).
              </li>
              <li>
                Set Port to{" "}
                <strong className="text-foreground tabular-nums">9000</strong>{" "}
                (default) and accept.
              </li>
              <li>
                Run the agent on your Windows PC:
                <div className="mt-2">
                  <CodeBlock size="sm">
                    <CodeBlockHeader>
                      <CodeBlockTitle>
                        <TerminalIcon className="size-3.5" />
                        Terminal
                      </CodeBlockTitle>
                      <CodeBlockActions>
                        <CodeBlockCopyButton value={bridgeCliCommand} />
                      </CodeBlockActions>
                    </CodeBlockHeader>
                    <CodeBlockContent>
                      <pre className="whitespace-pre">
                        <code>{highlightedCode}</code>
                      </pre>
                    </CodeBlockContent>
                  </CodeBlock>
                </div>
              </li>
            </ol>
          </div>
        )}
      </div>

      {/* Step B: Company Selection */}
      {(status === "companies_ready" || status === "fetching_profile") && (
        <div className="flex flex-col gap-3">
          <div>
            <h3 className="font-semibold text-foreground">
              Select Company to Import
            </h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              Found <strong>{companies.length}</strong> open{" "}
              {companies.length === 1 ? "company" : "companies"} in your local
              TallyPrime instance.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            {companies.map((comp) => {
              const isSelected = selectedCompany === comp;
              const IconComponent = getCompanyIcon(comp);

              return (
                <Button
                  key={comp}
                  type="button"
                  size="xl"
                  variant="outline"
                  onClick={() => handleSelectCompany(comp)}
                  disabled={status === "fetching_profile"}
                  aria-pressed={isSelected}
                  className={cn(
                    "flex h-auto min-h-14 w-full items-center justify-between gap-3",
                    "whitespace-normal rounded-lg border px-4 py-3 text-left",
                    "font-normal leading-5",
                    "shadow-[0_3px_0_0_var(--color-border)]",
                    "transition-[background-color,border-color,box-shadow,transform] duration-150",
                    "active:translate-y-0.5 active:shadow-none",
                    "disabled:pointer-events-none disabled:opacity-50",
                    isSelected
                      ? "border-primary bg-primary/5 text-foreground shadow-[0_3px_0_0_var(--color-primary)]"
                      : "border-border bg-white text-foreground hover:bg-muted/50",
                  )}
                >
                  <IconComponent
                    className={cn(
                      "size-5 shrink-0",
                      isSelected ? "text-primary" : "text-muted-foreground",
                    )}
                  />

                  <span className="min-w-0 flex-1 whitespace-normal wrap-break-word text-sm">
                    {comp}
                  </span>

                  <ChevronRightIcon
                    className={cn(
                      "size-5 shrink-0",
                      isSelected ? "text-primary" : "text-muted-foreground",
                    )}
                  />
                </Button>
              );
            })}
          </div>
        </div>
      )}

      <div className="flex items-center justify-between mt-auto">
        <Button
          onClick={onBack}
          size="lg"
          variant="outline"
          className="gap-1.5"
        >
          <ChevronLeftIcon className="size-4" strokeWidth={2} />
          Back
        </Button>
      </div>
    </div>
  );
}
