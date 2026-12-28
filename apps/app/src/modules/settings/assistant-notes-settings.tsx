"use client";

import * as React from "react";
import { useState } from "react";
import type { CompanyAiNote, DerivedBusinessFact } from "@coridawn/services/ai";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import { Input } from "@coridawn/ui/components/ui/input";
import { Illustration } from "@coridawn/ui/components/ui/illustration";
import {
  EditIcon,
  PlusIcon,
  TrashIcon,
} from "@coridawn/ui/components/ui/icons";
import {
  confirmAiNoteAction,
  deleteAiNoteAction,
  updateAiNoteAction,
} from "@/app/(shell)/assistant/actions";

export function AssistantNotesSettings({
  initialNotes,
  derivedFacts,
  canWrite,
}: {
  initialNotes: CompanyAiNote[];
  derivedFacts: DerivedBusinessFact[];
  canWrite: boolean;
}) {
  const [notes, setNotes] = useState<CompanyAiNote[]>(initialNotes);
  const [newNoteText, setNewNoteText] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState("");
  const [busy, setBusy] = useState(false);

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newNoteText.trim();
    if (!cleaned || busy || !canWrite) return;
    setBusy(true);
    try {
      const res = await confirmAiNoteAction({
        text: cleaned,
        sourceMessage: "Added in Settings",
      });
      if (res.ok) {
        setNotes((prev) => [
          {
            id: res.id,
            text: cleaned,
            sourceMessage: "Added in Settings",
            confirmedBy: "You",
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          },
          ...prev,
        ]);
        setNewNoteText("");
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSaveEdit = async (noteId: string) => {
    const cleaned = editingText.trim();
    if (!cleaned || busy) return;
    setBusy(true);
    try {
      const res = await updateAiNoteAction({ noteId, text: cleaned });
      if (res.ok) {
        setNotes((prev) =>
          prev.map((n) => (n.id === noteId ? { ...n, text: cleaned } : n)),
        );
        setEditingId(null);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (noteId: string) => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await deleteAiNoteAction({ noteId });
      if (res.ok) {
        setNotes((prev) => prev.filter((n) => n.id !== noteId));
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-6" data-testid="what-the-assistant-knows">
      <section className="flex flex-col gap-4 rounded-xl border border-border bg-card p-5">
        <div className="flex flex-col gap-1">
          <h2 className="text-base font-semibold text-foreground">
            What the assistant knows
          </h2>
          <p className="text-xs text-muted-foreground">
            User-confirmed business notes and habits. The assistant retrieves
            relevant notes when answering questions for this business and never
            trains a shared model on your data.
          </p>
        </div>

        {canWrite && (
          <form onSubmit={handleAddNote} className="flex items-center gap-2">
            <Input
              aria-label="Add a business note for the assistant"
              placeholder="e.g. Our default payment terms for wholesale customers are 30 days"
              value={newNoteText}
              onChange={(e) => setNewNoteText(e.target.value)}
              className="flex-1"
            />
            <Button
              type="submit"
              size="sm"
              primaryCta
              disabled={busy || !newNoteText.trim()}
            >
              <PlusIcon />
              <span>Add note</span>
            </Button>
          </form>
        )}

        {notes.length === 0 ? (
          <div className="flex flex-col items-center gap-2 rounded-lg bg-surface-subdued px-4 py-5 text-center text-xs text-muted-foreground">
            <Illustration name="ai-memory-empty" size="sm" />
            <p className="max-w-md">
              No confirmed business notes yet. Confirm a “Remember this?”
              suggestion in the Assistant or add one above.
            </p>
          </div>
        ) : (
          <ul className="space-y-2">
            {notes.map((note) => (
              <li
                key={note.id}
                data-testid="confirmed-ai-note"
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-surface-subdued px-4 py-3"
              >
                {editingId === note.id ? (
                  <div className="flex flex-1 items-center gap-2">
                    <Input
                      value={editingText}
                      onChange={(e) => setEditingText(e.target.value)}
                      aria-label="Edit business note"
                      className="flex-1"
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="primary"
                      onClick={() => handleSaveEdit(note.id)}
                    >
                      Save
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => setEditingId(null)}
                    >
                      Cancel
                    </Button>
                  </div>
                ) : (
                  <>
                    <div className="space-y-0.5">
                      <p className="text-sm font-medium text-foreground">
                        {note.text}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Confirmed note{" "}
                        {note.sourceMessage
                          ? `· Source: ${note.sourceMessage}`
                          : ""}
                      </p>
                    </div>
                    {canWrite && (
                      <div className="flex items-center gap-1.5">
                        <Button
                          type="button"
                          size="icon"
                          variant="tertiary"
                          aria-label={`Edit note ${note.text}`}
                          onClick={() => {
                            setEditingId(note.id);
                            setEditingText(note.text);
                          }}
                        >
                          <EditIcon className="size-3.5" />
                        </Button>
                        <Button
                          type="button"
                          size="icon"
                          variant="tertiary"
                          aria-label={`Delete note ${note.text}`}
                          onClick={() => handleDelete(note.id)}
                        >
                          <TrashIcon className="size-3.5" />
                        </Button>
                      </div>
                    )}
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="flex flex-col gap-4 rounded-xl border border-border bg-card p-5">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-semibold text-foreground">
              Derived business profile
            </h2>
            <Badge size="sm" variant="outline">
              SQL-derived
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground">
            Computed directly from your posted entries and catalogue using SQL
            (never generated by model prose).
          </p>
        </div>

        {derivedFacts.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            No derived profile facts yet. Post entries to compute customer and
            item patterns.
          </p>
        ) : (
          <dl className="grid gap-3 sm:grid-cols-2">
            {derivedFacts.map((fact) => (
              <div
                key={fact.id}
                data-testid="derived-business-fact"
                className="flex flex-col gap-1 rounded-lg border border-border bg-surface-subdued p-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-xs font-semibold text-muted-foreground">
                    {fact.label}
                  </dt>
                  <Badge size="sm" variant="outline">
                    Derived
                  </Badge>
                </div>
                <dd className="text-sm font-medium text-foreground">
                  {fact.value}
                </dd>
              </div>
            ))}
          </dl>
        )}
      </section>
    </div>
  );
}
