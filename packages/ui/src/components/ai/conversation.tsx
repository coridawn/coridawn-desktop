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
      "Conversation scroller components must be rendered inside MessageScrollerProvider.",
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
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="message-scroller"
      className={cn("relative flex min-h-0 flex-1 flex-col overflow-hidden", className)}
      {...props}
    />
  );
}

export function MessageScrollerViewport({
  className,
  children,
  ...props
}: React.ComponentProps<"div">) {
  const { viewportRef, handleScroll } = useMessageScroller();

  return (
    <div
      ref={viewportRef}
      data-slot="message-scroller-viewport"
      onScroll={handleScroll}
      className={cn(
        "flex min-h-0 flex-1 flex-col overflow-y-auto scroll-smooth",
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export function MessageScrollerContent({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="message-scroller-content"
      className={cn("flex w-full min-w-0 flex-col gap-5 pb-4", className)}
      {...props}
    />
  );
}

export function MessageScrollerItem({
  messageId,
  scrollAnchor,
  className,
  ...props
}: React.ComponentProps<"div"> & {
  messageId?: string;
  scrollAnchor?: boolean;
}) {
  return (
    <div
      data-slot="message-scroller-item"
      data-message-id={messageId}
      data-scroll-anchor={scrollAnchor ? "true" : undefined}
      className={cn("flex w-full min-w-0 flex-col", className)}
      {...props}
    />
  );
}

export function MessageScrollerButton({
  className,
}: {
  className?: string;
}) {
  const { isAtBottom, hasUnread, scrollToBottom } = useMessageScroller();

  if (isAtBottom) return null;

  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center">
      <Button
        type="button"
        variant="secondary"
        size="xs"
        onClick={() => scrollToBottom(true)}
        className={cn(
          "pointer-events-auto rounded-full shadow-container",
          className,
        )}
        aria-label="Scroll to latest message"
      >
        <ArrowDownIcon className="size-3.5" aria-hidden="true" />
        <span>{hasUnread ? "New updates" : "Scroll to bottom"}</span>
      </Button>
    </div>
  );
}

export const ConversationProvider = MessageScrollerProvider;
export const Conversation = MessageScroller;
export const ConversationViewport = MessageScrollerViewport;
export const ConversationContent = MessageScrollerContent;
export const ConversationItem = MessageScrollerItem;
export const ConversationScrollButton = MessageScrollerButton;
export { useMessageScroller };
