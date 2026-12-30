"use client";

import * as React from "react";
import Link from "next/link";
import type {
  WorkTaskCommentDto,
  WorkTaskDto,
  WorkTaskEventDto,
  WorkTaskPriority,
  WorkTaskStatus,
} from "@coridawn/contracts";
import { useCompanyHref } from "@/lib/company-urls";
import { Badge } from "@coridawn/ui/components/reui/badge";
import {
  Alert,
  AlertAction,
  AlertDescription,
} from "@coridawn/ui/components/ui/alert";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  ArrowRightIcon,
  CalendarIcon,
  MessageSquareIcon,
  TrashIcon,
} from "@coridawn/ui/components/ui/icons";
import { DateField } from "@coridawn/ui/components/ui/date-field";
import { Input } from "@coridawn/ui/components/ui/input";
import { Label } from "@coridawn/ui/components/ui/label";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@coridawn/ui/components/ui/select";
import {
  StatusPillPicker,
  type StatusPillOption,
} from "@coridawn/ui/components/ui/status-pill-picker";
import {
  Sheet,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetPanel,
  SheetPopup,
  SheetTitle,
} from "@coridawn/ui/components/ui/sheet";
import { Skeleton } from "@coridawn/ui/components/ui/skeleton";
import { Textarea } from "@coridawn/ui/components/ui/textarea";

const STATUS_ITEMS: Array<StatusPillOption<WorkTaskStatus>> = [
  { value: "todo", label: "To do", variant: "secondary" },
  { value: "doing", label: "In progress", variant: "warning-light" },
  { value: "review", label: "In review", variant: "info-light" },
  { value: "done", label: "Done", variant: "success-light" },
];

const PRIORITY_ITEMS: Array<StatusPillOption<WorkTaskPriority>> = [
  { value: "low", label: "Low", variant: "secondary" },
  { value: "medium", label: "Medium", variant: "info-light" },
  { value: "high", label: "High", variant: "warning-light" },
  { value: "urgent", label: "Urgent", variant: "destructive-light" },
];

export interface WorkPeekPanelProps {
  task: WorkTaskDto | null;
  members: Array<{ userId: string; name: string; role: string }>;
  canWrite: boolean;
  canManageAll: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onUpdateTask: (
    taskId: string,
    patch: {
      version: number;
      title?: string;
      description?: string;
      status?: WorkTaskStatus;
      priority?: WorkTaskPriority;
      assigneeId?: string | null;
      dueDate?: string | null;
    },
  ) => Promise<void>;
  onDeleteTask: (taskId: string, version: number) => Promise<void>;
  refreshNonce: number;
}

