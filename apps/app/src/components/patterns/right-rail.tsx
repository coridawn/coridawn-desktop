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
      className="flex w-full shrink-0 flex-col gap-3 rounded-card border-0 bg-card p-[var(--space-card-pad-sm)] shadow-container @5xl/main:w-72"
    >
      <h2 className="font-semibold text-sm">{title}</h2>
      {children}
    </aside>
  );
}
