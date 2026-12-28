/** Shown on the new screens until the database update has been run. */
export default function DatabaseStep({ what, file = "2026-12-27_recipes_receipts_kroger.sql" }: { what: string; file?: string }) {
  return (
    <div className="card p-5">
      <h2 className="d m-0 text-lg font-extrabold">One database step first</h2>
      <p className="mt-2 text-sm leading-relaxed text-muted">
        {what} needs a small database update. In Supabase, open the SQL Editor, paste in <code className="break-all">supabase/migrations/{file}</code> from the
        project and run it, then pull down to refresh. Everything else in Splooshly keeps working in the meantime.
      </p>
    </div>
  );
}
