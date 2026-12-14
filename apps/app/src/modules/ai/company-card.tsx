"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import { Money } from "@coridawn/ui/components/ui/money";

export type CompanyCardData = {
  id: string;
  name: string;
  role: string;
  isDemo: boolean;
  gstin: string | null;
  sales: string;
  profit: string;
  receivable: string;
  payable: string;
};

export function CompanyCard({ company }: { company: CompanyCardData }) {
  const router = useRouter();
  const [switching, setSwitching] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const open = async () => {
    setSwitching(true);
    setError(null);
    try {
      const response = await fetch("/api/switch-company", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ companyId: company.id }),
      });
      if (!response.ok) {
        setError("This company could not be opened. Try again.");
        setSwitching(false);
        return;
      }
      router.push("/dashboard");
      router.refresh();
    } catch {
      setError("This company could not be opened. Try again.");
      setSwitching(false);
    }
  };

  return (
    <div className="rounded-lg border bg-card">
      <div className="rounded-lg border bg-card">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate font-semibold">{company.name}</p>
            <p className="text-muted-foreground text-xs">
              {company.gstin ?? "GSTIN not recorded"}
            </p>
          </div>
          <div className="flex items-center gap-1">
            {company.isDemo && (
              <Badge size="sm" variant="secondary">
                Demo
              </Badge>
            )}
            <Badge size="sm" variant="outline">
              {company.role}
            </Badge>
          </div>
        </div>
        <dl className="grid grid-cols-2 gap-2 text-sm">
          <div className="flex items-baseline justify-between gap-2">
            <dt className="text-muted-foreground text-xs">Sales</dt>
            <dd>
              <Money value={company.sales} tabular />
            </dd>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <dt className="text-muted-foreground text-xs">Profit</dt>
            <dd>
              <Money value={company.profit} tabular />
            </dd>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <dt className="text-muted-foreground text-xs">Owed to you</dt>
            <dd>
              <Money value={company.receivable} tabular />
            </dd>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <dt className="text-muted-foreground text-xs">You owe</dt>
            <dd>
              <Money value={company.payable} tabular />
            </dd>
          </div>
        </dl>
        {error && <p className="text-destructive text-xs">{error}</p>}
        <Button
          disabled={switching}
          onClick={open}
          size="sm"
          variant="secondary"
        >
          {switching ? "Opening…" : "Open this company"}
        </Button>
      </div>
    </div>
  );
}
