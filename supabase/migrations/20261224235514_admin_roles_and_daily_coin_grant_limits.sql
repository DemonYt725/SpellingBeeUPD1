begin;

create table if not exists public.user_admin_roles (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  granted_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.user_admin_roles enable row level security;
revoke all on public.user_admin_roles from public, anon, authenticated;

create table if not exists public.admin_coin_grant_usage (
  coin_transaction_id uuid primary key
    references public.coin_transactions(id) on delete cascade,
  admin_user_id uuid not null
    references public.profiles(id) on delete cascade,
  amount bigint not null check (amount > 0),
  created_at timestamptz not null
);

create index if not exists admin_coin_grant_usage_admin_created_idx
  on public.admin_coin_grant_usage (admin_user_id, created_at desc);

alter table public.admin_coin_grant_usage enable row level security;
revoke all on public.admin_coin_grant_usage from public, anon, authenticated;

do $$
declare
  owner_count integer;
  legacy_grant_count integer;
  owner_id uuid;
  grant_day_start timestamptz :=
    date_trunc('day', now() at time zone 'UTC') at time zone 'UTC';
  grant_day_end timestamptz :=
    (date_trunc('day', now() at time zone 'UTC') + interval '1 day')
      at time zone 'UTC';
begin
  select count(*)::integer
  into owner_count
  from public.profiles profiles
  where profiles.is_owner is true;

  select count(*)::integer
  into legacy_grant_count
  from public.coin_transactions transactions
  where transactions.direction = 'earned'
    and transactions.source = 'admin-grant'
    and transactions.created_at >= grant_day_start
    and transactions.created_at < grant_day_end;

  if legacy_grant_count > 0 and owner_count <> 1 then
    raise exception
      'Cannot attribute today''s existing admin grants to a single owner';
  end if;

  if legacy_grant_count > 0 then
    select profiles.id
    into owner_id
    from public.profiles profiles
    where profiles.is_owner is true
    limit 1;

    insert into public.admin_coin_grant_usage (
      coin_transaction_id,
      admin_user_id,
      amount,
      created_at
    )
    select
      transactions.id,
      owner_id,
      transactions.amount,
      transactions.created_at
    from public.coin_transactions transactions
    where transactions.direction = 'earned'
      and transactions.source = 'admin-grant'
      and transactions.created_at >= grant_day_start
      and transactions.created_at < grant_day_end
    on conflict (coin_transaction_id) do nothing;
  end if;
end;
$$;

create or replace function public.has_admin_panel_access()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.profiles profiles
    where profiles.id = auth.uid()
      and profiles.is_owner is true
  ) or exists (
    select 1
    from public.user_admin_roles roles
    where roles.user_id = auth.uid()
  );
$$;

revoke all on function public.has_admin_panel_access()
  from public, anon, authenticated;

create or replace function public.get_current_admin_status()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select public.has_admin_panel_access();
$$;

revoke all on function public.get_current_admin_status()
  from public, anon, authenticated;
grant execute on function public.get_current_admin_status()
  to authenticated;

