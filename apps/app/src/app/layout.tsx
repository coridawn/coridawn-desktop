import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import { LiveAnnouncerProvider } from "@coridawn/ui/components/ui/live-announcer";
import { SkipLink } from "@coridawn/ui/components/ui/skip-link";
import { IspProvider } from "@/components/isp-provider";
import { PwaRegister } from "@/components/pwa-register";
import { A11Y_HYDRATION_SCRIPT } from "@/lib/a11y-preferences";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: { default: "Coridawn", template: "%s · Coridawn" },
  description: "AI-first accounting for Indian small businesses",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/favicon-16x16.png", sizes: "16x16", type: "image/png" },
      { url: "/favicon-32x32.png", sizes: "32x32", type: "image/png" },
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
    ],
    shortcut: "/favicon.ico",
    apple: "/apple-icon.png",
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${jetbrainsMono.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script
          // eslint-disable-next-line @next/next/no-sync-scripts
          dangerouslySetInnerHTML={{ __html: A11Y_HYDRATION_SCRIPT }}
        />
      </head>
      <body
        className="min-h-dvh bg-background font-sans text-foreground antialiased"
        suppressHydrationWarning
      >
        <SkipLink href="#main-content" label="Skip to main content" />
        <LiveAnnouncerProvider>
          <IspProvider>{children}</IspProvider>
        </LiveAnnouncerProvider>
        <PwaRegister />
      </body>
    </html>
  );
}
