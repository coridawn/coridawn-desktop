"use client";

import * as React from "react";
import Link from "next/link";
import type { WorkTaskDto } from "@coridawn/contracts";
import { useCompanyHref } from "@/lib/company-urls";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import { Illustration } from "@coridawn/ui/components/ui/illustration";
import {
  ArrowRightIcon,
  CheckCircle2Icon,
  ClipboardIcon,
} from "@coridawn/ui/components/ui/icons";

export function HomeMyDayCard({
  initialTasks = [],
  canWrite = true,
}: {
  initialTasks?: WorkTaskDto[];
  canWrite?: boolean;
}) {
  const hrefFor = useCompanyHref();
  const [tasks, setTasks] = React.useState<WorkTaskDto[]>(initialTasks);

  React.useEffect(() => {
    setTasks(initialTasks);
  }, [initialTasks]);

  const handleComplete = async (task: WorkTaskDto) => {
    if (!canWrite) return;
    setTasks((prev) => prev.filter((t) => t.id !== task.id));
    await fetch(`/api/work/tasks/${task.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ version: task.version, status: "done" }),
    }).catch(() => {});
  };

  return (
    <section
      aria-label="My day tasks"
      data-testid="home-my-day-card"
      className="rounded-card bg-card p-4 shadow-container"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
        <div className="flex items-center gap-2">
          <ClipboardIcon
            aria-hidden="true"
            className="size-4 text-foreground"
          />
          <h2 className="text-sm font-semibold text-foreground">My day</h2>
          <Badge variant="secondary">{tasks.length} open</Badge>
        </div>
        <Button
          size="sm"
          variant="secondary"
          render={<Link href={hrefFor("/work")} />}
        >
          Open Work Hub
          <ArrowRightIcon aria-hidden="true" className="size-3.5" />
        </Button>
      </div>

      {tasks.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-lg bg-surface-secondary/50 px-3 py-4 text-center text-xs text-muted-foreground">
          <Illustration name="work-tasks-empty" size="sm" />
          <span>No open tasks queued for today.</span>
          <Button
            size="sm"
            variant="tertiary"
            render={<Link href={hrefFor("/work")} />}
          >
            Add or sync tasks
          </Button>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          {tasks.slice(0, 4).map((task) => (
            <div
              key={task.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-surface-secondary/50 px-3 py-2"
            >
              <div className="flex min-w-0 flex-1 items-center gap-2">
                <Link
                  href={hrefFor("/work")}
                  className="truncate text-sm font-medium text-foreground hover:underline"
                >
                  {task.title}
                </Link>
                {task.dueDate && (
                  <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                    {task.dueDate}
                  </span>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                {task.sourceRef?.route && (
                  <Button
                    size="sm"
                    variant="tertiary"
                    render={<Link href={hrefFor(task.sourceRef.route)} />}
                  >
                    Open
                  </Button>
                )}
                {canWrite && (
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => void handleComplete(task)}
                  >
                    <CheckCircle2Icon aria-hidden="true" className="size-3.5" />
                    Done
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
