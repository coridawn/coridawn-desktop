"use client";

import * as React from "react";
import { getClientAccountsUrl } from "@indisoftpro/config/urls";
import {
  Alert,
  AlertAction,
  AlertDescription,
} from "@indisoftpro/ui/components/ui/alert";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  Frame,
  FramePanel,
} from "@indisoftpro/ui/components/ui/frame";
import { Skeleton } from "@indisoftpro/ui/components/ui/skeleton";
import { Switch } from "@indisoftpro/ui/components/ui/switch";
import {
  getSecuritySettingsAction,
  saveSecurityRecommendationAction,
  type SecuritySettingsData,
} from "@/app/(shell)/settings/[[...section]]/actions";

export function CompanySecuritySettingsPanel({
  initial,
  initialError,
}: {
  initial: SecuritySettingsData | null;
  initialError?: string;
}) {
  const [settings, setSettings] = React.useState(initial);
  const [recommendSecureAuthentication, setRecommendSecureAuthentication] =
    React.useState(initial?.recommendSecureAuthentication ?? true);
  const [error, setError] = React.useState(initialError ?? null);
  const [status, setStatus] = React.useState<string | null>(null);
  const [isPending, startTransition] = React.useTransition();

  const refresh = () => {
    setError(null);
    setStatus(null);
    startTransition(async () => {
      const result = await getSecuritySettingsAction();
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setSettings(result.data);
      setRecommendSecureAuthentication(
        result.data.recommendSecureAuthentication,
      );
    });
  };

  const handleRecommendationChange = (enabled: boolean) => {
    const previousValue = recommendSecureAuthentication;
    setRecommendSecureAuthentication(enabled);
    setError(null);
    setStatus(null);
    startTransition(async () => {
      const result = await saveSecurityRecommendationAction({
        recommendSecureAuthentication: enabled,
      });
      if (!result.ok) {
        setRecommendSecureAuthentication(previousValue);
        setError(result.error);
        return;
      }
      setRecommendSecureAuthentication(
        result.data.recommendSecureAuthentication,
      );
      setStatus(
        result.data.recommendSecureAuthentication
          ? "Company authentication recommendation enabled."
          : "Company authentication recommendation turned off.",
      );
    });
  };

  return (
    <Frame className="gap-4">
      <FramePanel className="flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex min-w-0 flex-col gap-1">
            <h2 className="text-sm font-semibold text-foreground">
              Company security
            </h2>
            <p className="text-sm text-muted-foreground">
              Review voluntary passkey and authenticator adoption for{" "}
              {settings?.companyName ?? "this company"}.
            </p>
          </div>
          <Badge
            variant={
              recommendSecureAuthentication ? "success-light" : "outline"
            }
          >
            Recommendation {recommendSecureAuthentication ? "on" : "off"}
          </Badge>
        </div>

        {error && (
          <Alert variant="error">
            <AlertDescription role="status">{error}</AlertDescription>
            {!settings && (
              <AlertAction>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={isPending}
                  onClick={refresh}
                >
                  Retry
                </Button>
              </AlertAction>
            )}
          </Alert>
        )}
        {status && (
          <Alert variant="success">
            <AlertDescription role="status">{status}</AlertDescription>
          </Alert>
        )}

        {!settings && isPending && (
          <div
            aria-label="Loading company security settings"
            className="flex flex-col gap-3"
            role="status"
          >
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-1/2" />
          </div>
        )}

        {settings && (
          <>
            <div className="flex flex-col gap-3 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex min-w-0 flex-col gap-0.5">
                <label
                  htmlFor="recommend-secure-sign-in"
                  className="text-sm font-medium text-foreground"
                >
                  Company recommends passkeys and authenticator verification
                </label>
                <p className="text-xs text-muted-foreground">
                  Passkeys can be used to sign in; authenticator codes confirm
                  sensitive actions. Owners can record guidance here; it does
                  not notify members, enforce a login requirement, or change
                  account settings.
                </p>
              </div>
              <Switch
                id="recommend-secure-sign-in"
                aria-label="Set the company's stronger authentication recommendation"
                checked={recommendSecureAuthentication}
                disabled={!settings.canManageTeam || isPending}
                onCheckedChange={handleRecommendationChange}
              />
            </div>

            <div
              aria-label="Company authentication security coverage"
              className="grid grid-cols-1 gap-3 border-t border-border pt-4 sm:grid-cols-3"
            >
              <div className="flex flex-col gap-0.5">
                <span className="text-lg font-semibold tabular-nums text-foreground">
                  {settings.membersWithAuthenticatorVerification.toLocaleString()}
                </span>
                <span className="text-xs text-muted-foreground">
                  Members with authenticator verification
                </span>
              </div>
              <div className="flex flex-col gap-0.5">
                <span className="text-lg font-semibold tabular-nums text-foreground">
                  {settings.membersWithPasskey.toLocaleString()}
                </span>
                <span className="text-xs text-muted-foreground">
                  Members with a passkey
                </span>
              </div>
              <div className="flex flex-col gap-0.5">
                <span className="text-lg font-semibold tabular-nums text-foreground">
                  {settings.activeMembers.toLocaleString()}
                </span>
                <span className="text-xs text-muted-foreground">
                  Active company members
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
              <p className="max-w-prose text-xs text-muted-foreground">
                Each person manages their own account methods. Company
                recommendations are separate and do not enroll or disable
                methods for anyone.
              </p>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                render={<a href={getClientAccountsUrl("/account")} />}
              >
                Open personal security
              </Button>
            </div>
          </>
        )}
      </FramePanel>
    </Frame>
  );
}
