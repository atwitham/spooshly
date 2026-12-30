-- =============================================================================
-- Splooshly: invites that work, and names and photos (Dec 30, 2026)
--
-- Only adds. Doesn't change or remove kitchen items, recipes, lists or logins.
-- Safe to run twice. 2026-12-30_invites_and_profiles_UNDO.sql takes it back.
--
-- Why: a new person had to tap a link in a confirmation email, and Supabase's
-- free email service only delivers to people on the project's own Supabase
-- team. So nobody else could finish signing up.
--
-- How it works now: each invite has a secret link. Signing up from that link,
-- with the email the invite was made for, confirms the email without a
-- message. Everyone else still has to confirm theirs.
-- =============================================================================

-- 1. A secret link for every invite, good for 30 days. The live database already
--    had a shorter token here (from Oct 29, never used by the app), so this
--    works from either start: every invite ends up with a 64-character one.
alter table public.household_invites add column if not exists token text;
alter table public.household_invites alter column token drop default;
alter table public.household_invites alter column token type text using token::text;
alter table public.household_invites alter column token
  set default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
update public.household_invites set token = default where length(token) is distinct from 64;
alter table public.household_invites alter column token set not null;
create unique index if not exists household_invites_token on public.household_invites (token);

-- 2. What the join page shows. Only someone holding the link can ask.
create or replace function public.invite_details(invite_token text)
returns table (status text, email text, name text, invited_by text, has_login boolean)
language sql
stable
security definer
set search_path = ''
as '
  select
    case
      when i.accepted_at is not null then ''used''
      when i.created_at < now() - interval ''30 days'' then ''expired''
      else ''open''
    end,
    i.email,
    i.display_name,
    m.display_name,
    exists (select 1 from auth.users u where lower(u.email) = lower(i.email) and u.email_confirmed_at is not null)
  from public.household_invites i
  left join public.household_members m on m.user_id = i.invited_by and m.household_id = i.household_id
  where i.token = invite_token and length(invite_token) = 64
';

-- 3. Signing up from an open invite confirms that one email.
create or replace function public.confirm_invited_signup()
returns trigger
language plpgsql
security definer
set search_path = ''
as '
begin
  if new.email_confirmed_at is null and exists (
    select 1 from public.household_invites i
    where i.token = new.raw_user_meta_data ->> ''invite_token''
      and lower(i.email) = lower(new.email)
      and i.accepted_at is null
      and i.created_at >= now() - interval ''30 days''
  ) then
    new.email_confirmed_at := now();
  end if;
  return new;
exception when others then
  -- Never stand in the way of a normal sign-up.
  return new;
end
';
drop trigger if exists confirm_invited_signup on auth.users;
create trigger confirm_invited_signup before insert on auth.users
  for each row execute function public.confirm_invited_signup();

-- 4. A sign-up that was started earlier but never confirmed would block the
--    invite. The link clears that one unfinished sign-up, never a real login.
create or replace function public.clear_unfinished_signup(invite_token text)
returns void
language sql
security definer
set search_path = ''
as '
  delete from auth.users u
  using public.household_invites i
  where i.token = invite_token
    and length(invite_token) = 64
    and i.accepted_at is null
    and i.created_at >= now() - interval ''30 days''
    and lower(u.email) = lower(i.email)
    and u.email_confirmed_at is null
    and u.last_sign_in_at is null
    and not exists (select 1 from public.household_members m where m.user_id = u.id)
';

-- 5. Joining: same rule as before (the invited email, and only someone who
--    isn't in a kitchen yet), but asking twice is harmless, and the name they
--    typed is used.
create or replace function public.accept_household_invite()
returns uuid
language plpgsql
security definer
set search_path = ''
as '
declare
  me uuid := auth.uid();
  inv record;
  home uuid;
begin
  if me is null then
    return null;
  end if;
  select household_id into home from public.household_members where user_id = me;
  if home is not null then
    return home;
  end if;
  select i.id, i.household_id, i.display_name, u.email, u.raw_user_meta_data into inv
  from public.household_invites i
  join auth.users u on u.id = me and u.email_confirmed_at is not null and lower(u.email) = lower(i.email)
  where i.accepted_at is null
  order by i.created_at desc
  limit 1
  for update of i;
  if inv.id is null then
    return null;
  end if;
  insert into public.household_members (user_id, household_id, display_name)
  values (me, inv.household_id, left(coalesce(nullif(trim(inv.raw_user_meta_data ->> ''display_name''), ''''), inv.display_name, split_part(inv.email, ''@'', 1)), 40))
  on conflict (user_id) do nothing;
  update public.household_invites set accepted_at = now(), accepted_by = me where id = inv.id;
  return (select household_id from public.household_members where user_id = me);
end
';

-- 6. Names and photos. People can change their own, and nobody else's.
alter table public.household_members add column if not exists avatar_url text;

create or replace function public.update_my_profile(new_name text, new_avatar text)
returns void
language plpgsql
security definer
set search_path = ''
as '
begin
  if length(trim(coalesce(new_name, ''''))) not between 1 and 40 then
    raise exception ''A name needs 1 to 40 characters.'';
  end if;
  update public.household_members m
  set display_name = trim(new_name), avatar_url = new_avatar
  where m.user_id = auth.uid()
    and (new_avatar is null or new_avatar like ''https://%/storage/v1/object/public/item-photos/'' || m.household_id || ''/%'');
  if not found then
    raise exception ''That didn''''t save.'';
  end if;
end
';

drop function if exists public.household_people();
create function public.household_people()
returns table (user_id uuid, display_name text, email text, is_me boolean, avatar_url text)
language sql
stable
security definer
set search_path = ''
as '
  select m.user_id, m.display_name, u.email::text, m.user_id = auth.uid(), m.avatar_url
  from public.household_members m
  join auth.users u on u.id = m.user_id
  where m.household_id in (select household_id from public.household_members where user_id = auth.uid())
  order by m.created_at
';

-- 7. Who may call what.
revoke all on function public.invite_details(text) from public;
revoke all on function public.clear_unfinished_signup(text) from public;
revoke all on function public.confirm_invited_signup() from public, anon, authenticated;
revoke all on function public.accept_household_invite() from public, anon;
revoke all on function public.update_my_profile(text, text) from public, anon;
revoke all on function public.household_people() from public, anon;
grant execute on function public.invite_details(text) to anon, authenticated;
grant execute on function public.clear_unfinished_signup(text) to anon, authenticated;
grant execute on function public.accept_household_invite() to authenticated;
grant execute on function public.update_my_profile(text, text) to authenticated;
grant execute on function public.household_people() to authenticated;
notify pgrst, 'reload schema';

-- Shows what's there afterwards: how many people and open invites, and the items as before.
select
  (select count(*) from public.household_members) as people,
  (select count(*) from public.household_invites where accepted_at is null) as open_invites,
  (select count(*) from public.inventory_items) as items,
  (select count(*) from public.recipes) as recipes,
  (select count(*) from pg_trigger where tgname = 'confirm_invited_signup') as invite_links_ready;
