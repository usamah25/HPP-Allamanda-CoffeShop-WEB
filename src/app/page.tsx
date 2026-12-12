import { redirect } from "next/navigation";
import { AppRoutes } from "@/lib/routes";

export default function RootPage() {
  redirect(AppRoutes.beranda);
}
