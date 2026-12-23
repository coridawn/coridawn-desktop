"use client";

import * as React from "react";
import Link from "next/link";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@coridawn/ui/components/ui/card";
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
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-title font-semibold tracking-tight text-foreground">
              Integrations &amp; Tally Sync
            </h1>
            <Badge variant="success-light">Draft-first</Badge>
          </div>
          <p className="text-sm text-muted-foreground">
            Connect WhatsApp Business, Meta Commerce, Slack/Teams approvals, and
            TallyPrime bidirectional sync. External payloads always stage as
            reviewable drafts — never blind auto-posting.
          </p>
        </div>
        <Button
          render={<Link href={hrefFor("/settings/bridge")} />}
          variant="secondary"
          size="sm"
          className="gap-1.5"
        >
          <RefreshCwIcon className="size-4" aria-hidden="true" />
          <span>Open Tally Bridge</span>
        </Button>
      </div>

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
            <Card key={item.kind}>
              <CardHeader>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <CardTitle className="text-sm font-semibold">
                      {item.title}
                    </CardTitle>
                    <CardDescription className="text-xs">
                      {item.backlogId} ·{" "}
                      {item.supportedDirections.join(" / ")}
                    </CardDescription>
                  </div>
                  <Badge variant="success-light">Ready</Badge>
                </div>
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                <p className="text-sm text-muted-foreground">
                  {item.description}
                </p>

                {webhookPath ? (
                  <div className="flex items-center justify-between gap-2 rounded-lg bg-muted px-3 py-2">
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

                <div className="flex flex-wrap items-center gap-2">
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
              </CardContent>
            </Card>
          );
        })}
      </div>
    </main>
  );
}
