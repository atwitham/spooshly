"use client";

import Link from "next/link";
import { useKitchen } from "@/lib/KitchenProvider";
import { needsPhoto } from "@/lib/links";
import { BackButton, Spinner } from "@/components/ui";
import { RecipePhoto } from "@/components/recipes";
import DatabaseStep from "@/components/DatabaseStep";
import PhotoHelp from "@/components/PhotoHelp";

/** Every recipe without a photo of its own, each with a way to give it one. */
export default function RecipePhotosPage() {
  const k = useKitchen();
  const list = k.extras.recipes.filter(needsPhoto);
  return (
    <div className="mx-auto max-w-[560px]">
      <header className="flex items-center gap-3 px-5 pb-1.5 pt-[18px]">
        <BackButton href="/recipes" label="Back to recipes" />
        <h1 className="d m-0 text-[28px] font-extrabold">Photos to add</h1>
      </header>
      <main className="flex flex-col gap-2.5 px-5 pt-3">
        {!k.ready ? (
          <Spinner />
        ) : !k.extras.ready ? (
          <DatabaseStep what="The recipe box" />
        ) : list.length === 0 ? (
          <p className="card m-0 p-5 text-center text-[15px] font-bold">Every recipe has its photo.</p>
        ) : (
          list.map((r) => (
            <div key={r.id} className="card flex gap-3 p-2.5">
              <RecipePhoto recipe={r} className="h-[74px] w-[74px] flex-none rounded-2xl" />
              <div className="flex min-w-0 flex-1 flex-col gap-2 py-1 pr-1">
                <Link href={`/recipes/${r.id}`} className="text-base font-bold leading-tight">
                  {r.title}
                </Link>
                {r.image_url && <p className="m-0 text-[13px] leading-snug text-muted">This photo is still on another site and could disappear.</p>}
                <PhotoHelp recipe={r} />
              </div>
            </div>
          ))
        )}
      </main>
    </div>
  );
}
