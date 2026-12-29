import { notFound } from "next/navigation";
import { EmptyScene } from "@/components/patterns/empty-scene";
import { SceneHeader } from "@/components/shell/scene-header";
import { moduleNav } from "@/components/shell/nav";

export function generateStaticParams() {
  return moduleNav.map((n) => ({ module: n.href.slice(1) }));
}

export default async function ModulePage({
  params,
}: {
  params: Promise<{ module: string }>;
}) {
  const { module } = await params;
  const item = moduleNav.find((n) => n.href === `/${module}`);
  if (!item) notFound();
  return (
    <main className="flex flex-col gap-6 px-6 py-4">
      <SceneHeader
        description={item.description}
        icon={<item.icon aria-hidden="true" className="size-5 text-chart-1" />}
        title={item.label}
      />
      <EmptyScene
        illustration="onboarding-setup"
        action={`New ${item.label.toLowerCase()} entry`}
        description={`No ${item.label.toLowerCase()} records have been created yet.`}
        icon={item.icon}
        title={`No ${item.label.toLowerCase()} yet`}
      />
    </main>
  );
}
