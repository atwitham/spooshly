-- =============================================================================
-- Splooshly: recipe box, cookbooks, receipt import and Kroger (Dec 27, 2026)
--
-- SAFE TO RUN ON THE LIVE DATABASE:
--   * Only adds new tables and new empty columns. No item, usage or list
--     data is changed or deleted.
--   * One transaction: if anything fails, nothing changes.
--   * Safe to run twice.
--   * The app works before and after; the new screens switch on once it's run.
--
-- To undo it, run 2026-12-27_recipes_receipts_kroger_UNDO.sql.
--
-- How to run: Supabase > SQL Editor > New query > paste all > Run.
-- "drop policy" and "drop constraint" only remove rules this script then
-- recreates. If Supabase asks about RLS, choose "Run without RLS": this
-- script already turns it on for every table it creates.
-- =============================================================================

begin;

create table if not exists recipes (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households(id) on delete cascade,
  title text not null,
  source_url text,
  image_url text,
  servings text,
  total_minutes integer,
  ingredients jsonb not null default '[]'::jsonb,
  steps jsonb not null default '[]'::jsonb,
  notes text,
  added_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_recipes_household on recipes(household_id, created_at);

create table if not exists cookbooks (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households(id) on delete cascade,
  name text not null,
  color text not null default 'green',
  created_at timestamptz not null default now()
);
create index if not exists idx_cookbooks_household on cookbooks(household_id, created_at);

-- A recipe can be in several cookbooks. Deleting a cookbook keeps its recipes.
create table if not exists cookbook_recipes (
  cookbook_id uuid not null references cookbooks(id) on delete cascade,
  recipe_id uuid not null references recipes(id) on delete cascade,
  household_id uuid not null references households(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (cookbook_id, recipe_id)
);
create index if not exists idx_cookbook_recipes_household on cookbook_recipes(household_id);

-- Which Splooshly product an outside name means, as confirmed by a person.
-- product_id null = "not something we track, skip it".
create table if not exists name_matches (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households(id) on delete cascade,
  source text not null check (source in ('receipt','recipe')),
  raw_key text not null,
  product_id uuid references products(id) on delete cascade,
  updated_at timestamptz not null default now(),
  unique (household_id, source, raw_key)
);

-- The Kroger item picked for each thing on the list, so it's only picked once.
create table if not exists kroger_items (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households(id) on delete cascade,
  item_key text not null,
  upc text not null,
  description text not null,
  size text,
  image_url text,
  updated_at timestamptz not null default now(),
  unique (household_id, item_key)
);

alter table shopping_list add column if not exists kroger_sent_at timestamptz;
alter table household_settings add column if not exists staples text[];
alter table household_settings add column if not exists kroger_location_id text;
alter table household_settings add column if not exists kroger_location_name text;

alter table inventory_items drop constraint if exists inventory_items_source_check;
alter table inventory_items add constraint inventory_items_source_check
  check (source is null or source in ('manual','barcode','photo','shopping_list','receipt'));

drop trigger if exists trg_recipes_updated_at on recipes;
create trigger trg_recipes_updated_at before update on recipes
for each row execute function set_updated_at();

-- Access: each household only sees and changes its own rows.
alter table recipes enable row level security;
alter table cookbooks enable row level security;
alter table cookbook_recipes enable row level security;
alter table name_matches enable row level security;
alter table kroger_items enable row level security;

drop policy if exists "recipes own household" on recipes;
create policy "recipes own household" on recipes for all
  using (household_id in (select household_id from household_members where user_id = auth.uid()))
  with check (household_id in (select household_id from household_members where user_id = auth.uid()));
drop policy if exists "cookbooks own household" on cookbooks;
create policy "cookbooks own household" on cookbooks for all
  using (household_id in (select household_id from household_members where user_id = auth.uid()))
  with check (household_id in (select household_id from household_members where user_id = auth.uid()));
drop policy if exists "cookbook_recipes own household" on cookbook_recipes;
create policy "cookbook_recipes own household" on cookbook_recipes for all
  using (household_id in (select household_id from household_members where user_id = auth.uid()))
  with check (
    household_id in (select household_id from household_members where user_id = auth.uid())
    and exists (select 1 from cookbooks c where c.id = cookbook_id and c.household_id = cookbook_recipes.household_id)
    and exists (select 1 from recipes r where r.id = recipe_id and r.household_id = cookbook_recipes.household_id)
  );
drop policy if exists "name_matches own household" on name_matches;
create policy "name_matches own household" on name_matches for all
  using (household_id in (select household_id from household_members where user_id = auth.uid()))
  with check (household_id in (select household_id from household_members where user_id = auth.uid()));
drop policy if exists "kroger_items own household" on kroger_items;
create policy "kroger_items own household" on kroger_items for all
  using (household_id in (select household_id from household_members where user_id = auth.uid()))
  with check (household_id in (select household_id from household_members where user_id = auth.uid()));

revoke all on recipes, cookbooks, cookbook_recipes, name_matches, kroger_items from anon;
grant select, insert, update, delete on recipes, cookbooks, cookbook_recipes, name_matches, kroger_items to authenticated;

commit;

-- Tell the app's data API about the new tables right away.
notify pgrst, 'reload schema';

-- Check: this should list 5 tables.
select tablename as new_table from pg_tables
where schemaname = 'public' and tablename in ('recipes','cookbooks','cookbook_recipes','name_matches','kroger_items')
order by 1;
