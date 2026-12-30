-- Takes back 2026-12-30_invites_and_profiles.sql. People who joined stay in the
-- kitchen; names they chose stay, their photos are forgotten.
drop trigger if exists confirm_invited_signup on auth.users;
drop function if exists public.confirm_invited_signup();
drop function if exists public.invite_details(text);
drop function if exists public.clear_unfinished_signup(text);
drop function if exists public.update_my_profile(text, text);
drop function if exists public.household_people();
alter table public.household_members drop column if exists avatar_url;
drop index if exists public.household_invites_token;
alter table public.household_invites drop column if exists token;

-- The two functions as they were on Oct 29.
create or replace function public.accept_household_invite()
returns uuid
language sql
security definer
set search_path = public
as '
  with inv as (
    select id, household_id, display_name
    from household_invites
    where accepted_at is null
      and lower(email) = lower(auth.jwt() ->> ''email'')
      and not exists (select 1 from household_members where user_id = auth.uid())
    order by created_at desc
    limit 1
  ),
  joined as (
    insert into household_members (user_id, household_id, display_name)
    select auth.uid(), household_id, coalesce(display_name, split_part(auth.jwt() ->> ''email'', ''@'', 1))
    from inv
    returning household_id
  ),
  marked as (
    update household_invites
    set accepted_at = now(), accepted_by = auth.uid()
    where id in (select id from inv)
    returning id
  )
  select household_id from joined
';

-- Lists everyone in your household (names and emails) for Settings.
create or replace function public.household_people()
returns table (user_id uuid, display_name text, email text, is_me boolean)
language sql
stable
security definer
set search_path = public
as '
  select m.user_id, m.display_name, u.email::text, m.user_id = auth.uid()
  from household_members m
  join auth.users u on u.id = m.user_id
  where m.household_id in (select household_id from household_members where user_id = auth.uid())
  order by m.created_at
';

revoke all on function public.accept_household_invite() from public, anon;
revoke all on function public.household_people() from public, anon;
grant execute on function public.accept_household_invite() to authenticated;
grant execute on function public.household_people() to authenticated;
notify pgrst, 'reload schema';
