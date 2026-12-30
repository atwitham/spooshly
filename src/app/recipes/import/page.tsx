"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { FileUp } from "lucide-react";
import { useAuth } from "@/lib/AuthProvider";
import { useKitchen } from "@/lib/KitchenProvider";
import { createRecipe, deleteRecipe } from "@/lib/extras";
import { type FileRecipe, alreadyHave, booksFor, readRecipeFile } from "@/lib/recipeFile";
import { savePhoto, shrinkPhoto } from "@/lib/recipePhoto";
import { FullScreen, Spinner } from "@/components/ui";
import DatabaseStep from "@/components/DatabaseStep";

type Row = FileRecipe & { on: boolean; have: boolean; twice: boolean; state: "waiting" | "saved" | "no photo" | "failed"; id: string | null };

/** Brings in many recipes at once from a file, skipping ones already here. The whole import can be undone. */
export default function ImportRecipesPage() {
  const router = useRouter();
  const { householdId, user } = useAuth();
  const k = useKitchen();
  const picker = useRef<HTMLInputElement>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState<"import" | "undo" | null>(null);
  const [finished, setFinished] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function read(file: File | undefined) {
    if (!file) return;
    try {
      const list = readRecipeFile(await file.text());
      setRows(
        list.map((r, i) => {
          const have = alreadyHave(r, k.extras.recipes);
          const twice = alreadyHave(r, list.slice(0, i));
          return { ...r, have, twice, on: !have && !twice, state: "waiting", id: null };
        })
      );
      setFinished(false);
      setErr(null);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "That file couldn’t be read.");
    }
  }

  const patch = (i: number, change: Partial<Row>) => setRows((p) => p.map((r, j) => (j === i ? { ...r, ...change } : r)));

  async function run() {
    if (busy || !householdId) return;
    setBusy("import");
    setErr(null);
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      if (!r.on || r.id) continue;
      try {
        let image_url: string | null = null;
        if (r.photo) {
          try {
            image_url = await savePhoto(await shrinkPhoto(await (await fetch(r.photo)).blob()), householdId);
          } catch {
            /* the recipe still comes in, marked as missing its photo */
          }
        }
        const id = await createRecipe(
          householdId,
          { title: r.title, source_url: r.source_url, image_url, servings: r.servings, total_minutes: r.total_minutes, ingredients: r.ingredients, steps: r.steps, notes: r.notes, tags: r.tags },
          booksFor(r, k.extras.cookbooks),
          user?.id ?? null,
          k.extras.planReady
        );
        patch(i, { id, state: image_url ? "saved" : "no photo" });
      } catch {
        patch(i, { state: "failed" });
      }
    }
    await k.reload();
    setBusy(null);
    setFinished(true);
  }

  async function undo() {
    if (busy) return;
    setBusy("undo");
    let left = 0;
    for (let i = 0; i < rows.length; i++) {
      const recipe = k.extras.recipes.find((x) => x.id === rows[i].id);
      if (!recipe) continue;
      try {
        await deleteRecipe(recipe, [], []);
        patch(i, { id: null, state: "waiting" });
      } catch {
        left++;
      }
    }
    await k.reload();
    setBusy(null);
    setFinished(left > 0);
    if (left) setErr(`${left} couldn’t be taken out. Try again.`);
  }

  const chosen = rows.filter((r) => r.on && !r.id).length;
  const saved = rows.filter((r) => r.id).length;
  const failed = rows.filter((r) => r.state === "failed").length;
  const label = { waiting: "", saved: "Saved", "no photo": "Saved, no photo", failed: "Didn’t save" };

  return (
    <FullScreen
      header={
        <header className="flex items-center justify-between px-4 pb-2 pt-3.5">
          <button type="button" onClick={() => router.push("/recipes")} disabled={!!busy} className="btn-ghost h-11 px-3.5 text-[15px]">
            {saved ? "Done" : "Cancel"}
          </button>
          <h1 className="d m-0 text-[19px] font-extrabold">Import recipes</h1>
          <span className="w-[76px]" />
        </header>
      }
      footer={
        rows.length > 0 && (
          <div className="flex flex-col gap-2">
            {(chosen > 0 || busy === "import") && (
              <button type="button" onClick={run} disabled={!!busy} className="btn-primary h-[54px] w-full rounded-[18px] text-base">
                {busy === "import" ? `Saving… ${saved} so far` : `Import ${chosen} recipe${chosen === 1 ? "" : "s"}`}
              </button>
            )}
            {finished && saved > 0 && (
              <button type="button" onClick={undo} disabled={!!busy} className="h-11 text-sm font-bold text-danger-ink">
                {busy === "undo" ? "Undoing…" : `Undo this import (${saved})`}
              </button>
            )}
          </div>
        )
      }
    >
      <div className="flex flex-col gap-4 px-5 pb-8 pt-3">
        {!k.ready ? (
          <Spinner />
        ) : !k.extras.ready ? (
          <DatabaseStep what="The recipe box" />
        ) : (
          <>
            <input ref={picker} type="file" accept=".json,application/json" aria-label="Recipe file" className="hidden" onChange={(e) => (read(e.target.files?.[0]), (e.target.value = ""))} />
            {!busy && !finished && (
              <button type="button" onClick={() => picker.current?.click()} className="card flex min-h-[64px] items-center gap-3 px-4 text-left">
                <FileUp size={22} className="flex-none text-primary" aria-hidden />
                <span className="flex flex-col">
                  <span className="font-bold">{rows.length ? "Choose another file" : "Choose a recipe file"}</span>
                  <span className="text-[13px] text-muted">Recipes you already have, or that are in it twice, are left out</span>
                </span>
              </button>
            )}
            {err && (
              <p role="alert" className="m-0 rounded-2xl bg-warn-tint px-4 py-3 text-sm font-semibold leading-snug text-warn-ink">
                {err}
              </p>
            )}
            {finished && (
              <p role="status" className="m-0 text-[15px] font-bold">
                {saved} saved{failed ? `, ${failed} didn’t save` : ""}.
              </p>
            )}
            {rows.length > 0 && (
              <ul className="card m-0 list-none overflow-hidden p-0 py-1">
                {rows.map((r, i) => (
                  <li key={i} className="flex min-h-[60px] items-center gap-3 px-3.5 py-1.5">
                    <input type="checkbox" aria-label={r.title} className="m-0 h-6 w-6 flex-none accent-primary" disabled={!!busy || !!r.id} checked={r.on} onChange={() => patch(i, { on: !r.on })} />
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {r.photo ? <img src={r.photo} alt="" className="h-11 w-11 flex-none rounded-xl object-cover" /> : <span className="h-11 w-11 flex-none rounded-xl bg-primary-tint" />}
                    <span className="flex min-w-0 flex-1 flex-col">
                      {r.id ? (
                        <Link href={`/recipes/${r.id}`} className="text-[15px] font-bold leading-snug">
                          {r.title}
                        </Link>
                      ) : (
                        <span className="text-[15px] font-bold leading-snug">{r.title}</span>
                      )}
                      <span className="text-xs text-muted">
                        {[
                          r.cookbooks.filter((n) => booksFor({ cookbooks: [n] }, k.extras.cookbooks).length).join(", ") || "No cookbook",
                          `${r.ingredients.length} ingredients`,
                          `${r.steps.length} steps`,
                          r.id ? "" : r.have ? "Already in Splooshly" : r.twice ? "In this file twice" : "",
                          label[r.state],
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>
    </FullScreen>
  );
}
