import { AppFrame } from "@/components/shell/app-frame";

export default function ShellLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <AppFrame>{children}</AppFrame>;
}
