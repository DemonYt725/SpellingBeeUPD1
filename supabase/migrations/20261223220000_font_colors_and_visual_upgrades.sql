begin;

create table if not exists public.player_color_inventory (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  color_code text not null check (
    color_code in (
      'emerald',
      'sky',
      'violet',
      'rose',
      'red',
      'gold',
      'orange',
      'aqua',
      'blue',
      'indigo',
      'fuchsia',
      'pink',
      'lime',
      'teal',
      'lavender',
      'white'
    )
  ),
  acquired_at timestamptz not null default now(),
  unique (user_id, color_code)
);

create table if not exists public.player_visual_upgrades (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  font_gradients boolean not null default false,
  gradient_slot_bonus smallint not null default 0
    check (gradient_slot_bonus between 0 and 2),
  loadout_slots smallint not null default 0
    check (loadout_slots between 0 and 7),
  updated_at timestamptz not null default now()
);

alter table public.player_color_inventory enable row level security;
alter table public.player_visual_upgrades enable row level security;

drop policy if exists "Users read their color inventory"
  on public.player_color_inventory;
create policy "Users read their color inventory"
  on public.player_color_inventory
  for select
  to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "Users read their visual upgrades"
  on public.player_visual_upgrades;
create policy "Users read their visual upgrades"
  on public.player_visual_upgrades
  for select
  to authenticated
  using (user_id = (select auth.uid()));

revoke all on public.player_color_inventory
  from public, anon, authenticated;
grant select on public.player_color_inventory to authenticated;
revoke all on public.player_visual_upgrades
  from public, anon, authenticated;
grant select on public.player_visual_upgrades to authenticated;

create or replace function public.buy_color_crate()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  uid uuid := auth.uid();
  current_balance bigint;
  chosen_color text;
  inventory_id uuid;
  available_colors text[] := array[
    'emerald',
    'sky',
    'violet',
    'rose',
    'red',
    'gold',
    'orange',
    'aqua',
    'blue',
    'indigo',
    'fuchsia',
    'pink',
    'lime',
    'teal',
    'lavender',
    'white'
  ];
begin
  if uid is null then
    raise exception 'Authentication required';
  end if;

  select balance
  into current_balance
  from public.coin_wallets
  where user_id = uid
  for update;

  if not found then
    raise exception 'Coin wallet not found';
  end if;
  if current_balance < 1000 then
    raise exception 'Not enough coins';
  end if;

  select available.color_code
  into chosen_color
  from unnest(available_colors) as available(color_code)
  where not exists (
    select 1
    from public.player_color_inventory owned
    where owned.user_id = uid
      and owned.color_code = available.color_code
  )
  order by random()
  limit 1;

  if chosen_color is null then
    raise exception 'All font colors have already been unlocked';
  end if;

  update public.coin_wallets
  set balance = balance - 1000, updated_at = clock_timestamp()
  where user_id = uid;

  insert into public.coin_transactions (user_id, direction, amount, source)
  values (uid, 'spent', 1000, 'font-color-crate');

  insert into public.player_color_inventory (user_id, color_code)
  values (uid, chosen_color)
  returning id into inventory_id;

  return jsonb_build_object('id', inventory_id, 'color_code', chosen_color);
end;
$$;

create or replace function public.buy_visual_upgrade(p_upgrade_code text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  uid uuid := auth.uid();
  current_balance bigint;
  upgrade_state public.player_visual_upgrades%rowtype;
  upgrade_cost bigint;
begin
  if uid is null then
    raise exception 'Authentication required';
  end if;

  select balance
  into current_balance
  from public.coin_wallets
  where user_id = uid
  for update;

  if not found then
    raise exception 'Coin wallet not found';
  end if;

  insert into public.player_visual_upgrades (user_id)
  values (uid)
  on conflict (user_id) do nothing;

  select *
  into upgrade_state
  from public.player_visual_upgrades
  where user_id = uid
  for update;

  case p_upgrade_code
    when 'font-gradients' then
      if upgrade_state.font_gradients then
        raise exception 'Font Gradients are already unlocked';
      end if;
      upgrade_cost := 5000;
      upgrade_state.font_gradients := true;
    when 'gradient-slot-1' then
      if not upgrade_state.font_gradients
        or upgrade_state.gradient_slot_bonus <> 0 then
        raise exception 'This gradient slot upgrade is not available';
      end if;
      upgrade_cost := 5000;
      upgrade_state.gradient_slot_bonus := 1;
    when 'gradient-slot-2' then
      if not upgrade_state.font_gradients
        or upgrade_state.gradient_slot_bonus <> 1 then
        raise exception 'This gradient slot upgrade is not available';
      end if;
      upgrade_cost := 25000;
      upgrade_state.gradient_slot_bonus := 2;
    when 'loadouts' then
      if not upgrade_state.font_gradients
        or upgrade_state.loadout_slots >= 7 then
        raise exception 'This loadout upgrade is not available';
      end if;
      upgrade_cost := 10000;
      upgrade_state.loadout_slots :=
        case
          when upgrade_state.loadout_slots = 0 then 2
          else upgrade_state.loadout_slots + 1
        end;
    else
      raise exception 'Unknown visual upgrade';
  end case;

  if current_balance < upgrade_cost then
    raise exception 'Not enough coins';
  end if;

  update public.coin_wallets
  set balance = balance - upgrade_cost, updated_at = clock_timestamp()
  where user_id = uid;

  insert into public.coin_transactions (user_id, direction, amount, source)
  values (uid, 'spent', upgrade_cost, 'visual-upgrade:' || p_upgrade_code);

  update public.player_visual_upgrades
  set
    font_gradients = upgrade_state.font_gradients,
    gradient_slot_bonus = upgrade_state.gradient_slot_bonus,
    loadout_slots = upgrade_state.loadout_slots,
    updated_at = clock_timestamp()
  where user_id = uid
  returning * into upgrade_state;

  return to_jsonb(upgrade_state);
end;
$$;

revoke all on function public.buy_color_crate()
  from public, anon, authenticated;
grant execute on function public.buy_color_crate() to authenticated;
revoke all on function public.buy_visual_upgrade(text)
  from public, anon, authenticated;
grant execute on function public.buy_visual_upgrade(text) to authenticated;

notify pgrst, 'reload schema';

commit;
