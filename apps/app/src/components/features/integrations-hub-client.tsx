"use client";

import * as React from "react";
import Link from "next/link";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  Alert,
  AlertDescription,
} from "@coridawn/ui/components/ui/alert";
import {
  CheckCircle2Icon,
  CopyIcon,
  ExternalLinkIcon,
  RefreshCwIcon,
} from "@coridawn/ui/components/ui/icons";
import { SceneHeader } from "@/components/shell/scene-header";
import { useCompanyHref } from "@/lib/company-urls";
import type { IntegrationDescriptor } from "@/features/integrations";

const WEBHOOK_ENDPOINTS: Record<string, string> = {
  whatsapp_cloud: "/api/webhooks/whatsapp",
  meta_commerce: "/api/webhooks/meta-commerce",
  slack: "/api/webhooks/chat-approvals",
};

export function IntegrationsHubClient({
  catalog,
}: {
  catalog: IntegrationDescriptor[];
}) {
  const hrefFor = useCompanyHref();
  const [copiedPath, setCopiedPath] = React.useState<string | null>(null);

  const handleCopy = async (path: string) => {
    const fullUrl =
      typeof window !== "undefined" ? `${window.location.origin}${path}` : path;
    try {
      await navigator.clipboard.writeText(fullUrl);
      setCopiedPath(path);
      window.setTimeout(() => setCopiedPath(null), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-6 sm:px-6">
      <SceneHeader
        variant="index"
        title="Integrations & Tally Sync"
        badge={
          <Badge variant="success-light" className="shrink-0 whitespace-nowrap">
            Draft-first
          </Badge>
        }
        description="Connect WhatsApp Business, Meta Commerce, Slack/Teams approvals, and TallyPrime bidirectional sync. External payloads always stage as reviewable drafts — never blind auto-posting."
        actions={
          <Button
            render={<Link href={hrefFor("/settings/bridge")} />}
            variant="secondary"
            size="md"
            className="gap-1.5"
          >
            <RefreshCwIcon className="size-4" aria-hidden="true" />
            <span>Open Tally Bridge</span>
          </Button>
        }
      />

      <Alert variant="info">
        <AlertDescription>
          Webhook endpoints verify provider signatures before staging records
          inside your tenant workspace. Copy the endpoint URL into your provider
          console to activate live intake.
        </AlertDescription>
      </Alert>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {catalog.map((item) => {
          const webhookPath = WEBHOOK_ENDPOINTS[item.kind];
          return (
            <div
              key={item.kind}
              className="flex flex-col gap-3 rounded-2xl bg-card p-5 shadow-container"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 flex-col gap-0.5">
                  <h2 className="text-sm font-semibold text-foreground">
                    {item.title}
                  </h2>
                  <p className="text-xs text-muted-foreground capitalize">
                    {item.supportedDirections.join(" / ")}
                  </p>
                </div>
                <Badge
                  variant="success-light"
                  className="shrink-0 whitespace-nowrap"
                >
                  Ready
                </Badge>
              </div>
              <p className="flex-1 text-sm text-muted-foreground">
                {item.description}
              </p>

              {webhookPath ? (
                <div className="flex items-center justify-between gap-2 rounded-xl bg-surface-secondary px-3 py-2">
                  <code className="truncate text-xs text-foreground">
                    {webhookPath}
                  </code>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    className="shrink-0 gap-1"
                    onClick={() => {
                      void handleCopy(webhookPath);
                    }}
                  >
                    {copiedPath === webhookPath ? (
                      <>
                        <CheckCircle2Icon
                          className="size-3.5"
                          aria-hidden="true"
                        />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <CopyIcon className="size-3.5" aria-hidden="true" />
                        <span>Copy URL</span>
                      </>
                    )}
                  </Button>
                </div>
              ) : null}

              <div className="flex flex-wrap items-center gap-2 pt-1">
                {item.kind === "tally_prime" ? (
                  <Button
                    render={<Link href={hrefFor("/settings/bridge")} />}
                    size="sm"
                    variant="primary"
                    className="gap-1.5"
                  >
                    <span>Configure Sync</span>
                    <ExternalLinkIcon
                      className="size-3.5"
                      aria-hidden="true"
                    />
                  </Button>
                ) : (
                  <Button
                    render={<Link href={hrefFor("/capture/inbox")} />}
                    size="sm"
                    variant="secondary"
                    className="gap-1.5"
                  >
                    <span>View Draft Inbox</span>
                    <ExternalLinkIcon
                      className="size-3.5"
                      aria-hidden="true"
                    />
                  </Button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </main>
  );
}
