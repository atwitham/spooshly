-- =============================================================================
-- Splooshly: who made a recipe (Dec 31, 2026)
--
-- SAFE TO RUN ON THE LIVE DATABASE:
--   * Adds one optional column to recipes. No recipe or other data is
--     changed or deleted, and every saved recipe starts with it empty.
--   * One transaction: if anything fails, nothing changes.
--   * Safe to run twice.
--   * The app works before and after; "Recipe by" shows once it's run.
--
-- To undo it, run 2026-12-31_recipe_credit_UNDO.sql.
-- =============================================================================

begin;
alter table recipes add column if not exists credit text check (char_length(credit) <= 120);
commit;

-- Tell the app's data API about the change right away.
notify pgrst, 'reload schema';

-- Check: this should list 1 row.
select table_name, column_name from information_schema.columns
where table_schema = 'public' and table_name = 'recipes' and column_name = 'credit';
