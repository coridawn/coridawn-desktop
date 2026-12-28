"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { getMessages, isLocale } from "@coridawn/i18n";
import type { CustomDocumentTypeRecord } from "@coridawn/services/custom-document-types";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import { FramePanel } from "@coridawn/ui/components/ui/frame";
import { toastManager } from "@coridawn/ui/components/ui/toast";
import { EmptyScene } from "@/components/patterns/empty-scene";
import { SceneHeader } from "@/components/shell/scene-header";
import {
  FileTextIcon,
  PlusIcon,
  SlidersIcon,
  TrashIcon,
} from "@coridawn/ui/components/ui/icons";

export function CustomDocsList({
  items,
  countsByDocId,
  canEdit,
}: {
  items: CustomDocumentTypeRecord[];
  countsByDocId: Record<string, number>;
  canEdit: boolean;
}) {
  const router = useRouter();
  const locale =
    typeof document !== "undefined" && isLocale(document.documentElement.lang)
      ? document.documentElement.lang
      : "en";
  const m = getMessages(locale).workhubCustomDocs;

  const [deletingId, setDeletingId] = React.useState<string | null>(null);

  const handleDelete = async (item: CustomDocumentTypeRecord) => {
    setDeletingId(item.id);
    try {
      const res = await fetch(`/api/custom-document-types/${item.id}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as {
          error?: string;
        };
        toastManager.add({
          type: "error",
          title: "Could not remove document type",
          description: body.error ?? "Please try again.",
        });
        return;
      }
      toastManager.add({
        type: "success",
        title: `Removed "${item.name}"`,
      });
      router.refresh();
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-5 p-6">
      <SceneHeader
        variant="index"
        title={m.title}
        description={m.subtitle}
        actions={
          canEdit ? (
            <Button
              size="sm"
              variant="primary"
              render={<Link href="/settings/document-types/new" />}
            >
              <PlusIcon aria-hidden="true" className="size-3.5" />
              <span className="truncate">{m.newType}</span>
            </Button>
          ) : undefined
        }
      />

      {items.length === 0 ? (
        <EmptyScene
          illustration="custom-docs-empty"
          icon={FileTextIcon}
          title="No custom document types yet"
          description="Create bespoke accounting documents like Petty Cash Vouchers, Reimbursements, or Material Issues with a 12-column form builder."
          action={canEdit ? m.newType : undefined}
          actionHref={canEdit ? "/settings/document-types/new" : undefined}
        />
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {items.map((item) => {
            const voucherCount = countsByDocId[item.id] ?? 0;
            const fieldCount = item.layoutJson.fields.filter(
              (f) => f.type !== "divider",
            ).length;
            return (
              <FramePanel
                key={item.id}
                className="flex flex-col justify-between gap-3 p-4"
              >
                <div className="flex flex-col gap-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <span className="truncate text-sm font-semibold text-foreground">
                        {item.name}
                      </span>
                      <span className="text-xs text-muted-foreground tabular-nums">
                        Prefix: {item.prefix} · Code: {item.code}
                      </span>
                    </div>
                    <Badge
                      variant={
                        item.status === "active"
                          ? "success-light"
                          : item.status === "draft"
                            ? "warning-light"
                            : "outline"
                      }
                      size="xs"
                    >
                      {item.status}
                    </Badge>
                  </div>

                  {item.description && (
                    <p className="text-xs text-muted-foreground">
                      {item.description}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    <Badge variant="outline" size="xs">
                      {item.category}
                    </Badge>
                    <Badge variant="outline" size="xs">
                      Posts as {item.baseVoucherType}
                    </Badge>
                    <Badge variant="outline" size="xs">
                      {fieldCount} field{fieldCount === 1 ? "" : "s"}
                    </Badge>
                    <Badge variant="outline" size="xs">
                      {voucherCount} posted
                    </Badge>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                  <Button
                    size="sm"
                    variant="primary"
                    render={<Link href={`/vouchers/custom/${item.code}/new`} />}
                  >
                    <PlusIcon aria-hidden="true" className="size-3.5" />
                    <span className="truncate">{m.createEntry}</span>
                  </Button>
                  {canEdit && (
                    <div className="flex items-center gap-1.5">
                      <Button
                        size="sm"
                        variant="secondary"
                        render={
                          <Link
                            href={`/settings/document-types/${item.id}/edit`}
                          />
                        }
                      >
                        <SlidersIcon aria-hidden="true" className="size-3.5" />
                        <span className="truncate">Configure</span>
                      </Button>
                      <Button
                        type="button"
                        size="icon"
                        variant="tertiary"
                        aria-label={`Delete ${item.name}`}
                        disabled={deletingId === item.id}
                        onClick={() => void handleDelete(item)}
                      >
                        <TrashIcon aria-hidden="true" className="size-3.5" />
                      </Button>
                    </div>
                  )}
                </div>
              </FramePanel>
            );
          })}
        </div>
      )}
    </main>
  );
}
