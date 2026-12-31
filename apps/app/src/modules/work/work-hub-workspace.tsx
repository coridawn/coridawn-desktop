"use client";

import * as React from "react";
import Link from "next/link";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCorners,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { CSS } from "@dnd-kit/utilities";
import { getMessages, isLocale } from "@coridawn/i18n";
import type {
  TaskRoutingRuleDto,
  WorkMemberSummaryDto,
  WorkRoutableRole,
  WorkTaskDto,
  WorkTaskPriority,
  WorkTaskStatus,
  WorkViewMode,
} from "@coridawn/contracts";
import { useCompanyHref } from "@/lib/company-urls";
import { SceneHeader } from "@/components/shell/scene-header";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Illustration } from "@coridawn/ui/components/ui/illustration";
import {
  Alert,
  AlertAction,
  AlertDescription,
} from "@coridawn/ui/components/ui/alert";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  CalendarIcon,
  CheckCircle2Icon,
  ClipboardIcon,
  GripVerticalIcon,
  MessageSquareIcon,
  PlusIcon,
  RefreshCwIcon,
  SearchIcon,
} from "@coridawn/ui/components/ui/icons";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@coridawn/ui/components/ui/empty";
import { Input } from "@coridawn/ui/components/ui/input";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@coridawn/ui/components/ui/select";
import { Skeleton } from "@coridawn/ui/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@coridawn/ui/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@coridawn/ui/components/ui/tabs";
import { cn } from "@coridawn/ui/lib/utils";
import { WorkPeekPanel } from "./work-peek-panel";
import { BusinessScoreCard } from "./business-score-card";
import { subscribeWorkRealtime } from "./work-realtime-client";

const COLUMNS: Array<{
  status: WorkTaskStatus;
  label: string;
  dotClass: string;
}> = [
  { status: "todo", label: "To do", dotClass: "bg-muted-foreground/60" },
  { status: "doing", label: "In progress", dotClass: "bg-warning" },
  { status: "review", label: "In review", dotClass: "bg-info" },
  { status: "done", label: "Done", dotClass: "bg-success" },
];

const PRIORITY_BADGE: Record<
  WorkTaskPriority,
  {
    label: string;
    variant: "destructive-light" | "warning-light" | "info-light" | "secondary";
  }
> = {
  urgent: { label: "Urgent", variant: "destructive-light" },
  high: { label: "High", variant: "warning-light" },
  medium: { label: "Medium", variant: "info-light" },
  low: { label: "Low", variant: "secondary" },
};

const NEXT_STATUS: Record<WorkTaskStatus, WorkTaskStatus> = {
  todo: "doing",
  doing: "review",
  review: "done",
  done: "todo",
};

function todayIstClient(): string {
  const istMs = Date.now() + 330 * 60 * 1000;
  return new Date(istMs).toISOString().slice(0, 10);
}

interface WorkspacePayload {
  tasks: WorkTaskDto[];
  members: Array<{ userId: string; name: string; role: string }>;
  routingRules: TaskRoutingRuleDto[];
  viewPref: {
    activeView: WorkViewMode;
    filters: Record<string, unknown>;
  };
  maxSeq: number;
  canManageAll: boolean;
  canWrite: boolean;
}

