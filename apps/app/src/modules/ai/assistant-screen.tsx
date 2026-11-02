"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { AnswerEnvelope } from "@indisoftpro/ai";
import { Badge } from "@indisoftpro/ui/components/ui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  FileTextIcon,
  MessageSquareIcon,
  ArrowRightIcon,
  SparklesIcon,
  XIcon,
} from "@indisoftpro/ui/components/ui/icons";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@indisoftpro/ui/components/ui/select";
import { Spinner } from "@indisoftpro/ui/components/ui/spinner";
import { Textarea } from "@indisoftpro/ui/components/ui/textarea";
import { AnswerCard, type ToolTrace } from "./answer-card";
import { askAction } from "@/app/(shell)/assistant/actions";

export type AssistantMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  envelope: AnswerEnvelope | null;
  traces: ToolTrace[];
};

export type AssistantChat = {
  id: string;
  title: string;
  scope: "company" | "all";
};

export type AssistantHistory = {
  id: string;
  title: string;
  updatedAt: string;
};

const SUGGESTIONS = [
  "Who owes me the most?",
  "What were my sales this month?",
  "Which items are low in stock?",
  "How much did I spend this month?",
];

const SCOPE_ITEMS = [
  { value: "company", label: "This company" },
  { value: "all", label: "All my companies" },
];

function groupHistory(items: AssistantHistory[]) {
  const now = new Date();
  const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const monthAgo = new Date(dayStart);
  monthAgo.setDate(monthAgo.getDate() - 30);
  const groups: Array<{ label: string; items: AssistantHistory[] }> = [
    { label: "Today", items: [] },
    { label: "Last 30 days", items: [] },
    { label: "Older", items: [] },
  ];
  for (const item of items) {
    const when = new Date(item.updatedAt);
    const index = when >= dayStart ? 0 : when >= monthAgo ? 1 : 2;
    groups[index]!.items.push(item);
  }
  return groups.filter((group) => group.items.length > 0);
}

