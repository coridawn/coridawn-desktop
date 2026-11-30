import Link from "next/link";
import { accountsUrl } from "@indisoftpro/config/urls";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@indisoftpro/ui/components/ui/card";

export const dynamic = "force-dynamic";

export function SiteHeader() {
  const signInHref = accountsUrl("/sign-in", process.env);
  const signUpHref = accountsUrl("/sign-up", process.env);

  return (
    <header className="border-b border-border bg-background">
      <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-6 py-4">
        <div className="flex items-center gap-2">
          <Link href="/" className="text-sm font-semibold text-foreground">
            Indisoftpro
          </Link>
          <Badge variant="info-light">Private Beta</Badge>
        </div>
        <nav className="flex items-center gap-3 text-sm">
          <Link
            href="/security"
            className="hidden text-muted-foreground hover:text-foreground sm:inline"
          >
            Security
          </Link>
          <Link
            href="/contact"
            className="hidden text-muted-foreground hover:text-foreground sm:inline"
          >
            Request Invite
          </Link>
          <Button render={<a href={signInHref} />} variant="secondary" size="sm">
            Sign in
          </Button>
          <Button render={<a href={signUpHref} />} size="sm">
            Join Beta
          </Button>
        </nav>
      </div>
    </header>
  );
}

export default function HomePage() {
  const signInHref = accountsUrl("/sign-in", process.env);
  const signUpHref = accountsUrl("/sign-up", process.env);

  return (
    <>
      <SiteHeader />
      <main className="mx-auto flex max-w-5xl flex-col gap-8 px-6 py-12">
        <section className="flex flex-col gap-4">
          <div className="flex items-center gap-2">
            <Badge variant="warning-light">
              Invite-only Private Beta · Pre-CA Review
            </Badge>
          </div>
          <h1 className="max-w-2xl text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
            Clean double-entry accounting and GST workflows for Indian small
            businesses.
          </h1>
          <p className="max-w-2xl text-sm text-muted-foreground">
            Indisoftpro pairs a strict double-entry voucher kernel with fast
            bill capture, barcode lookup, and Tally XML onboarding. Currently in
            controlled private beta; all AI and capture extractions stay drafts
            until you confirm them.
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-2">
            <Button render={<a href={signInHref} />}>
              Sign in to Workspace
            </Button>
            <Button render={<a href={signUpHref} />} variant="secondary">
              Create Invite Account
            </Button>
            <Button render={<Link href="/security" />} variant="tertiary">
              Security & Compliance Posture
            </Button>
          </div>
        </section>

        <section className="grid gap-4 sm:grid-cols-3">
          <Card>
            <CardHeader>
              <CardTitle>Deterministic Kernel</CardTitle>
              <CardDescription>
                Every voucher balances in exact decimal arithmetic through the
                central kernel. Live e-Invoice, e-Waybill, and GST filing
                transmissions remain disabled in beta (`prod_enabled = false`).
              </CardDescription>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Draft-Only Capture</CardTitle>
              <CardDescription>
                Scan bills, PDFs, barcodes, or shared receipts from phone or
                desktop. Nothing posts to books or stock without human review.
              </CardDescription>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Isolated Multi-Tenant DB</CardTitle>
              <CardDescription>
                Row-level tenant isolation per company in PostgreSQL with
                passkey and email-OTP authentication across dedicated subdomains.
              </CardDescription>
            </CardHeader>
          </Card>
        </section>
      </main>
    </>
  );
}