function KanbanTaskCard({
  task,
  canWrite,
  onSelect,
  onQuickAdvance,
}: {
  task: WorkTaskDto;
  canWrite: boolean;
  onSelect: (task: WorkTaskDto) => void;
  onQuickAdvance: (task: WorkTaskDto, nextStatus: WorkTaskStatus) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, isDragging } =
    useDraggable({
      id: task.id,
      disabled: !canWrite,
      data: { task },
    });

  const style: React.CSSProperties = transform
    ? {
        transform: CSS.Translate.toString(transform),
      }
    : {};

  const pBadge = PRIORITY_BADGE[task.priority];

  return (
    <div
      ref={setNodeRef}
      style={style}
      data-testid={`work-card-${task.id}`}
      className={cn(
        "flex flex-col gap-2 rounded-xl bg-card p-3 shadow-100 transition-[box-shadow,opacity,transform] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] hover:shadow-200 motion-reduce:transition-none",
        isDragging && "opacity-45",
      )}
    >
      <div className="flex min-w-0 items-start justify-between gap-2">
        <Button
          type="button"
          variant="tertiary"
          size="sm"
          onClick={() => onSelect(task)}
          className="h-auto min-w-0 flex-1 justify-start rounded-md px-0 py-0 text-left text-sm font-medium text-foreground hover:bg-transparent hover:underline"
        >
          <span className="block w-full whitespace-normal text-left leading-snug">
            {task.title}
          </span>
        </Button>
        {canWrite && (
          <Button
            type="button"
            variant="tertiary"
            size="icon"
            aria-label={`Drag task ${task.title}`}
            className="size-6 shrink-0 cursor-grab rounded-sm text-muted-foreground hover:bg-surface-secondary active:cursor-grabbing"
            {...listeners}
            {...attributes}
          >
            <GripVerticalIcon aria-hidden="true" className="size-3.5" />
          </Button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <Badge variant={pBadge.variant}>{pBadge.label}</Badge>
        {task.source === "auto" && <Badge variant="outline">Auto</Badge>}
        {task.dueDate && (
          <span className="inline-flex items-center gap-1 text-xs text-muted-foreground tabular-nums">
            <CalendarIcon aria-hidden="true" className="size-3" />
            {task.dueDate}
          </span>
        )}
      </div>

      <div className="flex items-center justify-between gap-2 pt-1 text-xs text-muted-foreground">
        <span className="truncate">
          {task.assigneeName ?? task.assigneeRole ?? "Unassigned"}
        </span>
        <div className="flex items-center gap-1.5">
          {task.commentCount > 0 && (
            <span className="inline-flex items-center gap-1 tabular-nums">
              <MessageSquareIcon aria-hidden="true" className="size-3" />
              {task.commentCount}
            </span>
          )}
          {canWrite && (
            <Button
              type="button"
              size="sm"
              variant="tertiary"
              aria-label={`Advance status for ${task.title}`}
              onClick={() => onQuickAdvance(task, NEXT_STATUS[task.status])}
            >
              {task.status === "done" ? "Reopen" : "Move →"}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

function KanbanColumn({
  status,
  label,
  tasks,
  canWrite,
  onSelect,
  onQuickAdvance,
}: {
  status: WorkTaskStatus;
  label: string;
  tasks: WorkTaskDto[];
  canWrite: boolean;
  onSelect: (task: WorkTaskDto) => void;
  onQuickAdvance: (task: WorkTaskDto, nextStatus: WorkTaskStatus) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: `col:${status}` });

  const colDef = COLUMNS.find((c) => c.status === status);
  return (
    <div
      ref={setNodeRef}
      data-testid={`work-col-${status}`}
      className={cn(
        "flex min-w-0 flex-col gap-3 rounded-xl bg-surface-secondary/75 p-3 transition-colors",
        isOver && "ring-1 ring-primary bg-surface-selected/60",
      )}
    >
      <div className="flex items-center justify-between gap-2 px-0.5">
        <div className="flex min-w-0 items-center gap-2">
          <span
            aria-hidden="true"
            className={cn(
              "size-2 shrink-0 rounded-full",
              colDef?.dotClass ?? "bg-muted-foreground/60",
            )}
          />
          <span className="truncate text-sm font-semibold text-foreground">
            {label}
          </span>
        </div>
        <Badge variant="secondary">{tasks.length}</Badge>
      </div>

      <div className="flex flex-col gap-2.5">
        {tasks.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border px-3 py-5 text-center text-xs text-muted-foreground">
            Drop tasks here
          </div>
        ) : (
          tasks.map((task) => (
            <KanbanTaskCard
              key={task.id}
              task={task}
              canWrite={canWrite}
              onSelect={onSelect}
              onQuickAdvance={onQuickAdvance}
            />
          ))
        )}
      </div>
    </div>
  );
}

export function WorkHubWorkspace({
  currentUserId,
  initialWorkspace,
}: {
  currentUserId: string;
  initialWorkspace: WorkspacePayload;
}) {
  const locale =
    typeof document !== "undefined" && isLocale(document.documentElement.lang)
      ? document.documentElement.lang
      : "en";
  const m = getMessages(locale);
  const hrefFor = useCompanyHref();

  const [workspace, setWorkspace] =
    React.useState<WorkspacePayload>(initialWorkspace);
  const [activeView, setActiveView] = React.useState<WorkViewMode>(() => {
    if (
      typeof window !== "undefined" &&
      window.innerWidth < 640 &&
      initialWorkspace.viewPref.activeView === "board"
    ) {
      return "list";
    }
    return initialWorkspace.viewPref.activeView;
  });

  const [search, setSearch] = React.useState("");
  const [assigneeFilter, setAssigneeFilter] = React.useState<string>("all");
  const [priorityFilter, setPriorityFilter] = React.useState<string>("all");
  const [sourceFilter, setSourceFilter] = React.useState<string>("all");
  const [dueFilter, setDueFilter] = React.useState<string>("all");

  const [quickTitle, setQuickTitle] = React.useState("");
  const [quickPriority, setQuickPriority] =
    React.useState<WorkTaskPriority>("medium");
  const [quickAssignee, setQuickAssignee] = React.useState<string>("__auto__");
  const [creating, setCreating] = React.useState(false);

  const [syncing, setSyncing] = React.useState(false);
  const [liveConnected, setLiveConnected] = React.useState(false);
  const [conflictBanner, setConflictBanner] = React.useState<string | null>(
    null,
  );
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [loadingTeam, setLoadingTeam] = React.useState(false);
  const [teamSummary, setTeamSummary] = React.useState<WorkMemberSummaryDto[]>(
    [],
  );

  const [peekTaskId, setPeekTaskId] = React.useState<string | null>(null);
  const [peekRefreshNonce, setPeekRefreshNonce] = React.useState(0);
  const [draggingTask, setDraggingTask] = React.useState<WorkTaskDto | null>(
    null,
  );

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor),
  );

  const fetchLatestWorkspace = React.useCallback(async () => {
    try {
      const res = await fetch("/api/work/tasks", { cache: "no-store" });
      if (!res.ok) return;
      const next = (await res.json()) as WorkspacePayload;
      setWorkspace(next);
      setPeekRefreshNonce((n) => n + 1);
    } catch {
      // Transient fetch failure leaves existing list in place
    }
  }, []);

  React.useEffect(() => {
    setLiveConnected(true);
    const unsub = subscribeWorkRealtime(() => {
      void fetchLatestWorkspace();
    });
    return () => {
      setLiveConnected(false);
      unsub();
    };
  }, [fetchLatestWorkspace]);

  const loadTeamSummary = React.useCallback(async () => {
    if (!workspace.canManageAll) return;
    setLoadingTeam(true);
    try {
      const res = await fetch("/api/work/team", { cache: "no-store" });
      if (!res.ok) throw new Error("Unable to load team summary");
      const data = (await res.json()) as { members: WorkMemberSummaryDto[] };
      setTeamSummary(data.members);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to load team workload",
      );
    } finally {
      setLoadingTeam(false);
    }
  }, [workspace.canManageAll]);

  React.useEffect(() => {
    if (activeView === "team" && workspace.canManageAll) {
      void loadTeamSummary();
    }
  }, [activeView, workspace.canManageAll, loadTeamSummary]);

  const handleViewChange = (nextView: WorkViewMode) => {
    setActiveView(nextView);
    void fetch("/api/work/view-pref", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ activeView: nextView, filters: {} }),
    }).catch(() => {});
  };

  const handleQuickCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickTitle.trim() || !workspace.canWrite || creating) return;
    setCreating(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/work/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: quickTitle.trim(),
          priority: quickPriority,
          assigneeId: quickAssignee === "__auto__" ? null : quickAssignee,
          status: "todo",
        }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error ?? "Failed to create task");
      }
      setQuickTitle("");
      await fetchLatestWorkspace();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to add task");
    } finally {
      setCreating(false);
    }
  };

  const handleUpdateTask = async (
    taskId: string,
    patch: {
      version: number;
      title?: string;
      description?: string;
      status?: WorkTaskStatus;
      priority?: WorkTaskPriority;
      assigneeId?: string | null;
      dueDate?: string | null;
      position?: number;
    },
  ) => {
    setConflictBanner(null);
    setErrorMsg(null);

    // Optimistic update for snappy Kanban & List feel
    setWorkspace((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) =>
        t.id === taskId ? { ...t, ...patch, version: t.version } : t,
      ),
    }));

    try {
      const res = await fetch(`/api/work/tasks/${taskId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        code?: string;
        task?: WorkTaskDto;
        latestTask?: WorkTaskDto;
      };
      if (res.status === 409 && data.latestTask) {
        setConflictBanner(m.workHub.conflictBanner);
        setWorkspace((prev) => ({
          ...prev,
          tasks: prev.tasks.map((t) =>
            t.id === taskId ? data.latestTask! : t,
          ),
        }));
        return;
      }
      if (!res.ok) {
        throw new Error(data.error ?? "Failed to update task");
      }
      if (data.task) {
        setWorkspace((prev) => ({
          ...prev,
          tasks: prev.tasks.map((t) => (t.id === taskId ? data.task! : t)),
        }));
      }
      if (patch.status === "done") {
        window.dispatchEvent(new CustomEvent("indisoftpro:work-score-updated"));
      }
      setPeekRefreshNonce((n) => n + 1);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Task update failed");
      await fetchLatestWorkspace();
    }
  };

  const handleDeleteTask = async (taskId: string, version: number) => {
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/work/tasks/${taskId}?version=${version}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error ?? "Unable to delete task");
      }
      setPeekTaskId(null);
      await fetchLatestWorkspace();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to delete task");
    }
  };

  const handleSyncAutoTasks = async () => {
    if (!workspace.canWrite || syncing) return;
    setSyncing(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/work/sync", { method: "POST" });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error ?? "Auto-task sync failed");
      }
      await fetchLatestWorkspace();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to sync catch-up tasks",
      );
    } finally {
      setSyncing(false);
    }
  };

  const handleRoutingRuleChange = async (
    signalType: TaskRoutingRuleDto["signalType"],
    targetRole: WorkRoutableRole,
  ) => {
    try {
      const res = await fetch("/api/work/routing-rules", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          signalType,
          targetRole,
          defaultPriority: "medium",
          enabled: true,
        }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error ?? "Failed to update routing rule");
      }
      await fetchLatestWorkspace();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to save routing rule",
      );
    }
  };

  const handleDragStart = (event: DragStartEvent) => {
    const t = workspace.tasks.find(
      (item) => item.id === String(event.active.id),
    );
    setDraggingTask(t ?? null);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    setDraggingTask(null);
    const { active, over } = event;
    if (!over) return;
    const taskId = String(active.id);
    const task = workspace.tasks.find((t) => t.id === taskId);
    if (!task) return;

    const overId = String(over.id);
    let targetStatus: WorkTaskStatus = task.status;
    if (overId.startsWith("col:")) {
      targetStatus = overId.slice(4) as WorkTaskStatus;
    } else {
      const targetTask = workspace.tasks.find((t) => t.id === overId);
      if (targetTask) targetStatus = targetTask.status;
    }

    if (targetStatus !== task.status) {
      void handleUpdateTask(task.id, {
        version: task.version,
        status: targetStatus,
      });
    }
  };

  const todayIst = todayIstClient();
  const filteredTasks = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return workspace.tasks.filter((t) => {
      if (activeView === "my_day") {
        if (t.status === "done") return false;
        const isMine =
          t.assigneeId === currentUserId || t.createdBy === currentUserId;
        const isDueSoon = Boolean(t.dueDate && t.dueDate <= todayIst);
        if (!isMine && !isDueSoon) return false;
      }
      if (
        q &&
        !t.title.toLowerCase().includes(q) &&
        !t.description.toLowerCase().includes(q)
      ) {
        return false;
      }
      if (assigneeFilter !== "all" && t.assigneeId !== assigneeFilter) {
        return false;
      }
      if (priorityFilter !== "all" && t.priority !== priorityFilter) {
        return false;
      }
      if (sourceFilter !== "all" && t.source !== sourceFilter) {
        return false;
      }
      if (
        dueFilter === "overdue" &&
        !(t.dueDate && t.dueDate < todayIst && t.status !== "done")
      ) {
        return false;
      }
      if (dueFilter === "today" && t.dueDate !== todayIst) {
        return false;
      }
      return true;
    });
  }, [
    workspace.tasks,
    activeView,
    currentUserId,
    todayIst,
    search,
    assigneeFilter,
    priorityFilter,
    sourceFilter,
    dueFilter,
  ]);

  const peekTask = React.useMemo(
    () => workspace.tasks.find((t) => t.id === peekTaskId) ?? null,
    [workspace.tasks, peekTaskId],
  );

  return (
    <div className="mx-auto flex w-full max-w-6xl min-w-0 flex-col gap-5 px-4 py-4 sm:px-6">
      <SceneHeader
        variant="index"
        title={m.workHub.title}
        description={m.workHub.subtitle}
        badge={
          <Badge
            data-testid="work-live-status"
            variant={liveConnected ? "success-light" : "secondary"}
          >
            {liveConnected ? "Live sync" : "Connecting"}
          </Badge>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Tabs
              value={activeView}
              onValueChange={(val) => handleViewChange(val as WorkViewMode)}
            >
              <TabsList>
                <TabsTrigger value="board">{m.workHub.boardView}</TabsTrigger>
                <TabsTrigger value="list">{m.workHub.listView}</TabsTrigger>
                <TabsTrigger value="my_day">{m.workHub.myDay}</TabsTrigger>
                {workspace.canManageAll && (
                  <TabsTrigger value="team">{m.workHub.teamView}</TabsTrigger>
                )}
              </TabsList>
            </Tabs>

            {workspace.canWrite && (
              <Button
                type="button"
                size="sm"
                variant="secondary"
                loading={syncing}
                onClick={() => void handleSyncAutoTasks()}
              >
                <RefreshCwIcon aria-hidden="true" className="size-3.5" />
                {m.workHub.syncAutoTasks}
              </Button>
            )}
          </div>
        }
      />

      {!workspace.canWrite && (
        <Alert variant="info">
          <AlertDescription className="text-xs">
            {m.workHub.readOnlyNote}
          </AlertDescription>
        </Alert>
      )}

      {conflictBanner && (
        <Alert variant="warning" data-testid="work-conflict-alert">
          <AlertDescription className="text-xs">
            {conflictBanner}
          </AlertDescription>
          <AlertAction>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => {
                setConflictBanner(null);
                void fetchLatestWorkspace();
              }}
            >
              Dismiss
            </Button>
          </AlertAction>
        </Alert>
      )}

      {errorMsg && (
        <Alert variant="error">
          <AlertDescription className="text-xs">{errorMsg}</AlertDescription>
          <AlertAction>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => void fetchLatestWorkspace()}
            >
              Retry
            </Button>
          </AlertAction>
        </Alert>
      )}

      {/* Quick Add + Filter Bar */}
      {activeView !== "team" && (
        <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-3.5">
          {workspace.canWrite && (
            <form
              onSubmit={(e) => void handleQuickCreate(e)}
              className="flex flex-wrap items-center gap-2"
            >
              <Input
                aria-label="New task title"
                placeholder={m.workHub.quickAddPlaceholder}
                value={quickTitle}
                onChange={(e) => setQuickTitle(e.target.value)}
                className="min-w-48 flex-1"
              />
              <div className="w-32 shrink-0">
                <Select
                  items={[
                    { value: "low", label: "Low" },
                    { value: "medium", label: "Medium" },
                    { value: "high", label: "High" },
                    { value: "urgent", label: "Urgent" },
                  ]}
                  value={quickPriority}
                  onValueChange={(v) => {
                    if (v) setQuickPriority(v as WorkTaskPriority);
                  }}
                >
                  <SelectTrigger aria-label="New task priority" size="sm">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectPopup>
                    <SelectItem value="low">Low</SelectItem>
                    <SelectItem value="medium">Medium</SelectItem>
                    <SelectItem value="high">High</SelectItem>
                    <SelectItem value="urgent">Urgent</SelectItem>
                  </SelectPopup>
                </Select>
              </div>
              {workspace.canManageAll && (
                <div className="w-40 shrink-0">
                  <Select
                    items={[
                      { value: "__auto__", label: "Unassigned" },
                      ...workspace.members.map((mbr) => ({
                        value: mbr.userId,
                        label: mbr.name,
                      })),
                    ]}
                    value={quickAssignee}
                    onValueChange={(v) => setQuickAssignee(v ?? "__auto__")}
                  >
                    <SelectTrigger aria-label="New task assignee" size="sm">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectPopup>
                      <SelectItem value="__auto__">Unassigned</SelectItem>
                      {workspace.members.map((mbr) => (
                        <SelectItem key={mbr.userId} value={mbr.userId}>
                          {mbr.name}
                        </SelectItem>
                      ))}
                    </SelectPopup>
                  </Select>
                </div>
              )}
              <Button
                type="submit"
                size="sm"
                variant="primary"
                loading={creating}
                disabled={!quickTitle.trim()}
              >
                <PlusIcon aria-hidden="true" className="size-3.5" />
                {m.workHub.addTask}
              </Button>
            </form>
          )}

          <div className="flex flex-wrap items-center gap-2 border-t border-border/60 pt-2.5">
            <div className="relative min-w-44 flex-1">
              <SearchIcon
                aria-hidden="true"
                className="pointer-events-none absolute start-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                aria-label="Filter tasks"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search tasks…"
                className="h-8 ps-8 text-xs"
              />
            </div>

            <div className="w-36 shrink-0">
              <Select
                items={[
                  { value: "all", label: "All assignees" },
                  ...workspace.members.map((mbr) => ({
                    value: mbr.userId,
                    label: mbr.name,
                  })),
                ]}
                value={assigneeFilter}
                onValueChange={(v) => setAssigneeFilter(v ?? "all")}
              >
                <SelectTrigger aria-label="Filter by assignee" size="sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectPopup>
                  <SelectItem value="all">All assignees</SelectItem>
                  {workspace.members.map((mbr) => (
                    <SelectItem key={mbr.userId} value={mbr.userId}>
                      {mbr.name}
                    </SelectItem>
                  ))}
                </SelectPopup>
              </Select>
            </div>

            <div className="w-32 shrink-0">
              <Select
                items={[
                  { value: "all", label: "All priorities" },
                  { value: "urgent", label: "Urgent" },
                  { value: "high", label: "High" },
                  { value: "medium", label: "Medium" },
                  { value: "low", label: "Low" },
                ]}
                value={priorityFilter}
                onValueChange={(v) => setPriorityFilter(v ?? "all")}
              >
                <SelectTrigger aria-label="Filter by priority" size="sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectPopup>
                  <SelectItem value="all">All priorities</SelectItem>
                  <SelectItem value="urgent">Urgent</SelectItem>
                  <SelectItem value="high">High</SelectItem>
                  <SelectItem value="medium">Medium</SelectItem>
                  <SelectItem value="low">Low</SelectItem>
                </SelectPopup>
              </Select>
            </div>

            <div className="w-32 shrink-0">
              <Select
                items={[
                  { value: "all", label: "All sources" },
                  { value: "auto", label: "Auto-signals" },
                  { value: "manual", label: "Manual" },
                ]}
                value={sourceFilter}
                onValueChange={(v) => setSourceFilter(v ?? "all")}
              >
                <SelectTrigger aria-label="Filter by source" size="sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectPopup>
                  <SelectItem value="all">All sources</SelectItem>
                  <SelectItem value="auto">Auto-signals</SelectItem>
                  <SelectItem value="manual">Manual</SelectItem>
                </SelectPopup>
              </Select>
            </div>

            <div className="w-32 shrink-0">
              <Select
                items={[
                  { value: "all", label: "Any due date" },
                  { value: "overdue", label: "Overdue" },
                  { value: "today", label: "Due today" },
                ]}
                value={dueFilter}
                onValueChange={(v) => setDueFilter(v ?? "all")}
              >
                <SelectTrigger aria-label="Filter by due date" size="sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectPopup>
                  <SelectItem value="all">Any due date</SelectItem>
                  <SelectItem value="overdue">Overdue</SelectItem>
                  <SelectItem value="today">Due today</SelectItem>
                </SelectPopup>
              </Select>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      {activeView === "board" ? (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCorners}
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
        >
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
            {COLUMNS.map((col) => (
              <KanbanColumn
                key={col.status}
                status={col.status}
                label={col.label}
                tasks={filteredTasks.filter((t) => t.status === col.status)}
                canWrite={workspace.canWrite}
                onSelect={(task) => setPeekTaskId(task.id)}
                onQuickAdvance={(task, nextStatus) =>
                  void handleUpdateTask(task.id, {
                    version: task.version,
                    status: nextStatus,
                  })
                }
              />
            ))}
          </div>
          <DragOverlay>
            {draggingTask ? (
              <div className="w-64 rounded-lg bg-card p-3 shadow-md text-sm font-medium text-foreground">
                {draggingTask.title}
              </div>
            ) : null}
          </DragOverlay>
        </DndContext>
      ) : activeView === "team" && workspace.canManageAll ? (
        <div className="flex flex-col gap-6">
          <div className="rounded-xl border border-border bg-card p-4">
            <div className="flex items-center justify-between gap-2 pb-3">
              <div>
                <h2 className="text-sm font-semibold text-foreground">
                  Team workload (counts only)
                </h2>
                <p className="text-xs text-muted-foreground">
                  Open, overdue, and completed counts per teammate. Zero
                  financial amounts exposed.
                </p>
              </div>
            </div>
            {loadingTeam ? (
              <div className="flex flex-col gap-2">
                <Skeleton className="h-9 w-full" />
                <Skeleton className="h-9 w-full" />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-11 text-left text-xs text-muted-foreground/75 tabular-nums">
                        #
                      </TableHead>
                      <TableHead>Teammate</TableHead>
                      <TableHead>Role</TableHead>
                      <TableHead className="text-right">Open</TableHead>
                      <TableHead className="text-right">Overdue</TableHead>
                      <TableHead className="text-right">Done today</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {teamSummary.map((mbr, rowIdx) => (
                      <TableRow key={mbr.userId}>
                        <TableCell className="w-11 text-left text-xs text-muted-foreground/80 tabular-nums">
                          {rowIdx + 1}
                        </TableCell>
                        <TableCell className="font-medium">
                          {mbr.name}
                        </TableCell>
                        <TableCell className="capitalize text-muted-foreground">
                          {mbr.role}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {mbr.openCount}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {mbr.overdueCount}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {mbr.completedTodayCount}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </div>

          <div className="rounded-xl border border-border bg-card p-4">
            <h2 className="text-sm font-semibold text-foreground">
              Auto-task routing rules
            </h2>
            <p className="mb-3 text-xs text-muted-foreground">
              Choose which role automatically receives each deterministic
              Catch-Up signal.
            </p>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {workspace.routingRules.map((rule) => (
                <div
                  key={rule.signalType}
                  className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2"
                >
                  <span className="truncate text-xs font-medium text-foreground capitalize">
                    {rule.signalType.replace(/_/g, " ")}
                  </span>
                  <div className="w-36 shrink-0">
                    <Select
                      items={[
                        { value: "owner", label: "Owner" },
                        { value: "admin", label: "Admin" },
                        { value: "accountant", label: "Accountant" },
                        { value: "staff", label: "Staff" },
                      ]}
                      value={rule.targetRole}
                      onValueChange={(v) => {
                        if (v) {
                          void handleRoutingRuleChange(
                            rule.signalType,
                            v as WorkRoutableRole,
                          );
                        }
                      }}
                    >
                      <SelectTrigger size="sm">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectPopup>
                        <SelectItem value="owner">Owner</SelectItem>
                        <SelectItem value="admin">Admin</SelectItem>
                        <SelectItem value="accountant">Accountant</SelectItem>
                        <SelectItem value="staff">Staff</SelectItem>
                      </SelectPopup>
                    </Select>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : filteredTasks.length === 0 ? (
        <Empty className="rounded-xl border border-border bg-card py-12">
          <EmptyHeader>
            <Illustration
              name="work-tasks-empty"
              size="md"
              fallback={
                <EmptyMedia variant="icon">
                  <ClipboardIcon aria-hidden="true" className="size-5" />
                </EmptyMedia>
              }
            />
            <EmptyTitle>{m.workHub.noTasksTitle}</EmptyTitle>
            <EmptyDescription>{m.workHub.noTasksBody}</EmptyDescription>
          </EmptyHeader>
          {workspace.canWrite && (
            <EmptyContent>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => void handleSyncAutoTasks()}
              >
                <RefreshCwIcon aria-hidden="true" className="size-3.5" />
                {m.workHub.syncAutoTasks}
              </Button>
            </EmptyContent>
          )}
        </Empty>
      ) : (
        /* List / My Day view: clean responsive cards on 390px mobile, Table on >= sm */
        <>
          <div
            className="flex flex-col gap-2.5 sm:hidden"
            data-testid="work-mobile-list"
          >
            {filteredTasks.map((task) => {
              const pBadge = PRIORITY_BADGE[task.priority];
              return (
                <div
                  key={task.id}
                  className="flex flex-col gap-2 rounded-xl border border-border bg-card p-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <Button
                      type="button"
                      variant="tertiary"
                      size="sm"
                      onClick={() => setPeekTaskId(task.id)}
                      className="h-auto min-w-0 flex-1 justify-start whitespace-normal px-0 py-0 text-left text-sm font-medium text-foreground hover:bg-transparent hover:underline"
                    >
                      {task.title}
                    </Button>
                    <Badge variant={pBadge.variant}>{pBadge.label}</Badge>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                    <span>
                      {task.assigneeName ?? "Unassigned"} ·{" "}
                      {COLUMNS.find((c) => c.status === task.status)?.label}
                    </span>
                    {workspace.canWrite && task.status !== "done" && (
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() =>
                          void handleUpdateTask(task.id, {
                            version: task.version,
                            status: "done",
                          })
                        }
                      >
                        <CheckCircle2Icon
                          aria-hidden="true"
                          className="size-3.5"
                        />
                        Done
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div
            className="hidden overflow-hidden rounded-xl border border-border bg-card sm:block"
            data-testid="work-desktop-list"
          >
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-11 text-left text-xs text-muted-foreground/75 tabular-nums">
                    #
                  </TableHead>
                  <TableHead>Task</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Priority</TableHead>
                  <TableHead>Assignee</TableHead>
                  <TableHead>Due</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredTasks.map((task, rowIdx) => {
                  const pBadge = PRIORITY_BADGE[task.priority];
                  return (
                    <TableRow key={task.id}>
                      <TableCell className="w-11 text-left text-xs text-muted-foreground/80 tabular-nums">
                        {rowIdx + 1}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <Button
                            type="button"
                            variant="tertiary"
                            size="sm"
                            onClick={() => setPeekTaskId(task.id)}
                            className="h-auto px-0 py-0 text-left font-medium text-foreground hover:bg-transparent hover:underline"
                          >
                            {task.title}
                          </Button>
                          {task.source === "auto" && (
                            <Badge variant="outline">Auto</Badge>
                          )}
                          {task.sourceRef?.route && (
                            <Link
                              href={hrefFor(task.sourceRef.route)}
                              className="text-xs text-muted-foreground hover:underline"
                            >
                              Record
                            </Link>
                          )}
                        </div>
                      </TableCell>
                      <TableCell>
                        {COLUMNS.find((c) => c.status === task.status)?.label}
                      </TableCell>
                      <TableCell>
                        <Badge variant={pBadge.variant}>{pBadge.label}</Badge>
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {task.assigneeName ?? task.assigneeRole ?? "Unassigned"}
                      </TableCell>
                      <TableCell className="tabular-nums text-muted-foreground">
                        {task.dueDate ?? "—"}
                      </TableCell>
                      <TableCell className="text-right">
                        {workspace.canWrite && (
                          <Button
                            type="button"
                            size="sm"
                            variant="tertiary"
                            onClick={() =>
                              void handleUpdateTask(task.id, {
                                version: task.version,
                                status:
                                  task.status === "done" ? "todo" : "done",
                              })
                            }
                          >
                            {task.status === "done" ? "Reopen" : "Complete"}
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        </>
      )}

      <BusinessScoreCard />

      <WorkPeekPanel
        task={peekTask}
        members={workspace.members}
        canWrite={workspace.canWrite}
        canManageAll={workspace.canManageAll}
        open={Boolean(peekTask)}
        onOpenChange={(o) => {
          if (!o) setPeekTaskId(null);
        }}
        onUpdateTask={(id, patch) => handleUpdateTask(id, patch)}
        onDeleteTask={(id, version) => handleDeleteTask(id, version)}
        refreshNonce={peekRefreshNonce}
      />
    </div>
  );
}
