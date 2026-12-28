-- Undoes 2026-12-28_meals_pins_ratings_tags.sql.
-- WARNING: this permanently deletes the meal plan and every pin, rating,
-- tag and cookbook icon choice. Recipes, cookbooks and kitchen items are not touched.
begin;
drop table if exists planned_meals;
alter table recipes drop column if exists pinned;
alter table recipes drop column if exists rating;
alter table recipes drop column if exists tags;
alter table cookbooks drop column if exists icon;
commit;
notify pgrst, 'reload schema';
