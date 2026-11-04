"use client";

import * as React from "react";
import { ArrowDownIcon } from "@indisoftpro/ui/components/ui/icons";

interface ConversationProps extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode;
}

interface ConversationContentProps extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode;
}

interface ConversationScrollButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  hasUnread?: boolean;
}

const ConversationContext = React.createContext<{
  scrollContainerRef: React.RefObject<HTMLDivElement | null>;
  isAtBottom: boolean;
  scrollToBottom: (smooth?: boolean) => void;
  hasUnread: boolean;
}>({
  scrollContainerRef: { current: null },
  isAtBottom: true,
  scrollToBottom: () => {},
  hasUnread: false,
});

export function Conversation({
  children,
  className = "",
  ...props
}: ConversationProps) {
  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const [isAtBottom, setIsAtBottom] = React.useState(true);
  const [hasUnread, setHasUnread] = React.useState(false);

  const checkIfAtBottom = React.useCallback(() => {
    const el = containerRef.current;
    if (!el) return true;
    const threshold = 48; // px from bottom
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
    return distance <= threshold;
  }, []);

  const handleScroll = React.useCallback(() => {
    const atBottom = checkIfAtBottom();
    setIsAtBottom(atBottom);
    if (atBottom) {
      setHasUnread(false);
    }
  }, [checkIfAtBottom]);

  const scrollToBottom = React.useCallback((smooth = true) => {
    const el = containerRef.current;
    if (!el) return;
    el.scrollTo({
      top: el.scrollHeight,
      behavior: smooth ? "smooth" : "auto",
    });
    setIsAtBottom(true);
    setHasUnread(false);
  }, []);

  // Auto-scroll when new content appears if already at bottom
  React.useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const observer = new MutationObserver(() => {
      if (checkIfAtBottom()) {
        el.scrollTop = el.scrollHeight;
      } else {
        setHasUnread(true);
      }
    });

    observer.observe(el, {
      childList: true,
      subtree: true,
      characterData: true,
    });

    return () => observer.disconnect();
  }, [checkIfAtBottom]);

  return (
    <ConversationContext.Provider
      value={{
        scrollContainerRef: containerRef,
        isAtBottom,
        scrollToBottom,
        hasUnread,
      }}
    >
      <div
        className={`relative flex flex-col flex-1 min-h-0 overflow-hidden ${className}`}
        {...props}
      >
        <div
          ref={containerRef}
          onScroll={handleScroll}
          className="flex-1 overflow-y-auto px-4 py-4 space-y-5 scroll-smooth overscroll-contain"
        >
          {children}
        </div>
      </div>
    </ConversationContext.Provider>
  );
}

export function ConversationContent({
  children,
  className = "",
  ...props
}: ConversationContentProps) {
  return (
    <div className={`space-y-5 min-h-full flex flex-col justify-end ${className}`} {...props}>
      {children}
    </div>
  );
}

export function ConversationScrollButton({
  className = "",
  ...props
}: ConversationScrollButtonProps) {
  const { isAtBottom, scrollToBottom, hasUnread } = React.useContext(ConversationContext);

  if (isAtBottom) return null;

  return (
    <button
      type="button"
      onClick={() => scrollToBottom(true)}
      aria-label="Scroll to newest messages"
      className={`absolute bottom-3 left-1/2 -translate-x-1/2 z-20 flex items-center justify-center size-8 rounded-full border border-border/80 bg-card/95 text-foreground shadow-md backdrop-blur-sm hover:bg-surface-secondary transition-all active:scale-95 ${className}`}
      {...props}
    >
      <ArrowDownIcon className="size-4" />
      {hasUnread && (
        <span
          className="absolute -top-0.5 -right-0.5 size-2.5 rounded-full bg-primary animate-pulse"
          aria-hidden="true"
        />
      )}
    </button>
  );
}
