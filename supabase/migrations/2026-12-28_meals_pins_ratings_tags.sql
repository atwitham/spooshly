-- =============================================================================
-- Splooshly: meal plan, pinned and rated recipes, recipe tags, cookbook icons
-- (Dec 28, 2026)
--
-- SAFE TO RUN ON THE LIVE DATABASE:
--   * Adds one new table, three new columns on recipes and one on cookbooks.
--     No recipe, cookbook, item, usage or list data is changed or deleted.
--   * One transaction: if anything fails, nothing changes.
--   * Safe to run twice.
--   * The app works before and after; meal planning, pins, ratings, tags
--     and icons switch on once it's run.
--
-- Run 2026-12-27_recipes_receipts_kroger.sql first (done on Dec 27).
-- To undo it, run 2026-12-28_meals_pins_ratings_tags_UNDO.sql.
-- "drop policy" only removes a rule this script then recreates.
-- =============================================================================

begin;

alter table recipes add column if not exists pinned boolean not null default false;
alter table recipes add column if not exists rating smallint check (rating between 1 and 5);
alter table recipes add column if not exists tags text[] not null default '{}';
alter table cookbooks add column if not exists icon text;

-- One row per meal on the plan. "times" is how many times the recipe:
-- a recipe for 4 planned for 6 people is 1.5.
create table if not exists planned_meals (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households(id) on delete cascade,
  recipe_id uuid not null references recipes(id) on delete cascade,
  planned_for date not null,
  times numeric(7,4) not null default 1 check (times > 0 and times <= 100),
  cooked_at timestamptz,
  added_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists idx_planned_meals_household on planned_meals(household_id, planned_for);

-- Access: each household only sees and changes its own plan.
alter table planned_meals enable row level security;
drop policy if exists "planned_meals own household" on planned_meals;
create policy "planned_meals own household" on planned_meals for all
  using (household_id in (select household_id from household_members where user_id = auth.uid()))
  with check (
    household_id in (select household_id from household_members where user_id = auth.uid())
    and exists (select 1 from recipes r where r.id = recipe_id and r.household_id = planned_meals.household_id)
  );
revoke all on planned_meals from anon;
grant select, insert, update, delete on planned_meals to authenticated;

commit;

-- Tell the app's data API about the changes right away.
notify pgrst, 'reload schema';

-- Check: this should list 5 rows.
select table_name, column_name from information_schema.columns
where table_schema = 'public' and ((table_name = 'recipes' and column_name in ('pinned','rating','tags')) or (table_name = 'cookbooks' and column_name = 'icon') or (table_name = 'planned_meals' and column_name = 'planned_for'))
order by 1, 2;