export function WorkPeekPanel({
  task,
  members,
  canWrite,
  canManageAll,
  open,
  onOpenChange,
  onUpdateTask,
  onDeleteTask,
  refreshNonce,
}: WorkPeekPanelProps) {
  const hrefFor = useCompanyHref();
  const [loading, setLoading] = React.useState(false);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [comments, setComments] = React.useState<WorkTaskCommentDto[]>([]);
  const [events, setEvents] = React.useState<WorkTaskEventDto[]>([]);
  const [draftTitle, setDraftTitle] = React.useState("");
  const [draftDescription, setDraftDescription] = React.useState("");
  const [commentBody, setCommentBody] = React.useState("");
  const [submittingComment, setSubmittingComment] = React.useState(false);
  const [confirmDelete, setConfirmDelete] = React.useState(false);

  React.useEffect(() => {
    setDraftTitle(task?.title ?? "");
    setDraftDescription(task?.description ?? "");
    setConfirmDelete(false);
  }, [task?.id, task?.title, task?.description]);

  const loadDetail = React.useCallback(async () => {
    if (!task?.id || !open) return;
    setLoading(true);
    setLoadError(null);
    try {
      const res = await fetch(`/api/work/tasks/${task.id}`, {
        cache: "no-store",
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error ?? "Failed to load task details");
      }
      const data = (await res.json()) as {
        comments: WorkTaskCommentDto[];
        events: WorkTaskEventDto[];
      };
      setComments(data.comments);
      setEvents(data.events);
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : "Unable to load task activity",
      );
    } finally {
      setLoading(false);
    }
  }, [task?.id, open]);

  React.useEffect(() => {
    void loadDetail();
  }, [loadDetail, refreshNonce]);

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!task || !commentBody.trim() || !canWrite) return;
    setSubmittingComment(true);
    try {
      const res = await fetch(`/api/work/tasks/${task.id}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body: commentBody.trim() }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error ?? "Failed to post comment");
      }
      setCommentBody("");
      await loadDetail();
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : "Unable to save comment",
      );
    } finally {
      setSubmittingComment(false);
    }
  };

  if (!task) return null;

  const assigneeItems = [
    { value: "__unassigned__", label: "Unassigned" },
    ...members.map((m) => ({ value: m.userId, label: m.name })),
  ];

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetPopup side="right" className="max-w-lg">
        <SheetHeader className="gap-2 pb-4 border-b border-grid-border">
          <div className="flex flex-wrap items-center gap-2 pr-8">
            <Badge
              variant={task.source === "auto" ? "info-light" : "secondary"}
            >
              {task.source === "auto" ? "Auto-signal" : "Manual"}
            </Badge>
            <Badge variant="outline">v{task.version}</Badge>
          </div>
          <SheetTitle className="sr-only">{task.title}</SheetTitle>
          <Input
            id="peek-task-title"
            aria-label="Task title"
            value={draftTitle}
            disabled={!canWrite}
            onChange={(e) => setDraftTitle(e.target.value)}
            onBlur={() => {
              const trimmed = draftTitle.trim();
              if (trimmed && trimmed !== task.title && canWrite) {
                void onUpdateTask(task.id, {
                  version: task.version,
                  title: trimmed,
                });
              }
            }}
            className="border-transparent bg-transparent px-1 text-lg font-semibold tracking-tight text-foreground shadow-none hover:bg-surface-hover focus-visible:border-border focus-visible:bg-card"
          />
          <SheetDescription>
            Properties, team discussion, and audit trail.
          </SheetDescription>
        </SheetHeader>

        <SheetPanel>
          <div className="flex flex-col gap-5">
            {task.sourceRef?.route && (
              <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-surface-secondary px-3 py-2.5">
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="text-xs font-medium text-foreground">
                    Linked workspace record
                  </span>
                  <span className="truncate text-xs text-muted-foreground">
                    {task.sourceRef.entityType} ·{" "}
                    {task.sourceRef.signalType.replace(/_/g, " ")}
                  </span>
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  shape="control"
                  render={<Link href={hrefFor(task.sourceRef.route)} />}
                >
                  Open
                  <ArrowRightIcon aria-hidden="true" className="size-3.5" />
                </Button>
              </div>
            )}

            <div className="flex flex-col gap-4">
              <div className="grid grid-cols-1 gap-3 rounded-xl bg-surface-secondary/60 p-3 sm:grid-cols-3">
                <div className="flex flex-col gap-1.5">
                  <Label
                    htmlFor="peek-task-status"
                    className="text-xs text-muted-foreground"
                  >
                    Status
                  </Label>
                  <StatusPillPicker
                    id="peek-task-status"
                    value={task.status}
                    options={STATUS_ITEMS}
                    disabled={!canWrite}
                    aria-label="Task status"
                    className="w-full"
                    onValueChange={(v) => {
                      if (v !== task.status) {
                        void onUpdateTask(task.id, {
                          version: task.version,
                          status: v,
                        });
                      }
                    }}
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <Label
                    htmlFor="peek-task-priority"
                    className="text-xs text-muted-foreground"
                  >
                    Priority
                  </Label>
                  <StatusPillPicker
                    id="peek-task-priority"
                    value={task.priority}
                    options={PRIORITY_ITEMS}
                    disabled={!canWrite}
                    aria-label="Task priority"
                    className="w-full"
                    onValueChange={(v) => {
                      if (v !== task.priority) {
                        void onUpdateTask(task.id, {
                          version: task.version,
                          priority: v,
                        });
                      }
                    }}
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <Label
                    htmlFor="peek-task-assignee"
                    className="text-xs text-muted-foreground"
                  >
                    Owner
                  </Label>
                  <Select
                    items={assigneeItems}
                    value={task.assigneeId ?? "__unassigned__"}
                    disabled={!canWrite || !canManageAll}
                    onValueChange={(v) => {
                      const nextId =
                        !v || v === "__unassigned__" ? null : String(v);
                      if (nextId !== task.assigneeId) {
                        void onUpdateTask(task.id, {
                          version: task.version,
                          assigneeId: nextId,
                        });
                      }
                    }}
                  >
                    <SelectTrigger id="peek-task-assignee" size="sm">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectPopup>
                      {assigneeItems.map((item) => (
                        <SelectItem key={item.value} value={item.value}>
                          {item.label}
                        </SelectItem>
                      ))}
                    </SelectPopup>
                  </Select>
                </div>
              </div>

              <div className="flex flex-col gap-1.5 sm:max-w-56">
                <Label
                  htmlFor="peek-task-due"
                  className="text-xs text-muted-foreground"
                >
                  <span className="inline-flex items-center gap-1">
                    <CalendarIcon aria-hidden="true" className="size-3.5" />
                    Due date
                  </span>
                </Label>
                <DateField
                  id="peek-task-due"
                  disabled={!canWrite}
                  value={task.dueDate ?? ""}
                  onChange={(val) => {
                    const next = val.trim() || null;
                    if (next !== task.dueDate) {
                      void onUpdateTask(task.id, {
                        version: task.version,
                        dueDate: next,
                      });
                    }
                  }}
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="peek-task-description">Notes</Label>
                <Textarea
                  id="peek-task-description"
                  rows={3}
                  disabled={!canWrite}
                  value={draftDescription}
                  placeholder="Add context, invoice numbers, or next steps…"
                  onChange={(e) => setDraftDescription(e.target.value)}
                  onBlur={() => {
                    if (draftDescription !== task.description && canWrite) {
                      void onUpdateTask(task.id, {
                        version: task.version,
                        description: draftDescription,
                      });
                    }
                  }}
                />
              </div>
            </div>

            {loadError && (
              <Alert variant="error">
                <AlertDescription className="text-xs">
                  {loadError}
                </AlertDescription>
                <AlertAction>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => void loadDetail()}
                  >
                    Retry
                  </Button>
                </AlertAction>
              </Alert>
            )}

            <div className="flex flex-col gap-3 border-t border-border pt-4">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                <MessageSquareIcon aria-hidden="true" className="size-3.5" />
                <span>Comments ({comments.length})</span>
              </div>

              {loading ? (
                <div className="flex flex-col gap-2">
                  <Skeleton className="h-10 w-full" />
                  <Skeleton className="h-10 w-3/4" />
                </div>
              ) : comments.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No comments yet. Leave a note for the team.
                </p>
              ) : (
                <div className="flex flex-col gap-2">
                  {comments.map((c) => (
                    <div
                      key={c.id}
                      className="rounded-lg border border-border bg-surface-secondary px-3 py-2 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2 text-muted-foreground">
                        <span className="font-medium text-foreground">
                          {c.authorName}
                        </span>
                        <span>
                          {new Date(c.createdAt).toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </span>
                      </div>
                      <p className="mt-1 text-foreground">{c.body}</p>
                    </div>
                  ))}
                </div>
              )}

              {canWrite && (
                <form
                  onSubmit={(e) => void handleAddComment(e)}
                  className="flex gap-2"
                >
                  <Input
                    aria-label="Add comment"
                    value={commentBody}
                    onChange={(e) => setCommentBody(e.target.value)}
                    placeholder="Write a comment…"
                  />
                  <Button
                    type="submit"
                    size="sm"
                    variant="secondary"
                    loading={submittingComment}
                    disabled={!commentBody.trim()}
                  >
                    Post
                  </Button>
                </form>
              )}
            </div>

            <div className="flex flex-col gap-2 border-t border-border pt-4">
              <span className="text-xs font-semibold text-foreground">
                Activity
              </span>
              {loading ? (
                <Skeleton className="h-8 w-full" />
              ) : events.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No events recorded.
                </p>
              ) : (
                <div className="flex flex-col gap-1.5">
                  {events.slice(0, 10).map((ev) => (
                    <div
                      key={ev.id}
                      className="flex items-center justify-between gap-2 text-xs text-muted-foreground"
                    >
                      <span className="truncate">
                        <strong className="font-medium text-foreground">
                          {ev.actorName}
                        </strong>{" "}
                        · {ev.eventType.replace(/_/g, " ")}
                      </span>
                      <span className="shrink-0 tabular-nums">
                        {new Date(ev.createdAt).toLocaleTimeString([], {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </SheetPanel>

        <SheetFooter>
          {canWrite &&
            (confirmDelete ? (
              <div className="flex w-full items-center justify-between gap-2">
                <span className="text-xs text-destructive">
                  Delete this task?
                </span>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => setConfirmDelete(false)}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    tone="critical"
                    variant="primary"
                    onClick={() => void onDeleteTask(task.id, task.version)}
                  >
                    Confirm delete
                  </Button>
                </div>
              </div>
            ) : (
              <Button
                type="button"
                size="sm"
                variant="tertiary"
                tone="critical"
                onClick={() => setConfirmDelete(true)}
              >
                <TrashIcon aria-hidden="true" className="size-3.5" />
                Delete task
              </Button>
            ))}
        </SheetFooter>
      </SheetPopup>
    </Sheet>
  );
}
