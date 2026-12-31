"use client";

import { useParams, useRouter } from "next/navigation";
import { useKitchen } from "@/lib/KitchenProvider";
import { setRecipeCookbooks, updateRecipe } from "@/lib/extras";
import { Spinner } from "@/components/ui";
import RecipeEditor from "@/components/RecipeEditor";

export default function EditRecipePage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const k = useKitchen();
  if (!k.ready) return <Spinner />;
  const recipe = k.extras.recipes.find((r) => r.id === id);
  if (!recipe) return <p className="p-6 text-center text-muted">That recipe isn’t here any more.</p>;
  const books = k.extras.entries.filter((e) => e.recipe_id === id).map((e) => e.cookbook_id);
  return (
    <RecipeEditor
      title="Edit recipe"
      initial={{ recipe, cookbookIds: books }}
      saveLabel="Save changes"
      onCancel={() => router.back()}
      onSave={async (d) => {
        await updateRecipe(id, d.recipe, k.extras.planReady, k.extras.creditReady);
        await setRecipeCookbooks(recipe.household_id, id, d.cookbookIds, books);
        await k.reload();
        k.toast("Changes saved");
        router.back();
      }}
    />
  );
}
