import { SiteHeader } from "../page";
import { Alert, AlertDescription, AlertTitle } from "@indisoftpro/ui/components/ui/alert";

export const metadata = {
  title: "Terms of Service (Draft)",
};

export const dynamic = "force-dynamic";

export default function TermsPage() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto flex max-w-3xl flex-col gap-6 px-6 py-10 text-sm text-muted-foreground">
        <h1 className="text-2xl font-semibold text-foreground">
          Terms of Service
        </h1>
        <Alert>
          <AlertTitle>Private Beta Terms — Draft Pending Legal Review</AlertTitle>
          <AlertDescription>
            TODO(legal): Insert registered legal entity name, CIN/GSTIN, and
            governing jurisdiction details before general availability.
          </AlertDescription>
        </Alert>
        <p>
          Indisoftpro is provided on an invite-only private-beta basis for
          testing workflows. You remain solely responsible for reviewing
          accounting entries, tax rates, and statutory returns with a qualified
          Chartered Accountant or Cost Accountant before filing.
        </p>
        <p>
          Live government portal transmissions and external billing charges are
          disabled by default during private beta unless explicitly enabled for
          your invited workspace.
        </p>
      </main>
    </>
  );
}
