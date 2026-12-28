-- Undoes 2026-12-27_recipes_receipts_kroger.sql.
-- WARNING: this permanently deletes saved recipes, cookbooks and remembered
-- matches. Kitchen items, usage history and the shopping list are not touched.
-- (Items added from a receipt stay; their "source" note becomes "shopping_list".)
begin;
drop table if exists cookbook_recipes;
drop table if exists cookbooks;
drop table if exists recipes;
drop table if exists name_matches;
drop table if exists kroger_items;
alter table shopping_list drop column if exists kroger_sent_at;
alter table household_settings drop column if exists staples;
alter table household_settings drop column if exists kroger_location_id;
alter table household_settings drop column if exists kroger_location_name;
update inventory_items set source = 'shopping_list' where source = 'receipt';
alter table inventory_items drop constraint if exists inventory_items_source_check;
alter table inventory_items add constraint inventory_items_source_check
  check (source is null or source in ('manual','barcode','photo','shopping_list'));
commit;
notify pgrst, 'reload schema';
