begin;

create table if not exists public.player_event_bundle_claims (
  user_id uuid not null references public.profiles(id) on delete cascade,
  bundle_code text not null,
  claimed_at timestamptz not null default now(),
  primary key (user_id, bundle_code)
);

alter table public.player_event_bundle_claims enable row level security;

drop policy if exists "Users read their event bundle claims"
  on public.player_event_bundle_claims;
create policy "Users read their event bundle claims"
  on public.player_event_bundle_claims
  for select
  to authenticated
  using (user_id = (select auth.uid()));

revoke all on public.player_event_bundle_claims
  from public, anon, authenticated;
grant select on public.player_event_bundle_claims to authenticated;

create or replace function public.claim_christmas_bundle()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  uid uuid := auth.uid();
  gradients_owned boolean;
  loadout_slots_owned integer;
  claimed_user uuid;
begin
  if uid is null then
    raise exception 'Authentication required';
  end if;

  select font_gradients, loadout_slots
  into gradients_owned, loadout_slots_owned
  from public.player_visual_upgrades
  where user_id = uid
  for update;

  if not found then
    raise exception 'Unlock Font Gradients and at least one loadout first';
  end if;

  if not gradients_owned or loadout_slots_owned < 1 then
    raise exception 'Unlock Font Gradients and at least one loadout first';
  end if;

  insert into public.player_event_bundle_claims (user_id, bundle_code)
  values (uid, 'christmas-2026')
  on conflict (user_id, bundle_code) do nothing
  returning user_id into claimed_user;

  if not found then
    raise exception 'Christmas bundle already claimed';
  end if;

  insert into public.player_font_inventory (user_id, font_code)
  select uid, available.font_code
  from unnest(array['consolas']::text[]) as available(font_code)
  where not exists (
    select 1
    from public.player_font_inventory owned
    where owned.user_id = uid
      and owned.font_code = available.font_code
  );

  insert into public.player_color_inventory (user_id, color_code)
  select uid, available.color_code
  from unnest(array['burgundy', 'rose', 'emerald']::text[])
    as available(color_code)
  where not exists (
    select 1
    from public.player_color_inventory owned
    where owned.user_id = uid
      and owned.color_code = available.color_code
  );

  return jsonb_build_object(
    'bundle_code', 'christmas-2026',
    'color_codes', array['burgundy', 'rose', 'emerald'],
    'font_codes', array['consolas']
  );
end;
$$;

revoke all on function public.claim_christmas_bundle()
  from public, anon, authenticated;
grant execute on function public.claim_christmas_bundle() to authenticated;

notify pgrst, 'reload schema';

commit;
