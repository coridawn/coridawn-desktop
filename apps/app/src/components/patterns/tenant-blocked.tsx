import { Button } from "@coridawn/ui/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@coridawn/ui/components/ui/empty";
import {
  BuildingIcon,
  LockIcon,
  UserIcon,
} from "@coridawn/ui/components/ui/icons";
import { Illustration } from "@coridawn/ui/components/ui/illustration";
import { getClientAccountsUrl } from "@coridawn/config/urls";
import type { TenantBlock } from "@/lib/tenant-context";

const accountsUrl = getClientAccountsUrl();

const STATES = {
  "signed-out": {
    icon: LockIcon,
    illustration: "system-forbidden" as const,
    title: "Sign in to open your books",
    description:
      "Vouchers, reports and balances are visible only to members of the company.",
    actionLabel: "Go to sign in",
    actionHref: accountsUrl,
  },
  "no-company": {
    icon: BuildingIcon,
    illustration: "onboarding-setup" as const,
    title: "No active company",
    description:
      "Create a company and finish onboarding, then switch to it from the account menu.",
    actionLabel: "Create a company",
    actionHref: `${accountsUrl}/onboarding`,
  },
  "not-a-member": {
    icon: UserIcon,
    illustration: "system-forbidden" as const,
    title: "You cannot open this company",
    description:
      "Your membership is not active. Ask the company owner to restore access, then pick another company from the account menu.",
    actionLabel: null,
    actionHref: null,
  },
} as const;

/** The real screen state behind every reason a page cannot show company data. */
export function TenantBlocked({ block }: { block: TenantBlock }) {
  const state = STATES[block];
  const Icon = state.icon;
  return (
    <Empty className="rounded-lg border border-solid bg-card">
      <EmptyHeader>
        <Illustration
          name={state.illustration}
          size="md"
          fallback={
            <EmptyMedia variant="icon">
              <Icon aria-hidden="true" />
            </EmptyMedia>
          }
        />
        <EmptyTitle>{state.title}</EmptyTitle>
        <EmptyDescription>{state.description}</EmptyDescription>
      </EmptyHeader>
      {state.actionHref && state.actionLabel && (
        <EmptyContent>
          <Button
            render={<a href={state.actionHref} />}
            size="sm"
            variant="secondary"
          >
            {state.actionLabel}
          </Button>
        </EmptyContent>
      )}
    </Empty>
  );
}
