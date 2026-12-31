"use client";

import * as React from "react";
import { DuplicateHint } from "@/components/duplicates/duplicate-hint";
import { EmptyState, ErrorState } from "@coridawn/ui/components/patterns";
import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from "@coridawn/ui/components/ui/alert";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  Frame,
  FrameDescription,
  FrameHeader,
  FramePanel,
  FrameTitle,
} from "@coridawn/ui/components/ui/frame";
import { PackageIcon } from "@coridawn/ui/components/ui/icons";
import { AlertsToastsStudio } from "../alerts-toasts-studio";

export function WorkbenchFeedbackSection() {
  const [retryCount, setRetryCount] = React.useState(0);

  return (
    <div className="flex flex-col gap-6">
      <Frame>
        <FrameHeader>
          <FrameTitle>Alerts & Duplicate Guard Hints</FrameTitle>
          <FrameDescription>
            Semantic Alert variants and M1 DuplicateHint hard/soft match
            feedback.
          </FrameDescription>
        </FrameHeader>
        <FramePanel className="flex flex-col gap-3">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <Alert variant="info">
              <AlertTitle>GST e-Invoice threshold</AlertTitle>
              <AlertDescription>
                IRN generation is enabled for B2B invoices above ₹0.00.
              </AlertDescription>
            </Alert>
            <Alert variant="success">
              <AlertTitle>Bank feed reconciled</AlertTitle>
              <AlertDescription>
                24 HDFC Current Account entries matched to open invoices.
              </AlertDescription>
            </Alert>
            <Alert variant="warning">
              <AlertTitle>Low stock alert</AlertTitle>
              <AlertDescription>
                2 SKUs fell below reorder level across Pune & Jaipur godowns.
              </AlertDescription>
            </Alert>
            <Alert variant="error">
              <AlertTitle>GSTR-1 JSON validation failed</AlertTitle>
              <AlertDescription>
                Row 14 has a 4-digit HSN code; 6 digits required above ₹5 Cr
                turnover.
              </AlertDescription>
              <AlertAction>
                <Button size="sm" variant="secondary" tone="critical">
                  Review row
                </Button>
              </AlertAction>
            </Alert>
          </div>

          <div className="grid grid-cols-1 gap-3 pt-2 md:grid-cols-2">
            <DuplicateHint
              state={{
                hard: [
                  {
                    id: "dup-hard-1",
                    entity: "stock_item",
                    label: "Brass Diya Gift Box (Set of 4)",
                    secondaryLabel: "SKU-AR-101 · HSN 83062990",
                    field: "sku",
                    severity: "hard",
                    tier: "exact",
                    score: 1,
                    reasons: ["Exact SKU match on SKU-AR-101"],
                    href: "/items",
                  },
                ],
                soft: [],
                checking: false,
                error: null,
                acknowledged: false,
                setAcknowledged: () => {},
                acknowledgedMatchIds: [],
                canOverrideDuplicates: true,
                overrideReason: "",
                setOverrideReason: () => {},
                canSubmit: false,
                applyServerDuplicateError: () => {},
                reset: () => {},
              }}
              onUseExisting={() => {}}
            />
            <DuplicateHint
              state={{
                hard: [],
                soft: [
                  {
                    id: "dup-soft-1",
                    entity: "stock_item",
                    label: "Terracotta Chai Kulhad (120 ml)",
                    secondaryLabel: "SKU-AR-204 · HSN 69120040",
                    field: "name",
                    severity: "soft",
                    tier: "variant_similar",
                    score: 0.84,
                    reasons: [
                      "Similar name (84% match) with pack size variant",
                    ],
                    href: "/items",
                  },
                ],
                checking: false,
                error: null,
                acknowledged: false,
                setAcknowledged: () => {},
                acknowledgedMatchIds: [],
                canOverrideDuplicates: true,
                overrideReason: "",
                setOverrideReason: () => {},
                canSubmit: true,
                applyServerDuplicateError: () => {},
                reset: () => {},
              }}
              onUseExisting={() => {}}
              onFocusRename={() => {}}
            />
          </div>
        </FramePanel>
      </Frame>

      <AlertsToastsStudio />

      <Frame>
        <FrameHeader>
          <FrameTitle>EmptyState & ErrorState Recovery</FrameTitle>
          <FrameDescription>
            Standard empty/error states required for every data region.
          </FrameDescription>
        </FrameHeader>
        <FramePanel className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="rounded-lg border border-border bg-card">
            <EmptyState
              icon={PackageIcon}
              title="No stock batches recorded"
              description="Add batch numbers and expiry dates for FMCG or pharma SKUs to track FEFO dispatch."
              primaryAction={<Button variant="primary">Add first batch</Button>}
              secondaryAction={<Button variant="tertiary">Import CSV</Button>}
            />
          </div>
          <div className="rounded-lg border border-border bg-card">
            <ErrorState
              title="Could not load godown balances"
              description="The inventory snapshot timed out. Retry to fetch latest stock levels."
              details={`GET /api/items/balances -> 504 (retries: ${retryCount})`}
              onRetry={() => setRetryCount((c) => c + 1)}
            />
          </div>
        </FramePanel>
      </Frame>
    </div>
  );
}
