import { cn } from "@coridawn/ui/lib/utils";
import { LoaderIcon } from "./icons";

function Spinner({ className, ...props }: React.ComponentProps<"svg">) {
  return (
    <LoaderIcon
      role="status"
      aria-label="Loading"
      className={cn(
        "size-4 shrink-0 animate-spin text-current duration-fast",
        className,
      )}
      {...props}
    />
  );
}

export { Spinner };
