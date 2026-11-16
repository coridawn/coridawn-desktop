"use client";

import * as React from "react";
import { useState } from "react";
import type { Fact } from "@indisoftpro/ai";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { MessageResponse } from "@indisoftpro/ui/components/ai";
import {
  ChevronRightIcon,
  LightbulbIcon,
} from "@indisoftpro/ui/components/ui/icons";

export interface StreamingTextProps {
  text: string;
  facts?: Fact[];
  isStreaming?: boolean;
  thought?: string;
  thoughtElapsedSeconds?: number;
  className?: string;
}

/**
 * Renders assistant Markdown prose via `<MessageResponse>` (`react-markdown` + `remark-gfm`),
 * with an optional collapsible reasoning note when `thought` is present.
 */
export function StreamingText({
  text,
  isStreaming = false,
  thought,
  thoughtElapsedSeconds = 1,
  className = "",
}: StreamingTextProps) {
  const [thoughtOpen, setThoughtOpen] = useState(false);

  return (
    <div className={`flex min-w-0 flex-col gap-2 ${className}`}>
      {thought && (
        <div className="flex flex-col gap-1">
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={() => setThoughtOpen((prev) => !prev)}
            aria-expanded={thoughtOpen}
            className="w-fit gap-1.5 text-muted-foreground hover:text-foreground"
          >
            <LightbulbIcon className="size-3.5 text-ai shrink-0" aria-hidden="true" />
            <span>
              Thought for {thoughtElapsedSeconds}s
            </span>
            <ChevronRightIcon
              aria-hidden="true"
              className={`size-3.5 transition-transform duration-200 motion-reduce:transition-none ${
                thoughtOpen ? "rotate-90" : ""
              }`}
            />
          </Button>
          {thoughtOpen && (
            <div className="ms-2 border-s-2 border-border ps-3 py-1 text-xs leading-relaxed text-muted-foreground">
              {thought}
            </div>
          )}
        </div>
      )}

      {text && (
        <MessageResponse isStreaming={isStreaming}>{text}</MessageResponse>
      )}
    </div>
  );
}
