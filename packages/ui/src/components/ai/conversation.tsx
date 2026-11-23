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

    const overflow = viewport.scrollHeight - viewport.clientHeight;
    if (overflow <= 40) {
      wasAtBottomRef.current = true;
      setIsAtBottom(true);
      setHasUnread(false);
      return;
    }

    const distance =
      viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight;
    const atBottom = distance <= 40;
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

    const syncScroll = () => {
      if (wasAtBottomRef.current) {
        requestAnimationFrame(() => {
          viewport.scrollTop = viewport.scrollHeight;
          setIsAtBottom(true);
          setHasUnread(false);
        });
      } else {
        const distance =
          viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight;
        const atBottom = distance <= 40;
        setIsAtBottom(atBottom);
        if (!atBottom) setHasUnread(true);
      }
    };

    const observer = new MutationObserver(syncScroll);
    observer.observe(viewport, {
      childList: true,
      subtree: true,
      characterData: true,
    });

    const resizeObserver =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(handleScroll)
        : null;
    resizeObserver?.observe(viewport);

    return () => {
      observer.disconnect();
      resizeObserver?.disconnect();
    };
  }, [handleScroll]);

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
      className={cn(
        "relative flex min-h-0 flex-1 flex-col overflow-hidden",
        className,
      )}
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

export function MessageScrollerButton({ className }: { className?: string }) {
  const { isAtBottom, hasUnread, scrollToBottom } = useMessageScroller();

  if (isAtBottom) return null;

  return (
    <Button
      type="button"
      variant="secondary"
      size="sm"
      onClick={() => scrollToBottom(true)}
      className={cn(
        "absolute bottom-3 left-1/2 z-20 -translate-x-1/2 rounded-full shadow-container",
        className,
      )}
      aria-label="Scroll to latest message"
    >
      <ArrowDownIcon className="size-3.5" aria-hidden="true" />
      <span>{hasUnread ? "New updates" : "Scroll to bottom"}</span>
    </Button>
  );
}

export const ConversationProvider = MessageScrollerProvider;
export const Conversation = MessageScroller;
export const ConversationViewport = MessageScrollerViewport;
export const ConversationContent = MessageScrollerContent;
export const ConversationItem = MessageScrollerItem;
export const ConversationScrollButton = MessageScrollerButton;
export { useMessageScroller };
