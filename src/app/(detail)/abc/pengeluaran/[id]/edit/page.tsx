"use client";

import { use } from "react";
import { ExpenseForm } from "@/components/features/expense-form";

export default function ExpenseEditPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  return <ExpenseForm expenseId={id} />;
}
