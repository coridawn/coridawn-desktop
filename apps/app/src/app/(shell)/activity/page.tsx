import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@coridawn/ui/components/ui/button";
import { Input } from "@coridawn/ui/components/ui/input";
import { Label } from "@coridawn/ui/components/ui/label";
import {
  ActivityIcon,
  BellIcon,
  FilterIcon,
} from "@coridawn/ui/components/ui/icons";
import { EmptyScene } from "@/components/patterns/empty-scene";
import { TenantBlocked } from "@/components/patterns/tenant-blocked";
import { SceneHeader } from "@/components/shell/scene-header";
import { resolveTenant } from "@/lib/tenant-context";
import { getActivityAction } from "../automation/actions";
import { ActivityGrid } from "./activity-grid";

export const metadata = {
  title: "Audit trail — Coridawn",
} satisfies Metadata;

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const first = (value: string | string[] | undefined) =>
  Array.isArray(value) ? value[0] : value;

export default async function ActivityPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const header = (
    <SceneHeader
      description="Every change to your books, newest first. Filter by what changed or when."
      icon={<ActivityIcon aria-hidden="true" className="size-5 text-chart-1" />}
      title="Audit trail"
      actions={
        <div className="flex items-center gap-1">
          <Button
            variant="tertiary"
            size="sm"
            render={<Link href="/notifications" />}
          >
            <BellIcon aria-hidden="true" className="size-3.5" />
            Notices
          </Button>
          <Button
            variant="tertiary"
            size="sm"
            render={<Link href="/automation" />}
          >
            Automation
          </Button>
        </div>
      }
    />
  );

  const resolution = await resolveTenant();
  if (!resolution.ok) {
    return (
      <main className="flex flex-col gap-6 px-6 py-4">
        {header}
        <TenantBlocked block={resolution.block} />
      </main>
    );
  }

  const params = await searchParams;
  const entityType = (first(params.entity) ?? "").trim();
  const action = (first(params.action) ?? "").trim();
  const fromRaw = (first(params.from) ?? "").trim();
  const toRaw = (first(params.to) ?? "").trim();
  const from = DATE.test(fromRaw) ? fromRaw : undefined;
  const to = DATE.test(toRaw) ? toRaw : undefined;

  const result = await getActivityAction({ entityType, action, from, to });
  if (!result.ok) {
    return (
      <main className="flex flex-col gap-6 px-6 py-4">
        {header}
        <EmptyScene
          description={result.error}
          icon={ActivityIcon}
          title="Activity could not be read"
        />
      </main>
    );
  }
  const rows = result.data;

  return (
    <main className="flex flex-col gap-6 px-6 py-4">
      {header}

      <form className="flex flex-wrap items-end gap-3" method="get">
        <div className="flex flex-col gap-1">
          <Label className="text-xs" htmlFor="entity">
            What changed
          </Label>
          <Input
            className="w-40"
            defaultValue={entityType}
            id="entity"
            name="entity"
            placeholder="For example voucher"
          />
        </div>
        <div className="flex flex-col gap-1">
          <Label className="text-xs" htmlFor="action">
            Action
          </Label>
          <Input
            className="w-32"
            defaultValue={action}
            id="action"
            name="action"
            placeholder="create"
          />
        </div>
        <div className="flex flex-col gap-1">
          <Label className="text-xs" htmlFor="from">
            From
          </Label>
          <Input
            className="w-40"
            defaultValue={fromRaw}
            id="from"
            name="from"
            placeholder="YYYY-MM-DD"
          />
        </div>
        <div className="flex flex-col gap-1">
          <Label className="text-xs" htmlFor="to">
            To
          </Label>
          <Input
            className="w-40"
            defaultValue={toRaw}
            id="to"
            name="to"
            placeholder="YYYY-MM-DD"
          />
        </div>
        <Button size="sm" type="submit" variant="secondary">
          <FilterIcon aria-hidden="true" className="size-3.5" />
          Apply
        </Button>
        {(entityType || action || fromRaw || toRaw) && (
          <Button
            size="sm"
            variant="tertiary"
            render={<Link href="/activity" />}
          >
            Clear
          </Button>
        )}
      </form>

      <section className="overflow-hidden rounded-lg border bg-card">
        <div className="border-b p-4">
          <h2 className="text-sm font-semibold tracking-tight text-foreground">
            Changes
            <span className="ms-2 font-normal text-muted-foreground">
              {rows.length === 0 ? "none" : `latest ${rows.length}`}
            </span>
          </h2>
        </div>
        <ActivityGrid rows={rows} />
      </section>

      <p className="text-xs text-muted-foreground">
        Showing the latest 200 changes.
      </p>
    </main>
  );
}
