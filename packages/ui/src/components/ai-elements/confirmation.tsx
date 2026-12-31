"use client";

import type { ComponentProps, ReactNode } from "react";
import { createContext, useContext, useMemo } from "react";
import type { ToolUIPart } from "ai";
import { Button } from "@coridawn/ui/components/ui/button";
import { cn } from "@coridawn/ui/lib/utils";

export type ToolUIPartApproval =
  | { id: string; approved?: never; reason?: never }
  | { id: string; approved: boolean; reason?: string }
  | undefined;

interface ConfirmationContextValue {
  approval: ToolUIPartApproval;
  state: ToolUIPart["state"];
}

const ConfirmationContext = createContext<ConfirmationContextValue | null>(
  null,
);

const useConfirmation = () => {
  const ctx = useContext(ConfirmationContext);
  if (!ctx) {
    throw new Error(
      "Confirmation components must be used within <Confirmation>",
    );
  }
  return ctx;
};

export type ConfirmationProps = ComponentProps<"div"> & {
  approval?: ToolUIPartApproval;
  state: ToolUIPart["state"];
};

export const Confirmation = ({
  className,
  approval,
  state,
  ...props
}: ConfirmationProps) => {
  const contextValue = useMemo(() => ({ approval, state }), [approval, state]);

  if (!approval || state === "input-streaming" || state === "input-available") {
    return null;
  }

  return (
    <ConfirmationContext.Provider value={contextValue}>
      <div
        role="region"
        aria-label="Action confirmation"
        data-slot="ai-confirmation"
        className={cn(
          "flex w-full flex-col gap-2 rounded-xl bg-surface-secondary p-2.5",
          className,
        )}
        {...props}
      />
    </ConfirmationContext.Provider>
  );
};

export type ConfirmationTitleProps = ComponentProps<"div">;

export const ConfirmationTitle = ({
  className,
  ...props
}: ConfirmationTitleProps) => (
  <div
    className={cn(
      "rounded-lg bg-card p-3 text-xs leading-relaxed text-foreground shadow-100",
      className,
    )}
    {...props}
  />
);

export const ConfirmationRequest = ({ children }: { children?: ReactNode }) => {
  const { state } = useConfirmation();
  if (state !== "approval-requested") return null;
  return children;
};

export const ConfirmationAccepted = ({
  children,
}: {
  children?: ReactNode;
}) => {
  const { approval, state } = useConfirmation();
  if (
    !approval?.approved ||
    (state !== "approval-responded" &&
      state !== "output-denied" &&
      state !== "output-available")
  ) {
    return null;
  }
  return children;
};

export const ConfirmationRejected = ({
  children,
}: {
  children?: ReactNode;
}) => {
  const { approval, state } = useConfirmation();
  if (
    approval?.approved !== false ||
    (state !== "approval-responded" &&
      state !== "output-denied" &&
      state !== "output-available")
  ) {
    return null;
  }
  return children;
};

export const ConfirmationActions = ({
  className,
  ...props
}: ComponentProps<"div">) => {
  const { state } = useConfirmation();
  if (state !== "approval-requested") return null;
  return (
    <div
      className={cn("flex items-center justify-end gap-2 self-end", className)}
      {...props}
    />
  );
};

export const ConfirmationAction = ({
  className,
  size = "sm",
  ...props
}: ComponentProps<typeof Button>) => (
  <Button size={size} type="button" className={className} {...props} />
);
