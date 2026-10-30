import Link from "next/link";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@indisoftpro/ui/components/ui/empty";
import { PlusIcon } from "@indisoftpro/ui/components/ui/icons";

export function EmptyScene({
  icon: Icon,
  title,
  description,
  action,
  actionHref,
}: {
  icon: React.ComponentType<React.SVGAttributes<SVGElement>>;
  title: string;
  description: string;
  action?: string;
  actionHref?: string;
}) {
  return (
    <Empty className="rounded-lg border border-dashed bg-card">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <Icon aria-hidden="true" />
        </EmptyMedia>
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
