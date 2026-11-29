import type { Metadata, Viewport } from "next";

export const metadata: Metadata = {
  title: "Phone Capture — Indisoftpro",
  referrer: "no-referrer",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

export default function CompanionLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-dvh bg-page-bg text-foreground antialiased">
      <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-4 px-4 py-4">
        {children}
      </main>
    </div>
  );
}
