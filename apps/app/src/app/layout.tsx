import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Indisoftpro", template: "%s · Indisoftpro" },
  description: "AI-first accounting for Indian small businesses",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-dvh bg-background font-sans text-foreground antialiased">{children}</body>
    </html>
  );
}
