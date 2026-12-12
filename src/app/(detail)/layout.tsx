import type { ReactNode } from "react";
import { WorkspaceGuard } from "@/components/shell/app-shell";

export default function DetailGroupLayout({
  children,
}: {
  children: ReactNode;
}) {
  return <WorkspaceGuard>{children}</WorkspaceGuard>;
}
