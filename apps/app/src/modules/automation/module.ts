import type { AppModule } from "../types";
import { ClockIcon } from "@indisoftpro/ui/components/ui/icons";

const automation: AppModule = {
  id: "automation",
  nav: [
    {
      href: "/automation",
      label: "Automation",
      icon: ClockIcon,
      description: "Repeating entries, reminder rules and job history.",
    },
  ],
  commands: [
    {
      id: "jobs",
      label: "Repeating entries",
      href: "/automation",
      keywords: ["recurring", "schedule", "jobs", "rent"],
    },
    {
      id: "reminders",
      label: "Customer reminders",
      href: "/automation",
      keywords: ["overdue", "email", "whatsapp", "dues"],
    },
    {
      id: "notices",
      label: "Notices",
      href: "/notifications",
      keywords: ["alerts", "bell", "unread"],
    },
  ],
};

export default automation;
