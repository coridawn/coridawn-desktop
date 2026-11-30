import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { getDefaultFromEmail, wwwUrl } from "@indisoftpro/config/urls";
import Link from "next/link";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "Indisoftpro — Accounting & GST Workspace for Indian Businesses",
    template: "%s · Indisoftpro",
  },
  description:
    "AI-assisted accounting, double-entry books, GST reporting, and document capture for Indian small businesses (Private Beta).",
  robots:
    process.env.SITE_INDEXING === "on"
      ? { index: true, follow: true }
      : { index: false, follow: false },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const year = new Date().getFullYear();
  const siteOrigin = wwwUrl("", process.env);
  const supportEmail = getDefaultFromEmail(process.env, "noreply").replace(
    /^noreply@/,
    "support@",
  );

  return (
    <html lang="en" className={inter.variable} suppressHydrationWarning>
      <body
        className="flex min-h-dvh flex-col bg-background font-sans text-foreground antialiased"
        data-site-origin={siteOrigin}
      >
        <div className="flex-1">{children}</div>
        <footer className="border-t border-border bg-card">
          <div className="mx-auto flex max-w-5xl flex-col gap-4 px-6 py-8 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-col gap-1">
              <span className="font-medium text-foreground">
                Indisoftpro (Private Beta)
              </span>
              <span>Contact: {supportEmail} · Copyright {year}</span>
            </div>
            <nav className="flex flex-wrap items-center gap-4">
              <Link href="/security" className="hover:text-foreground">
                Security
              </Link>
              <Link href="/privacy" className="hover:text-foreground">
                Privacy
              </Link>
              <Link href="/terms" className="hover:text-foreground">
                Terms
              </Link>
              <Link href="/contact" className="hover:text-foreground">
                Contact
              </Link>
            </nav>
          </div>
        </footer>
      </body>
    </html>
  );
}
