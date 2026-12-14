"use client";

import * as React from "react";
import { usePathname } from "next/navigation";
import { isFieldDenylisted } from "@coridawn/ai";
import type {
  AssistLevel,
  PalSuggestResponse,
  PalSuggestionDto,
  UserAssistPrefDto,
} from "@coridawn/contracts";
import { getMessages, isLocale } from "@coridawn/i18n";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  CheckCircle2Icon,
  UndoIcon,
  XIcon,
} from "@coridawn/ui/components/ui/icons";
import { cn } from "@coridawn/ui/lib/utils";

const SESSION_HIDE_KEY = "indisoftpro:sidekick-pal-hidden";

function PalMarkIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <rect x="4" y="4" width="16" height="16" rx="5" />
      <path d="M9 10.5h.01" />
      <path d="M15 10.5h.01" />
      <path d="M9.5 14.5c1.5 1 3.5 1 5 0" />
    </svg>
  );
}

function resolveAssistTarget(el: EventTarget | null): {
  fieldKey: string;
  inputEl: HTMLInputElement | HTMLTextAreaElement;
  context: Record<string, string>;
} | null {
  if (!(el instanceof HTMLElement)) return null;
  const host = el.closest<HTMLElement>("[data-assist-field]");
  if (!host) return null;

  const fieldKey = host.getAttribute("data-assist-field")?.trim() ?? "";
  if (!fieldKey) return null;

  const inputEl =
    el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement
      ? el
      : host.querySelector<HTMLInputElement | HTMLTextAreaElement>(
          "input, textarea",
        );
  if (!inputEl) return null;

  const inputType =
    inputEl instanceof HTMLInputElement ? inputEl.type : "textarea";
  const fieldName = inputEl.name || inputEl.id || "";
  if (isFieldDenylisted(fieldKey, inputType, fieldName)) {
    return null;
  }

  let context: Record<string, string> = {};
  const rawCtx = host.getAttribute("data-assist-context");
  if (rawCtx) {
    try {
      const parsed = JSON.parse(rawCtx) as Record<string, unknown>;
      for (const [k, v] of Object.entries(parsed)) {
        if (typeof v === "string" && v.trim()) {
          context[k] = v.slice(0, 120);
        }
      }
    } catch {
      context = {};
    }
  }
  return { fieldKey, inputEl, context };
}

function applyNativeFieldValue(
  el: HTMLInputElement | HTMLTextAreaElement,
  nextVal: string,
): void {
  const proto =
    el instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;
  const descriptor = Object.getOwnPropertyDescriptor(proto, "value");
  if (descriptor?.set) {
    descriptor.set.call(el, nextVal);
  } else {
    el.value = nextVal;
  }
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
}

