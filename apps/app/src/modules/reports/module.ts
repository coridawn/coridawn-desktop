import type { AppModule } from "../types";
import { reportCatalogue } from "@/lib/report-catalogue";

/** `/reports` is already in the sidebar, so this lane only adds the palette. */
const reports: AppModule = {
  id: "reports",
  nav: [],
  commands: reportCatalogue.map((report) => ({
    id: report.id,
    label: report.name,
    href: `/reports/${report.id}`,
    keywords: ["report", report.group.toLowerCase()],
  })),
};

export default reports;
