import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { IspProvider } from "@/components/isp-provider";
import { PolarisProvider } from "@/components/PolarisProvider";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

export const metadata: Metadata = {
  title: { default: "Indisoftpro", template: "%s · Indisoftpro" },
  description: "AI-first accounting for Indian small businesses",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={inter.variable} suppressHydrationWarning>
      <body
        className="min-h-dvh bg-background font-sans text-foreground antialiased"
        suppressHydrationWarning
      >
        <PolarisProvider>
          <IspProvider>{children}</IspProvider>
        </PolarisProvider>
      </body>
    </html>
  );
}