create or replace function public.get_admin_users()
returns table (
  user_id uuid,
  username text,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if not exists (
    select 1
    from public.profiles profiles
    where profiles.id = auth.uid()
      and profiles.is_owner is true
  ) then
    raise exception 'Owner access required';
  end if;

  return query
  select profiles.id, profiles.username, roles.created_at
  from public.user_admin_roles roles
  join public.profiles profiles on profiles.id = roles.user_id
  where profiles.is_owner is distinct from true
  order by lower(profiles.username);
end;
$$;

revoke all on function public.get_admin_users()
  from public, anon, authenticated;
grant execute on function public.get_admin_users()
  to authenticated;

create or replace function public.admin_set_user_admin(
  p_username text,
  p_is_admin boolean
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  target_id uuid;
  target_is_owner boolean;
begin
  if not exists (
    select 1
    from public.profiles profiles
    where profiles.id = auth.uid()
      and profiles.is_owner is true
  ) then
    raise exception 'Owner access required';
  end if;

  if p_username is null or p_username = '' then
    raise exception 'An exact username is required';
  end if;

  if p_is_admin is null then
    raise exception 'Admin status is required';
  end if;

  select profiles.id, profiles.is_owner
  into target_id, target_is_owner
  from public.profiles profiles
  where profiles.username = p_username;

  if target_id is null then
    return false;
  end if;

  if target_is_owner is true then
    raise exception 'Owner accounts cannot be changed as administrators';
  end if;

  if p_is_admin then
    insert into public.user_admin_roles (user_id, granted_by)
    values (target_id, auth.uid())
    on conflict (user_id) do nothing;
  else
    delete from public.user_admin_roles
    where user_id = target_id;
  end if;

  return true;
end;
$$;

revoke all on function public.admin_set_user_admin(text, boolean)
  from public, anon, authenticated;
grant execute on function public.admin_set_user_admin(text, boolean)
  to authenticated;

create or replace function public.get_admin_coin_grant_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  grant_day_start timestamptz :=
    date_trunc('day', now() at time zone 'UTC') at time zone 'UTC';
  grant_day_end timestamptz :=
    (date_trunc('day', now() at time zone 'UTC') + interval '1 day')
      at time zone 'UTC';
  granted_today bigint;
begin
  if not public.has_admin_panel_access() then
    raise exception 'Admin access required';
  end if;

  select coalesce(sum(usage.amount), 0)::bigint
  into granted_today
  from public.admin_coin_grant_usage usage
  where usage.admin_user_id = auth.uid()
    and usage.created_at >= grant_day_start
    and usage.created_at < grant_day_end;

  return jsonb_build_object(
    'granted_today', granted_today,
    'remaining_today', greatest(0, 10000 - granted_today)
  );
end;
$$;

revoke all on function public.get_admin_coin_grant_status()
  from public, anon, authenticated;
grant execute on function public.get_admin_coin_grant_status()
  to authenticated;

create or replace function public.admin_grant_coins(
  p_username text,
  p_amount integer
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  target_id uuid;
  transaction_id uuid;
  grant_day_start timestamptz :=
    date_trunc('day', now() at time zone 'UTC') at time zone 'UTC';
  grant_day_end timestamptz :=
    (date_trunc('day', now() at time zone 'UTC') + interval '1 day')
      at time zone 'UTC';
  granted_today bigint;
begin
  if not public.has_admin_panel_access() then
    raise exception 'Admin access required';
  end if;

  if p_username is null or p_username = '' then
    raise exception 'An exact username is required';
  end if;

  if p_amount is null or p_amount not in (250, 500, 1000, 2500) then
    raise exception 'Invalid coin grant amount';
  end if;

  perform pg_advisory_xact_lock(61003, hashtext(auth.uid()::text));

  select coalesce(sum(usage.amount), 0)::bigint
  into granted_today
  from public.admin_coin_grant_usage usage
  where usage.admin_user_id = auth.uid()
    and usage.created_at >= grant_day_start
    and usage.created_at < grant_day_end;

  if granted_today + p_amount > 10000 then
    raise exception 'Daily coin grant limit is 10,000 coins';
  end if;

  select profiles.id
  into target_id
  from public.profiles profiles
  where profiles.username = p_username;

  if target_id is null then
    return false;
  end if;

  perform 1
  from public.coin_wallets wallets
  where wallets.user_id = target_id
  for update;

  if not found then
    raise exception 'Coin wallet not found';
  end if;

  update public.coin_wallets
  set
    balance = balance + p_amount,
    updated_at = clock_timestamp()
  where user_id = target_id;

  insert into public.coin_transactions (
    user_id,
    direction,
    amount,
    source
  )
  values (
    target_id,
    'earned',
    p_amount,
    'admin-grant'
  )
  returning id into transaction_id;

  insert into public.admin_coin_grant_usage (
    coin_transaction_id,
    admin_user_id,
    amount,
    created_at
  )
  values (
    transaction_id,
    auth.uid(),
    p_amount,
    now()
  );

  return true;
end;
$$;

revoke all on function public.admin_grant_coins(text, integer)
  from public, anon, authenticated;
grant execute on function public.admin_grant_coins(text, integer)
  to authenticated;

create or replace function public.get_banned_players(p_page integer)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  safe_page integer := greatest(1, coalesce(p_page, 1));
  page_count integer;
  items jsonb;
begin
  if not public.has_admin_panel_access() then
    raise exception 'Admin access required';
  end if;

  select greatest(
    1,
    ceil(count(*)::numeric / 5)::integer
  )
  into page_count
  from public.user_bans
  where active = true;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'username', page_items.username,
        'wpm', page_items.wpm,
        'word', page_items.word,
        'banned_at', page_items.banned_at,
        'is_admin', page_items.is_admin,
        'is_owner', page_items.is_owner
      )
      order by page_items.banned_at desc
    ),
    '[]'::jsonb
  )
  into items
  from (
    select
      bans.username,
      bans.wpm,
      bans.word,
      bans.banned_at,
      profiles.is_owner,
      exists (
        select 1
        from public.user_admin_roles roles
        where roles.user_id = profiles.id
      ) as is_admin
    from public.user_bans bans
    join public.profiles profiles on profiles.id = bans.user_id
    where bans.active = true
    order by bans.banned_at desc
    limit 5
    offset ((safe_page - 1) * 5)
  ) page_items;

  return jsonb_build_object(
    'items', items,
    'page', safe_page,
    'page_count', page_count
  );
end;
$$;

revoke all on function public.get_banned_players(integer)
  from public, anon, authenticated;
grant execute on function public.get_banned_players(integer)
  to authenticated;

create or replace function public.admin_ban_player(p_username text)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  caller_is_owner boolean;
  target_id uuid;
  target_is_owner boolean;
  target_is_admin boolean;
  target_username text;
