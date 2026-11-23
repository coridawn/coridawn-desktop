"use client";

import type { ComponentProps, HTMLAttributes, ReactNode } from "react";
import { createContext, useCallback, useContext, useMemo } from "react";
import type { FileUIPart, SourceDocumentUIPart } from "ai";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  BookOpenIcon,
  FileTextIcon,
  ImageAdd02Icon,
  PaperclipIcon,
  XIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { cn } from "@indisoftpro/ui/lib/utils";

export type AttachmentData =
  | (FileUIPart & { id: string; sizeLabel?: string })
  | (SourceDocumentUIPart & { id: string; sizeLabel?: string });

export type AttachmentVariant = "grid" | "inline" | "list";

interface AttachmentsContextValue {
  variant: AttachmentVariant;
}

interface AttachmentContextValue {
  data: AttachmentData;
  onRemove?: () => void;
  variant: AttachmentVariant;
}

const AttachmentsContext = createContext<AttachmentsContextValue>({
  variant: "inline",
});
const AttachmentContext = createContext<AttachmentContextValue | null>(null);

export type AttachmentsProps = HTMLAttributes<HTMLDivElement> & {
  variant?: AttachmentVariant;
};

export const Attachments = ({
  variant = "inline",
  className,
  children,
  ...props
}: AttachmentsProps) => {
  const value = useMemo(() => ({ variant }), [variant]);
  return (
    <AttachmentsContext.Provider value={value}>
      <div
        data-slot="ai-attachments"
        className={cn(
          "flex items-center",
          variant === "list"
            ? "flex-col items-stretch gap-2"
            : "flex-wrap gap-1.5",
          className,
        )}
        {...props}
      >
        {children}
      </div>
    </AttachmentsContext.Provider>
  );
};

export type AttachmentProps = HTMLAttributes<HTMLDivElement> & {
  data: AttachmentData;
  onRemove?: () => void;
};

export const Attachment = ({
  data,
  onRemove,
  className,
  children,
  ...props
}: AttachmentProps) => {
  const { variant } = useContext(AttachmentsContext);
  const value = useMemo(
    () => ({ data, onRemove, variant }),
    [data, onRemove, variant],
  );

  return (
    <AttachmentContext.Provider value={value}>
      <div
        data-slot="ai-attachment"
        className={cn(
          "group relative flex items-center border border-border bg-card text-foreground",
          variant === "inline" &&
            "h-7 gap-1.5 rounded-control px-2 text-xs font-medium",
          variant === "list" &&
            "w-full justify-between gap-2.5 rounded-card p-2 text-xs",
          variant === "grid" &&
            "size-20 justify-center overflow-hidden rounded-card",
          className,
        )}
        {...props}
      >
        {children}
      </div>
    </AttachmentContext.Provider>
  );
};

export const AttachmentPreview = ({ className }: { className?: string }) => {
  const ctx = useContext(AttachmentContext);
  if (!ctx) return null;
  const { data } = ctx;

  if (data.type === "source-document") {
    return (
      <BookOpenIcon
        className={cn("size-3.5 text-primary", className)}
        aria-hidden="true"
      />
    );
  }

  const mediaType = data.mediaType ?? "";
  if (mediaType.startsWith("image/") && data.url) {
    return (
      <img
        alt={data.filename || "Attachment"}
        src={data.url}
        className={cn("size-4 shrink-0 rounded-badge object-cover", className)}
      />
    );
  }
  if (mediaType.startsWith("image/")) {
    return (
      <ImageAdd02Icon
        className={cn("size-3.5 text-muted-foreground", className)}
        aria-hidden="true"
      />
    );
  }
  if (
    mediaType.includes("pdf") ||
    mediaType.includes("csv") ||
    mediaType.includes("sheet")
  ) {
    return (
      <FileTextIcon
        className={cn("size-3.5 text-muted-foreground", className)}
        aria-hidden="true"
      />
    );
  }
  return (
    <PaperclipIcon
      className={cn("size-3.5 text-muted-foreground", className)}
      aria-hidden="true"
    />
  );
};

export const AttachmentInfo = ({
  className,
  showMediaType = false,
}: {
  className?: string;
  showMediaType?: boolean;
}) => {
  const ctx = useContext(AttachmentContext);
  if (!ctx) return null;
  const { data } = ctx;
  const label =
    data.type === "source-document"
      ? data.title
      : data.filename || "Attachment";

  return (
    <div className={cn("min-w-0 flex-1", className)}>
      <span className="block max-w-44 truncate text-xs text-foreground">
        {label}
      </span>
      {showMediaType && data.type === "file" && data.mediaType && (
        <span className="block truncate text-xs text-muted-foreground">
          {data.mediaType}
        </span>
      )}
    </div>
  );
};

export const AttachmentRemove = ({
  label = "Remove",
  className,
  ...props
}: ComponentProps<typeof Button> & { label?: string }) => {
  const ctx = useContext(AttachmentContext);
  const onRemove = ctx?.onRemove;
  const handleClick = useCallback(
    (e: React.MouseEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      onRemove?.();
    },
    [onRemove],
  );
  if (!onRemove) return null;

  return (
    <Button
      aria-label={label}
      type="button"
      variant="tertiary"
      size="icon"
      onClick={handleClick}
      className={cn(
        "size-5 shrink-0 rounded-full text-muted-foreground hover:text-foreground",
        className,
      )}
      {...props}
    >
      <XIcon className="size-3" aria-hidden="true" />
    </Button>
  );
};

export const AttachmentEmpty = ({
  children,
  className,
}: {
  children?: ReactNode;
  className?: string;
}) => (
  <span className={cn("text-xs text-muted-foreground", className)}>
    {children}
  </span>
);
