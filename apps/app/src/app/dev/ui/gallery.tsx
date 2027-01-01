"use client";

import * as React from "react";
import { SceneHeader } from "@/components/shell/scene-header";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import { PackageIcon } from "@coridawn/ui/components/ui/icons";
import { AnimatedLogoStudio } from "./animated-logo-studio";
import { HierarchicalComboboxStudio } from "./hierarchical-combobox-studio";
import { WorkbenchFeedbackSection } from "./sections/workbench-feedback";
import { WorkbenchFormsSection } from "./sections/workbench-forms";
import { WorkbenchGridsSection } from "./sections/workbench-grids";
import { WorkbenchHeadersSection } from "./sections/workbench-headers";
import { WorkbenchModalsSection } from "./sections/workbench-modals";
import {
  WorkbenchActionsSection,
  WorkbenchBadgesSection,
  WorkbenchProgressMiscSection,
} from "./sections/workbench-primitives";

type WorkbenchSectionId =
  | "all"
  | "headers-topbars"
  | "data-grids"
  | "modals-sheets"
  | "forms-controls"
  | "hierarchical-combobox"
  | "alerts-feedback"
  | "badges-status"
  | "buttons-actions"
  | "progress-misc"
  | "animated-logo";

const SECTION_NAV: Array<{ id: WorkbenchSectionId; label: string }> = [
  { id: "all", label: "All" },
  { id: "animated-logo", label: "Animated Logo" },
  { id: "headers-topbars", label: "Headers & Top Bars" },
  { id: "data-grids", label: "Data Grids" },
  { id: "modals-sheets", label: "Modals & Sheets" },
  { id: "forms-controls", label: "Forms & Controls" },
  { id: "hierarchical-combobox", label: "Tree / Hierarchical Selector" },
  { id: "alerts-feedback", label: "Alerts & Feedback" },
  { id: "badges-status", label: "Badges & Status" },
  { id: "buttons-actions", label: "Buttons & Actions" },
  { id: "progress-misc", label: "Progress & Misc" },
];

export function Gallery() {
  const [activeSection, setActiveSection] =
    React.useState<WorkbenchSectionId>("all");

  const show = (id: Exclude<WorkbenchSectionId, "all">) =>
    activeSection === "all" || activeSection === id;

  return (
    <div className="mx-auto flex w-full max-w-7xl min-w-0 flex-col gap-6 px-4 py-6 sm:px-6">
      <SceneHeader
        icon={<PackageIcon className="size-5 text-primary" />}
        title="Coridawn UI Polish Workbench"
        description="Live Polaris v2 & ReUI primitives imported directly from @coridawn/ui and app patterns with Indian ERP sample data."
        actions={<Badge variant="info-light">Light-mode · Dev/QA only</Badge>}
      />

      <nav
        aria-label="Workbench sections"
        className="sticky top-0 z-10 -mx-4 bg-page-bg/92 px-4 py-2 backdrop-blur-sm sm:-mx-6 sm:px-6"
      >
        <div className="flex flex-wrap items-center gap-1.5">
          {SECTION_NAV.map((item) => (
            <Button
              key={item.id}
              size="sm"
              variant={activeSection === item.id ? "primary" : "secondary"}
              onClick={() => setActiveSection(item.id)}
            >
              {item.label}
            </Button>
          ))}
        </div>
      </nav>

      {show("animated-logo") ? (
        <section id="animated-logo" className="scroll-mt-16">
          <AnimatedLogoStudio />
        </section>
      ) : null}

      {show("headers-topbars") ? (
        <section id="headers-topbars" className="scroll-mt-16">
          <WorkbenchHeadersSection />
        </section>
      ) : null}

      {show("data-grids") ? (
        <section id="data-grids" className="scroll-mt-16">
          <WorkbenchGridsSection />
        </section>
      ) : null}

      {show("modals-sheets") ? (
        <section id="modals-sheets" className="scroll-mt-16">
          <WorkbenchModalsSection />
        </section>
      ) : null}

      {show("forms-controls") ? (
        <section id="forms-controls" className="scroll-mt-16">
          <WorkbenchFormsSection />
        </section>
      ) : null}

      {show("hierarchical-combobox") ? (
        <section id="hierarchical-combobox" className="scroll-mt-16">
          <HierarchicalComboboxStudio />
        </section>
      ) : null}

      {show("alerts-feedback") ? (
        <section id="alerts-feedback" className="scroll-mt-16">
          <WorkbenchFeedbackSection />
        </section>
      ) : null}

      {show("badges-status") ? (
        <section id="badges-status" className="scroll-mt-16">
          <WorkbenchBadgesSection />
        </section>
      ) : null}

      {show("buttons-actions") ? (
        <section id="buttons-actions" className="scroll-mt-16">
          <WorkbenchActionsSection />
        </section>
      ) : null}

      {show("progress-misc") ? (
        <section id="progress-misc" className="scroll-mt-16">
          <WorkbenchProgressMiscSection />
        </section>
      ) : null}
    </div>
  );
}
