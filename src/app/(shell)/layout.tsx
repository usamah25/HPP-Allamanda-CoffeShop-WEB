import type { ReactNode } from "react";
import { AppShell, WorkspaceGuard } from "@/components/shell/app-shell";

export default function ShellGroupLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <WorkspaceGuard>
      <AppShell>{children}</AppShell>
    </WorkspaceGuard>
  );
}