begin
  select profiles.is_owner
  into caller_is_owner
  from public.profiles profiles
  where profiles.id = auth.uid();

  if not public.has_admin_panel_access() then
    raise exception 'Admin access required';
  end if;

  if p_username is null or p_username = '' then
    raise exception 'An exact username is required';
  end if;

  select
    profiles.id,
    profiles.username,
    profiles.is_owner,
    exists (
      select 1
      from public.user_admin_roles roles
      where roles.user_id = profiles.id
    )
  into target_id, target_username, target_is_owner, target_is_admin
  from public.profiles profiles
  where profiles.username = p_username;

  if target_id is null then
    return false;
  end if;

  if target_is_owner or target_id = auth.uid() then
    raise exception 'Owner accounts cannot be banned';
  end if;

  if target_is_admin and caller_is_owner is distinct from true then
    raise exception 'Admins cannot ban other administrators';
  end if;

  insert into public.user_bans (
    user_id,
    username,
    wpm,
    word,
    reason,
    active
  )
  values (
    target_id,
    target_username,
    0,
    'Manual ban',
    'Manually banned by an administrator',
    true
  )
  on conflict (user_id) do update
  set
    username = excluded.username,
    wpm = excluded.wpm,
    word = excluded.word,
    reason = excluded.reason,
    banned_at = now(),
    active = true,
    unbanned_at = null,
    unbanned_by = null;

  return true;
end;
$$;

revoke all on function public.admin_ban_player(text)
  from public, anon, authenticated;
grant execute on function public.admin_ban_player(text)
  to authenticated;

create or replace function public.admin_unban_player(p_username text)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  caller_is_owner boolean;
  target_id uuid;
  target_is_owner boolean;
  target_is_admin boolean;
begin
  select profiles.is_owner
  into caller_is_owner
  from public.profiles profiles
  where profiles.id = auth.uid();

  if not public.has_admin_panel_access() then
    raise exception 'Admin access required';
  end if;

  select
    profiles.id,
    profiles.is_owner,
    exists (
      select 1
      from public.user_admin_roles roles
      where roles.user_id = profiles.id
    )
  into target_id, target_is_owner, target_is_admin
  from public.profiles profiles
  where profiles.username = p_username;

  if target_id is null then
    return false;
  end if;

  if (target_is_owner or target_is_admin)
    and caller_is_owner is distinct from true then
    raise exception 'Only the owner can modify administrator bans';
  end if;

  update public.user_bans
  set
    active = false,
    unbanned_at = now(),
    unbanned_by = auth.uid()
  where user_id = target_id
    and active = true;

  return found;
end;
$$;

revoke all on function public.admin_unban_player(text)
  from public, anon, authenticated;
grant execute on function public.admin_unban_player(text)
  to authenticated;

create or replace function public.get_auto_ban_threshold_overrides()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
stable
as $$
declare
  overrides jsonb;
begin
  if not public.has_admin_panel_access() then
    raise exception 'Admin access required';
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'username', profiles.username,
        'threshold_wpm', thresholds.threshold_wpm,
        'updated_at', thresholds.updated_at
      )
      order by lower(profiles.username)
    ),
    '[]'::jsonb
  )
  into overrides
  from public.user_auto_ban_thresholds thresholds
  join public.profiles profiles
    on profiles.id = thresholds.user_id
  where thresholds.threshold_wpm <> 400;

  return overrides;
end;
$$;

revoke all on function public.get_auto_ban_threshold_overrides()
  from public, anon, authenticated;
grant execute on function public.get_auto_ban_threshold_overrides()
  to authenticated;

create or replace function public.admin_set_auto_ban_threshold(
  p_username text,
  p_threshold_wpm integer
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  target_id uuid;
  target_is_owner boolean;
begin
  if not public.has_admin_panel_access() then
    raise exception 'Admin access required';
  end if;

  if p_username is null or p_username = '' then
    raise exception 'An exact username is required';
  end if;

  if p_threshold_wpm is null
    or p_threshold_wpm not in (400, 500, 550, 600, 650, 700, 750, 800) then
    raise exception 'Invalid automatic-ban WPM threshold';
  end if;

  select profiles.id, profiles.is_owner
  into target_id, target_is_owner
  from public.profiles profiles
  where profiles.username = p_username;

  if target_id is null then
    return false;
  end if;

  if target_is_owner then
    raise exception 'Owner accounts are exempt from automatic bans';
  end if;

  if p_threshold_wpm = 400 then
    delete from public.user_auto_ban_thresholds
    where user_id = target_id;
    return true;
  end if;

  insert into public.user_auto_ban_thresholds (
    user_id,
    threshold_wpm,
    updated_at
  )
  values (
    target_id,
    p_threshold_wpm,
    now()
  )
  on conflict (user_id) do update
  set
    threshold_wpm = excluded.threshold_wpm,
    updated_at = now();

  return true;
end;
$$;

revoke all on function public.admin_set_auto_ban_threshold(text, integer)
  from public, anon, authenticated;
grant execute on function public.admin_set_auto_ban_threshold(text, integer)
  to authenticated;

notify pgrst, 'reload schema';

commit;