export function AssistantScreen({
  chat,
  messages,
  history,
  canWrite,
}: {
  chat: AssistantChat | null;
  messages: AssistantMessage[];
  history: AssistantHistory[];
  canWrite: boolean;
}) {
  const router = useRouter();
  const [question, setQuestion] = useState("");
  const [scope, setScope] = useState<"company" | "all">(
    chat?.scope ?? "company",
  );
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  const grouped = useMemo(() => groupHistory(history), [history]);

  const submit = (text: string) => {
    const clean = text.trim();
    if (!clean || pending || !canWrite) return;
    setPending(true);
    setError(null);
    startTransition(async () => {
      const result = await askAction({
        chatId: chat?.id,
        question: clean,
        scopeMode: scope,
      });
      if (!result.ok) {
        setError(result.error);
        setPending(false);
        return;
      }
      setQuestion("");
      if (chat) {
        router.refresh();
      } else {
        router.push(`/assistant/${result.chatId}`);
      }
      setPending(false);
    });
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[220px_minmax(0,1fr)]">
      <aside className="hidden flex-col gap-2 lg:flex">
        <Button render={<Link href="/assistant" />} size="sm" variant="outline">
          <MessageSquareIcon aria-hidden="true" className="size-4" />
          New conversation
        </Button>
        <Button render={<Link href="/reports/ai" />} size="sm" variant="ghost">
          <FileTextIcon aria-hidden="true" className="size-4" />
          Saved reports
        </Button>
        {grouped.map((group) => (
          <div className="mt-3 flex flex-col gap-1" key={group.label}>
            <p className="px-2 text-muted-foreground text-xs uppercase tracking-wide">
              {group.label}
            </p>
            {group.items.map((item) => (
              <Link
                className={`truncate rounded-md px-2 py-1.5 text-sm hover:bg-muted ${
                  item.id === chat?.id
                    ? "bg-muted font-medium"
                    : "text-muted-foreground"
                }`}
                href={`/assistant/${item.id}`}
                key={item.id}
              >
                {item.title}
              </Link>
            ))}
          </div>
        ))}
      </aside>

      <section className="flex min-w-0 flex-col gap-4">
        {!chat && (
          <div className="flex flex-col gap-2 rounded-lg border bg-card p-6">
            <SparklesIcon
              aria-hidden="true"
              className="size-6 text-ai"
              weight="fill"
            />
            <h2 className="font-semibold text-lg">Ask about your books</h2>
            <p className="max-w-prose text-muted-foreground text-sm">
              Every figure comes straight from your own books. I show how I read
              the question and where the numbers came from, and I only prepare
              drafts — nothing is posted until you review it.
            </p>
          </div>
        )}

        {chat && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h2 className="font-semibold text-lg">{chat.title}</h2>
              <Badge variant="outline" size="sm">
                {chat.scope === "all" ? "All my companies" : "This company"}
              </Badge>
            </div>
            <Button
              render={<Link href="/reports/ai" />}
              size="xs"
              variant="ghost"
            >
              Saved reports
            </Button>
          </div>
        )}

        {messages.map((message) =>
          message.role === "user" ? (
            <p
              className="ms-auto max-w-[85%] rounded-lg bg-primary px-3 py-2 text-primary-foreground text-sm"
              key={message.id}
            >
              {message.content}
            </p>
          ) : message.envelope ? (
            <AnswerCard
              envelope={message.envelope}
              key={message.id}
              onRetry={canWrite ? submit : undefined}
              question={previousQuestion(messages, message.id)}
              traces={message.traces}
            />
          ) : null,
        )}

        {pending && (
          <div className="flex items-center gap-2 text-muted-foreground text-sm">
            <Spinner aria-hidden="true" />
            Reading your books…
          </div>
        )}

        {error && <p className="text-destructive text-sm">{error}</p>}

        <form
          className="flex flex-col gap-2 rounded-lg border bg-card p-3"
          onSubmit={(event) => {
            event.preventDefault();
            submit(question);
          }}
        >
          <div className="flex flex-wrap items-center gap-2">
            <Select
              items={SCOPE_ITEMS}
              value={scope}
              onValueChange={(value) => setScope(value as "company" | "all")}
              disabled={Boolean(chat) || !canWrite}
            >
              <SelectTrigger className="h-7 w-44" size="sm">
                <SelectValue />
              </SelectTrigger>
              <SelectPopup>
                <SelectItem value="company">This company</SelectItem>
                <SelectItem value="all">All my companies</SelectItem>
              </SelectPopup>
            </Select>
            {!canWrite && (
              <span className="text-muted-foreground text-xs">
                View-only access cannot ask a new question.
              </span>
            )}
          </div>
          <Textarea
            aria-label="Ask about your books"
            disabled={!canWrite || pending}
            onChange={(event) => setQuestion(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                submit(question);
              }
            }}
            placeholder="Ask a question, for example: who owes me the most?"
            rows={2}
            value={question}
          />
          <div className="flex flex-wrap items-center gap-1.5">
            {!chat &&
              SUGGESTIONS.map((suggestion) => (
                <Button
                  disabled={!canWrite || pending}
                  key={suggestion}
                  onClick={() => submit(suggestion)}
                  size="xs"
                  variant="secondary"
                >
                  {suggestion}
                </Button>
              ))}
            <div className="ms-auto flex items-center gap-1.5">
              {pending && (
                <Button
                  onClick={() => setPending(false)}
                  size="sm"
                  type="button"
                  variant="ghost"
                >
                  <XIcon aria-hidden="true" className="size-3.5" />
                  Stop
                </Button>
              )}
              <Button
                disabled={!canWrite || pending || question.trim() === ""}
                size="sm"
                type="submit"
              >
                <ArrowRightIcon aria-hidden="true" className="size-4" />
                Ask
              </Button>
            </div>
          </div>
        </form>
      </section>
    </div>
  );
}

function previousQuestion(
  messages: AssistantMessage[],
  answerId: string,
): string | null {
  const index = messages.findIndex((message) => message.id === answerId);
  for (let cursor = index - 1; cursor >= 0; cursor -= 1) {
    const candidate = messages[cursor];
    if (candidate?.role === "user") return candidate.content;
  }
  return null;
}
