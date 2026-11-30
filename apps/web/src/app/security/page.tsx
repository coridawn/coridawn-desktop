import { SiteHeader } from "../page";
import { Badge } from "@indisoftpro/ui/components/reui/badge";

export const metadata = {
  title: "Security",
};

export const dynamic = "force-dynamic";

export default function SecurityPage() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto flex max-w-3xl flex-col gap-6 px-6 py-10">
        <div className="flex items-center gap-2">
          <h1 className="text-2xl font-semibold text-foreground">
            Security & Accounting Controls
          </h1>
          <Badge variant="info-light">Private Beta</Badge>
        </div>
        <div className="flex flex-col gap-4 text-sm text-muted-foreground">
          <section className="flex flex-col gap-1">
            <h2 className="text-base font-medium text-foreground">
              Tenant & Database Isolation
            </h2>
            <p>
              All company ledgers and captured documents are scoped by tenant ID
              and enforced with Postgres Row-Level Security inside an
              unprivileged application role (`NOBYPASSRLS`).
            </p>
          </section>
          <section className="flex flex-col gap-1">
            <h2 className="text-base font-medium text-foreground">
              Host & Session Isolation
            </h2>
            <p>
              Marketing (`www`), authentication (`accounts`), and ledger (`app`)
              run on separate origins with `HttpOnly`, `SameSite=Lax` signed
              session cookies and host validation.
            </p>
          </section>
          <section className="flex flex-col gap-1">
            <h2 className="text-base font-medium text-foreground">
              Statutory Beta Boundaries
            </h2>
            <p>
              External government portals (GSP e-Invoice, NIC e-Waybill, GSTN
              filings) remain switched off (`prod_enabled = false`) pending
              independent human CA/CMA wet-ink sign-off.
            </p>
          </section>
          <section className="flex flex-col gap-1">
            <h2 className="text-base font-medium text-foreground">
              Vulnerability Disclosure
            </h2>
            <p>
              See `/.well-known/security.txt` or our contact page to report
              suspected security issues.
            </p>
          </section>
        </div>
      </main>
    </>
  );
}
