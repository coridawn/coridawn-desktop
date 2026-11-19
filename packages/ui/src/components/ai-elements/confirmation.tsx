"use client";

import type { ComponentProps, ReactNode } from "react";
import { createContext, useContext, useMemo } from "react";
import type { ToolUIPart } from "ai";
import { Alert, AlertDescription } from "@indisoftpro/ui/components/ui/alert";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { cn } from "@indisoftpro/ui/lib/utils";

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

export type ConfirmationProps = ComponentProps<typeof Alert> & {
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
      <Alert
        data-slot="ai-confirmation"
        className={cn(
          "flex w-full flex-col gap-2.5 border border-border",
          className,
        )}
        {...props}
      />
    </ConfirmationContext.Provider>
  );
};

export type ConfirmationTitleProps = ComponentProps<typeof AlertDescription>;

export const ConfirmationTitle = ({
  className,
  ...props
}: ConfirmationTitleProps) => (
  <AlertDescription
    className={cn("text-xs text-foreground", className)}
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
