import { getDefaultFromEmail, accountsUrl } from "@indisoftpro/config/urls";
import { SiteHeader } from "../page";
import { Button } from "@indisoftpro/ui/components/ui/button";

export const metadata = {
  title: "Contact & Beta Access",
};

export const dynamic = "force-dynamic";

export default function ContactPage() {
  const email = getDefaultFromEmail(process.env, "noreply").replace(
    /^noreply@/,
    "support@",
  );
  const signInHref = accountsUrl("/sign-in", process.env);

  return (
    <>
      <SiteHeader />
      <main className="mx-auto flex max-w-3xl flex-col gap-6 px-6 py-10 text-sm text-muted-foreground">
        <h1 className="text-2xl font-semibold text-foreground">
          Contact & Private Beta Invites
        </h1>
        <p>
          Access during private beta is invite-only (`SIGNUP_MODE=invite_only`).
          If your email or organization domain is allowlisted, sign in on the
          accounts portal.
        </p>
        <div className="flex flex-col gap-2 rounded-lg border border-border bg-card p-4 text-foreground">
          <span className="text-xs font-medium text-muted-foreground">
            Support & Security Contact
          </span>
          <span className="font-mono text-sm">{email}</span>
          {/* TODO(legal): Replace with verified registered office address before public launch */}
          <span className="text-xs text-muted-foreground">
            Entity address: TODO(legal) — Registered office details pending
            public launch.
          </span>
        </div>
        <div>
          <Button render={<a href={signInHref} />} variant="secondary">
            Go to Accounts Sign-in
          </Button>
        </div>
      </main>
    </>
  );
}
