import { SiteHeader } from "../page";
import { Alert, AlertDescription, AlertTitle } from "@indisoftpro/ui/components/ui/alert";

export const metadata = {
  title: "Privacy Policy (Draft)",
};

export const dynamic = "force-dynamic";

export default function PrivacyPage() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto flex max-w-3xl flex-col gap-6 px-6 py-10 text-sm text-muted-foreground">
        <h1 className="text-2xl font-semibold text-foreground">
          Privacy Policy
        </h1>
        <Alert>
          <AlertTitle>Beta Notice — Draft Pending Legal Review</AlertTitle>
          <AlertDescription>
            TODO(legal): Replace placeholder entity address, grievance officer
            name, and DPDP Act retention schedule before public launch.
          </AlertDescription>
        </Alert>
        <p>
          During invite-only private beta, Indisoftpro processes business
          account details, authentication logs, and uploaded accounting drafts
          solely to operate your workspace. We do not sell customer data or share
          company catalogs across tenants.
        </p>
        <p>
          {/* TODO(legal): Confirm final DPDP Act 2023 retention & subprocessor table */}
          Unconfirmed bill/label capture uploads are automatically scheduled for
          30-day draft expiration unless confirmed into your company records.
        </p>
      </main>
    </>
  );
}
