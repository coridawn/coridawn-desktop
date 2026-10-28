export function FilterBar({
  start,
  end,
}: {
  start?: React.ReactNode;
  end?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2 border-b pb-3">
      {start}
      <div className="ms-auto flex flex-wrap items-center gap-2">{end}</div>
    </div>
  );
}
