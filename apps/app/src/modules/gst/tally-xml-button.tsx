"use client";

import { useTransition } from "react";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { DownloadIcon } from "@indisoftpro/ui/components/ui/icons";
import { exportTallyXmlAction } from "@/app/(shell)/gst/actions";

export function TallyXmlDownloadButton({
  fromDate,
  toDate,
}: {
  fromDate: string;
  toDate: string;
}) {
  const [pending, startTransition] = useTransition();

  function handleDownload() {
    startTransition(async () => {
      const res = await exportTallyXmlAction({ fromDate, toDate });
      if (!res.ok) return;
      const blob = new Blob([res.data], {
        type: "application/xml;charset=utf-8",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `tally-export-${fromDate}-to-${toDate}.xml`;
      a.click();
      URL.revokeObjectURL(url);
    });
  }

  return (
    <Button
      disabled={pending}
      size="sm"
      variant="outline"
      onClick={handleDownload}
    >
      <DownloadIcon aria-hidden="true" className="size-3.5" />
      {pending ? "Exporting XML…" : "Tally XML"}
    </Button>
  );
}
