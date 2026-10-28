export function RightRail({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <aside
      aria-label={title}
      className="flex w-full shrink-0 flex-col gap-3 rounded-lg border bg-card p-4 xl:w-72"
    >
      <h2 className="font-semibold text-sm">{title}</h2>
      {children}
    </aside>
  );
}
