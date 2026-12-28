import Link from "next/link";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@coridawn/ui/components/ui/empty";
import {
  Illustration,
  type IllustrationName,
  type IllustrationSize,
} from "@coridawn/ui/components/ui/illustration";
import { PlusIcon } from "@coridawn/ui/components/ui/icons";

export function EmptyScene({
  icon: Icon,
  illustration,
  illustrationSize = "md",
  title,
  description,
  action,
  actionHref,
}: {
  icon: React.ComponentType<React.SVGAttributes<SVGElement>>;
  illustration?: IllustrationName;
  illustrationSize?: IllustrationSize;
  title: string;
  description: string;
  action?: string;
  actionHref?: string;
}) {
  const iconFallback = (
    <EmptyMedia variant="icon">
      <Icon aria-hidden="true" />
    </EmptyMedia>
  );

  return (
    <Empty className="rounded-lg border border-solid bg-card">
      <EmptyHeader>
        {illustration ? (
          <Illustration
            name={illustration}
            size={illustrationSize}
            fallback={iconFallback}
          />
        ) : (
          iconFallback
        )}
        <EmptyTitle>{title}</EmptyTitle>
        <EmptyDescription>{description}</EmptyDescription>
      </EmptyHeader>
      {action &&
        (actionHref ? (
          <EmptyContent>
            <Button size="sm" render={<Link href={actionHref} />}>
              <PlusIcon aria-hidden="true" />
              {action}
            </Button>
          </EmptyContent>
        ) : (
          <EmptyContent>
            <Button disabled size="sm">
              <PlusIcon aria-hidden="true" />
              {action}
            </Button>
          </EmptyContent>
        ))}
    </Empty>
  );
}
