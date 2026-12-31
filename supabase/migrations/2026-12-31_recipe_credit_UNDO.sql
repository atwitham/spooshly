-- Undoes 2026-12-31_recipe_credit.sql.
-- WARNING: this permanently deletes every "Recipe by" name. Recipes, their
-- links and everything else are not touched.
begin;
alter table recipes drop column if exists credit;
commit;
notify pgrst, 'reload schema';