export function SidekickPal() {
  const pathname = usePathname() ?? "";
  const [localeCode, setLocaleCode] = React.useState<"en" | "hi">("en");
  React.useEffect(() => {
    const lang = document.documentElement.lang;
    if (isLocale(lang)) setLocaleCode(lang);
  }, []);
  const m = getMessages(localeCode);

  const [pref, setPref] = React.useState<UserAssistPrefDto>({
    assistLevel: "quiet",
    mutedKeys: [],
    updatedAt: null,
  });
  const [prefLoaded, setPrefLoaded] = React.useState(false);
  const [hiddenForSession, setHiddenForSession] = React.useState(false);
  const [expanded, setExpanded] = React.useState(false);
  const [hasBlockingOverlay, setHasBlockingOverlay] = React.useState(false);
  const [offsetForBottomBar, setOffsetForBottomBar] = React.useState(false);

  const [suggestion, setSuggestion] = React.useState<PalSuggestionDto | null>(
    null,
  );
  const [activeField, setActiveField] = React.useState<{
    fieldKey: string;
    inputEl: HTMLInputElement | HTMLTextAreaElement;
    context: Record<string, string>;
  } | null>(null);
  const [undoState, setUndoState] = React.useState<{
    inputEl: HTMLInputElement | HTMLTextAreaElement;
    prevValue: string;
    suggestion: PalSuggestionDto;
  } | null>(null);

  const isSettingsRoute = /(?:^|\/)settings(?:\/|$)/.test(pathname);
  const debounceRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastActiveTargetRef = React.useRef<{
    fieldKey: string;
    inputEl: HTMLInputElement | HTMLTextAreaElement;
    context: Record<string, string>;
  } | null>(null);

  // Sync sessionStorage hide flag and load persisted preferences once
  React.useEffect(() => {
    try {
      if (window.sessionStorage.getItem(SESSION_HIDE_KEY) === "1") {
        setHiddenForSession(true);
      }
    } catch {
      // Ignore storage errors
    }

    let cancelled = false;
    fetch("/api/assistant/pal", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { pref?: UserAssistPrefDto } | null) => {
        if (!cancelled && data?.pref) {
          setPref(data.pref);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setPrefLoaded(true);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  // Expose live preference update sync event when changed from Settings -> AI
  React.useEffect(() => {
    const onPrefSync = (evt: Event) => {
      const custom = evt as CustomEvent<UserAssistPrefDto>;
      if (custom.detail) {
        setPref(custom.detail);
        if (custom.detail.assistLevel !== "off") {
          setHiddenForSession(false);
          try {
            window.sessionStorage.removeItem(SESSION_HIDE_KEY);
          } catch {
            // Ignore
          }
        }
      }
    };
    window.addEventListener("indisoftpro:pal-pref-updated", onPrefSync);
    return () => {
      window.removeEventListener("indisoftpro:pal-pref-updated", onPrefSync);
    };
  }, []);

  // Avoid open dialogs/menus and bottom-anchored save bars
  React.useEffect(() => {
    const inspectOverlay = () => {
      const modalOrMenu = document.querySelector(
        '[role="dialog"], [role="menu"], [data-slot="dialog-popup"], [data-slot="sheet-popup"], [data-slot="select-popup"]',
      );
      setHasBlockingOverlay(Boolean(modalOrMenu));

      const saveBar = document.querySelector<HTMLElement>(
        '[data-slot="contextual-save-bar"]',
      );
      if (saveBar) {
        const rect = saveBar.getBoundingClientRect();
        setOffsetForBottomBar(rect.bottom > window.innerHeight - 110);
      } else {
        setOffsetForBottomBar(false);
      }
    };

    inspectOverlay();
    const obs = new MutationObserver(inspectOverlay);
    obs.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
    });
    window.addEventListener("resize", inspectOverlay);
    return () => {
      obs.disconnect();
      window.removeEventListener("resize", inspectOverlay);
    };
  }, [pathname]);

  const requestSuggestion = React.useCallback(
    async (
      target: {
        fieldKey: string;
        inputEl: HTMLInputElement | HTMLTextAreaElement;
        context: Record<string, string>;
      },
      explicit: boolean,
    ) => {
      if (pref.assistLevel === "off") return;
      if (pref.mutedKeys.includes(target.fieldKey)) return;

      const inputType =
        target.inputEl instanceof HTMLInputElement
          ? target.inputEl.type
          : "textarea";
      const fieldName = target.inputEl.name || target.inputEl.id || "";
      if (isFieldDenylisted(target.fieldKey, inputType, fieldName)) {
        setSuggestion(null);
        return;
      }

      try {
        const res = await fetch("/api/assistant/pal", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "suggest",
            fieldKey: target.fieldKey,
            value: target.inputEl.value ?? "",
            inputType,
            fieldName,
            explicit,
            context: target.context,
          }),
        });
        if (!res.ok) return;
        const data = (await res.json()) as PalSuggestResponse;
        if (data.blocked || data.muted || !data.suggestion) {
          if (explicit) setSuggestion(null);
          return;
        }
        setActiveField(target);
        setSuggestion(data.suggestion);
        setUndoState(null);
        if (explicit || pref.assistLevel === "helpful") {
          setExpanded(true);
        }
      } catch {
        // Silent degradation
      }
    },
    [pref.assistLevel, pref.mutedKeys],
  );

  // Listen to focus and debounced typing on [data-assist-field]
  React.useEffect(() => {
    if (
      !prefLoaded ||
      pref.assistLevel === "off" ||
      hiddenForSession ||
      isSettingsRoute
    ) {
      return;
    }

    const scheduleCheck = (target: EventTarget | null, explicit: boolean) => {
      if (target instanceof HTMLInputElement && target.type === "password") {
        setSuggestion(null);
        setExpanded(false);
        return;
      }
      const resolved = resolveAssistTarget(target);
      if (!resolved) {
        return;
      }
      lastActiveTargetRef.current = resolved;
      setActiveField(resolved);

      if (debounceRef.current) clearTimeout(debounceRef.current);
      debounceRef.current = setTimeout(() => {
        void requestSuggestion(resolved, explicit);
      }, 250);
    };

    const onFocusIn = (e: FocusEvent) => scheduleCheck(e.target, false);
    const onInput = (e: Event) => scheduleCheck(e.target, false);

    document.addEventListener("focusin", onFocusIn, true);
    document.addEventListener("input", onInput, true);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
      document.removeEventListener("focusin", onFocusIn, true);
      document.removeEventListener("input", onInput, true);
    };
  }, [
    prefLoaded,
    pref.assistLevel,
    hiddenForSession,
    isSettingsRoute,
    requestSuggestion,
  ]);

  const sendOutcome = async (
    s: PalSuggestionDto,
    outcome: "accepted" | "dismissed" | "muted" | "undone",
  ) => {
    await fetch("/api/assistant/pal", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "outcome",
        fieldKey: s.fieldKey,
        inputHash: s.inputHash,
        mode: s.mode,
        outcome,
        tokensUsed: s.tokensUsed,
        latencyMs: s.latencyMs,
      }),
    }).catch(() => {});
  };

  const updatePref = async (patch: {
    assistLevel?: AssistLevel;
    muteKey?: string;
    resetMuted?: boolean;
  }) => {
    try {
      const res = await fetch("/api/assistant/pal", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      if (res.ok) {
        const data = (await res.json()) as { pref?: UserAssistPrefDto };
        if (data.pref) setPref(data.pref);
      }
    } catch {
      // Ignore
    }
  };

  if (
    !prefLoaded ||
    pref.assistLevel === "off" ||
    hiddenForSession ||
    isSettingsRoute ||
    hasBlockingOverlay
  ) {
    return null;
  }

  const handleUseSuggestion = async () => {
    if (!suggestion || !activeField || suggestion.suggestedValue === null) {
      return;
    }
    const prevValue = activeField.inputEl.value;
    applyNativeFieldValue(activeField.inputEl, suggestion.suggestedValue);
    setUndoState({
      inputEl: activeField.inputEl,
      prevValue,
      suggestion,
    });
    setSuggestion(null);
    await sendOutcome(suggestion, "accepted");
  };

  const handleUndo = async () => {
    if (!undoState) return;
    applyNativeFieldValue(undoState.inputEl, undoState.prevValue);
    const undone = undoState.suggestion;
    setUndoState(null);
    await sendOutcome(undone, "undone");
  };

  const handleNotNow = async () => {
    if (suggestion) {
      await sendOutcome(suggestion, "dismissed");
    }
    setSuggestion(null);
    setExpanded(false);
  };

  const handleMuteField = async () => {
    const key = suggestion?.fieldKey ?? activeField?.fieldKey;
    if (!key) return;
    await updatePref({ muteKey: key });
    if (suggestion) {
      await sendOutcome(suggestion, "muted");
    }
    setSuggestion(null);
    setExpanded(false);
  };

  const handleHideSession = () => {
    setHiddenForSession(true);
    setExpanded(false);
    setSuggestion(null);
    try {
      window.sessionStorage.setItem(SESSION_HIDE_KEY, "1");
    } catch {
      // Ignore
    }
  };

  const handleTurnOff = async () => {
    await updatePref({ assistLevel: "off" });
    setSuggestion(null);
    setExpanded(false);
  };

  const activeContextLabel =
    activeField?.fieldKey ?? lastActiveTargetRef.current?.fieldKey;

  return (
    <aside
      aria-label={m.sidekickPal.label}
      data-testid="sidekick-pal-root"
      className={cn(
        "fixed right-5 z-30 flex flex-col items-end gap-2 print:hidden",
        offsetForBottomBar ? "bottom-20" : "bottom-5",
      )}
    >
      {expanded && (
        <div
          data-testid="sidekick-pal-card"
          className="w-80 max-w-full rounded-xl bg-card p-3 shadow-lg transition-[opacity,transform] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
        >
          <div className="flex items-center justify-between gap-2 pb-2">
            <div className="flex items-center gap-1.5">
              <PalMarkIcon className="size-4 text-primary" />
              <span className="text-sm font-semibold text-foreground">
                {m.sidekickPal.label}
              </span>
              {suggestion && (
                <Badge
                  variant={
                    suggestion.mode === "hosted" ? "info-light" : "secondary"
                  }
                >
                  {suggestion.mode === "hosted"
                    ? m.sidekickPal.aiDraft
                    : m.sidekickPal.localHint}
                </Badge>
              )}
            </div>
            <Button
              type="button"
              size="icon"
              variant="tertiary"
              aria-label="Close Sidekick Pal"
              onClick={() => setExpanded(false)}
            >
              <XIcon aria-hidden="true" className="size-3.5" />
            </Button>
          </div>

          {undoState ? (
            <div
              data-testid="sidekick-pal-undo-banner"
              className="flex items-center justify-between gap-2 rounded-lg border border-border bg-surface-secondary p-2.5"
            >
              <span className="text-xs text-foreground">
                {m.sidekickPal.applied}
              </span>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                data-testid="pal-undo"
                onClick={() => void handleUndo()}
              >
                <UndoIcon aria-hidden="true" className="size-3.5" />
                {m.sidekickPal.undo}
              </Button>
            </div>
          ) : suggestion ? (
            <div className="flex flex-col gap-2">
              <div className="rounded-lg border border-border bg-surface-secondary/70 p-2.5">
                <p className="text-xs font-semibold text-foreground">
                  {suggestion.hintTitle}
                </p>
                <p className="pt-1 text-xs text-muted-foreground">
                  {suggestion.hintDetail}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {suggestion.suggestedValue !== null && (
                  <Button
                    type="button"
                    size="sm"
                    variant="primary"
                    data-testid="pal-use-it"
                    onClick={() => void handleUseSuggestion()}
                  >
                    <CheckCircle2Icon aria-hidden="true" className="size-3.5" />
                    {m.sidekickPal.useIt}
                  </Button>
                )}
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  data-testid="pal-dismiss"
                  onClick={() => void handleNotNow()}
                >
                  {m.sidekickPal.notNow}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="tertiary"
                  data-testid="pal-mute-field"
                  onClick={() => void handleMuteField()}
                >
                  {m.sidekickPal.dontSuggestAgain}
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              <p className="text-xs text-muted-foreground">
                {activeContextLabel
                  ? m.sidekickPal.readyOnField
                  : m.sidekickPal.idlePrompt}
              </p>
              {lastActiveTargetRef.current && (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    if (lastActiveTargetRef.current) {
                      void requestSuggestion(lastActiveTargetRef.current, true);
                    }
                  }}
                >
                  {m.sidekickPal.checkField}
                </Button>
              )}
            </div>
          )}

          <div className="mt-2 flex flex-wrap items-center justify-between gap-1.5 border-t border-border pt-2">
            <div className="flex items-center gap-1">
              {(["off", "quiet", "helpful"] as const).map((lvl) => (
                <Button
                  key={lvl}
                  type="button"
                  size="sm"
                  variant={pref.assistLevel === lvl ? "secondary" : "tertiary"}
                  onClick={() => {
                    if (lvl === "off") {
                      void handleTurnOff();
                    } else {
                      void updatePref({ assistLevel: lvl });
                    }
                  }}
                >
                  {lvl === "off"
                    ? m.sidekickPal.levelOff
                    : lvl === "quiet"
                      ? m.sidekickPal.levelQuiet
                      : m.sidekickPal.levelHelpful}
                </Button>
              ))}
            </div>
            <Button
              type="button"
              size="sm"
              variant="tertiary"
              data-testid="pal-hide-session"
              onClick={handleHideSession}
            >
              {m.sidekickPal.hideSession}
            </Button>
          </div>
        </div>
      )}

      <Button
        type="button"
        size="sm"
        variant={suggestion || undoState ? "primary" : "secondary"}
        data-testid="sidekick-pal-trigger"
        onClick={() => {
          if (
            !expanded &&
            lastActiveTargetRef.current &&
            !suggestion &&
            !undoState
          ) {
            void requestSuggestion(lastActiveTargetRef.current, true);
          }
          setExpanded((v) => !v);
        }}
        className="shadow-sm"
      >
        <PalMarkIcon />
        <span>
          {undoState
            ? m.sidekickPal.undoAvailable
            : suggestion
              ? suggestion.hintTitle
              : m.sidekickPal.label}
        </span>
      </Button>
    </aside>
  );
}
