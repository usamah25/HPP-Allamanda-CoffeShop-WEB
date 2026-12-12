"use client";

import { use } from "react";
import { IngredientForm } from "@/components/features/ingredient-form";

export default function IngredientEditPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  return <IngredientForm ingredientId={id} />;
}
