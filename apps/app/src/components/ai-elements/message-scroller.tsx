"use client";

import * as React from "react";
import { ArrowDownIcon } from "@indisoftpro/ui/components/ui/icons";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { cn } from "@indisoftpro/ui/lib/utils";

type MessageScrollerContextValue = {
  viewportRef: React.RefObject<HTMLDivElement | null>;
  isAtBottom: boolean;
  hasUnread: boolean;
  scrollToBottom: (smooth?: boolean) => void;
  handleScroll: () => void;
};

const MessageScrollerContext =
  React.createContext<MessageScrollerContextValue | null>(null);

function useMessageScroller() {
  const context = React.useContext(MessageScrollerContext);
  if (!context) {
    throw new Error(
      "MessageScroller components must be rendered inside MessageScrollerProvider.",
    );
  }
  return context;
}

export function MessageScrollerProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const viewportRef = React.useRef<HTMLDivElement | null>(null);
  const wasAtBottomRef = React.useRef(true);
  const [isAtBottom, setIsAtBottom] = React.useState(true);
  const [hasUnread, setHasUnread] = React.useState(false);

  const handleScroll = React.useCallback(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;

    const distance =
      viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight;
    const atBottom = distance <= 48;
    wasAtBottomRef.current = atBottom;
    setIsAtBottom(atBottom);
    if (atBottom) setHasUnread(false);
  }, []);

  const scrollToBottom = React.useCallback((smooth = true) => {
    const viewport = viewportRef.current;
    if (!viewport) return;

    viewport.scrollTo({
      top: viewport.scrollHeight,
      behavior: smooth ? "smooth" : "auto",
    });
    wasAtBottomRef.current = true;
    setIsAtBottom(true);
    setHasUnread(false);
  }, []);

  React.useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;

    const observer = new MutationObserver(() => {
      if (wasAtBottomRef.current) {
        viewport.scrollTop = viewport.scrollHeight;
        setIsAtBottom(true);
      } else {
        setHasUnread(true);
      }
    });

    observer.observe(viewport, {
      childList: true,
      subtree: true,
      characterData: true,
    });

    return () => observer.disconnect();
  }, []);

  const value = React.useMemo(
    () => ({
      viewportRef,
      isAtBottom,
      hasUnread,
      scrollToBottom,
      handleScroll,
    }),
    [handleScroll, hasUnread, isAtBottom, scrollToBottom],
  );

  return (
    <MessageScrollerContext.Provider value={value}>
      {children}
    </MessageScrollerContext.Provider>
  );
}

export function MessageScroller({
  children,
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="message-scroller"
      className={cn("relative flex min-h-0 flex-col overflow-hidden", className)}
      {...props}
    >
      {children}
    </div>
  );
}

export function MessageScrollerViewport({
  children,
  className,
  onScroll,
  ...props
}: React.ComponentProps<"div">) {
  const { viewportRef, handleScroll } = useMessageScroller();

  return (
    <div
      ref={viewportRef}
      data-slot="message-scroller-viewport"
      role="log"
      aria-label="Conversation"
      aria-live="off"
      className={cn(
        "min-h-0 flex-1 overflow-y-auto overscroll-contain scroll-smooth",
        className,
      )}
      onScroll={(event) => {
        handleScroll();
        onScroll?.(event);
      }}
      {...props}
    >
      {children}
    </div>
  );
}

export function MessageScrollerContent({
  children,
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="message-scroller-content"
      className={cn("flex min-h-full flex-col justify-end gap-5", className)}
      {...props}
    >
      {children}
    </div>
  );
}

export function MessageScrollerItem({
  messageId,
  scrollAnchor = false,
  className,
  ...props
}: React.ComponentProps<"div"> & {
  messageId: string;
  scrollAnchor?: boolean;
}) {
  return (
    <div
      data-slot="message-scroller-item"
      data-message-id={messageId}
      data-scroll-anchor={scrollAnchor ? "" : undefined}
      className={className}
      {...props}
    />
  );
}

export function MessageScrollerButton({
  className,
  ...props
}: React.ComponentProps<typeof Button>) {
  const { isAtBottom, hasUnread, scrollToBottom } = useMessageScroller();
  if (isAtBottom) return null;

  return (
    <Button
      type="button"
      variant="secondary"
      size="icon-sm"
      aria-label="Scroll to newest messages"
      className={cn(
        "absolute bottom-3 left-1/2 z-20 -translate-x-1/2 shadow-(--p-shadow-container)",
        className,
      )}
      onClick={() => scrollToBottom(true)}
      {...props}
    >
      <ArrowDownIcon className="size-4" />
      {hasUnread && (
        <span
          aria-hidden="true"
          className="absolute -top-0.5 -right-0.5 size-2.5 animate-pulse rounded-full bg-primary"
        />
      )}
    </Button>
  );
}
