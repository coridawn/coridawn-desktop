"use client";

import * as React from "react";
import { useRouter } from "next/navigation";

export function PayStatusPoller({
  token,
  initialPaid,
}: {
  token: string;
  initialPaid: boolean;
}) {
  const router = useRouter();

  React.useEffect(() => {
    if (initialPaid) return;

    const interval = setInterval(async () => {
      try {
        const res = await fetch(`/api/vouchers/payment-status?token=${token}`);
        if (res.ok) {
          const data = await res.json();
          if (data.ok && data.status === "paid") {
            router.refresh();
          }
        }
      } catch {
        // Ignore polling network glitches
      }
    }, 3000);

    return () => clearInterval(interval);
  }, [token, initialPaid, router]);

  return null;
}
