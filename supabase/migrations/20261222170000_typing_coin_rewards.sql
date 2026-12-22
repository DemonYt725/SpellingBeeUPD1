begin;

create table if not exists public.coin_wallets (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  balance bigint not null default 0 check (balance >= 0),
  updated_at timestamptz not null default now()
);

create table if not exists public.coin_reward_config (
  singleton boolean primary key default true check (singleton),
  global_multiplier numeric(8, 3) not null default 1
    check (global_multiplier >= 0 and global_multiplier <= 10),
  updated_at timestamptz not null default now()
);

insert into public.coin_reward_config (singleton, global_multiplier)
values (true, 1)
on conflict (singleton) do nothing;

create table if not exists public.coin_typing_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  test_mode text not null check (test_mode in ('time', 'words')),
  amount integer not null check (amount > 0),
  started_at timestamptz not null,
  last_activity_at timestamptz not null,
  last_activity_count integer not null default 0
    check (last_activity_count >= 0),
  active_ms integer not null default 0
    check (active_ms >= 0 and active_ms <= 900000),
  status text not null default 'active'
    check (status in ('active', 'awarded', 'expired')),
  typing_result_id uuid unique
    references public.typing_results(id) on delete set null,
  coins_awarded integer not null default 0
    check (coins_awarded >= 0),
  created_at timestamptz not null default now(),
  completed_at timestamptz
);

create index if not exists coin_typing_sessions_user_created_idx
  on public.coin_typing_sessions (user_id, created_at desc);

create table if not exists public.coin_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  direction text not null check (direction in ('earned', 'spent')),
  amount bigint not null check (amount > 0),
  source text not null check (char_length(source) between 1 and 120),
  typing_session_id uuid unique
    references public.coin_typing_sessions(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists coin_transactions_user_created_idx
  on public.coin_transactions (user_id, created_at desc);

create or replace function public.create_coin_wallet_for_profile()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.coin_wallets (user_id)
  values (new.id)
  on conflict (user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists create_coin_wallet_after_profile_insert
  on public.profiles;
create trigger create_coin_wallet_after_profile_insert
after insert on public.profiles
for each row execute function public.create_coin_wallet_for_profile();

insert into public.coin_wallets (user_id)
select id
from public.profiles
on conflict (user_id) do nothing;

alter table public.coin_wallets enable row level security;
alter table public.coin_reward_config enable row level security;
alter table public.coin_typing_sessions enable row level security;
alter table public.coin_transactions enable row level security;

drop policy if exists "Users read their coin wallet"
  on public.coin_wallets;
create policy "Users read their coin wallet"
  on public.coin_wallets
  for select
  to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "Users read their coin transactions"
  on public.coin_transactions;
create policy "Users read their coin transactions"
  on public.coin_transactions
  for select
  to authenticated
  using (user_id = (select auth.uid()));

revoke all on public.coin_wallets from public, anon, authenticated;
grant select on public.coin_wallets to authenticated;
revoke all on public.coin_reward_config from public, anon, authenticated;
revoke all on public.coin_typing_sessions from public, anon, authenticated;
revoke all on public.coin_transactions from public, anon, authenticated;
grant select on public.coin_transactions to authenticated;

create or replace function public.start_coin_typing_test(
  p_test_mode text,
  p_amount integer
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  uid uuid := auth.uid();
  now_value timestamptz := clock_timestamp();
  prior_created_at timestamptz;
  session_id uuid;
begin
  if uid is null then
    raise exception 'Authentication required';
  end if;

  if not (
    (p_test_mode = 'time' and p_amount in (15, 30, 60))
    or (p_test_mode = 'words' and p_amount in (10, 25, 50, 100))
  ) then
    raise exception 'Unsupported typing test';
  end if;

  perform 1
  from public.coin_wallets
  where user_id = uid
  for update;

  if not found then
    raise exception 'Coin wallet not found';
  end if;

  update public.coin_typing_sessions
  set status = 'expired'
  where user_id = uid
    and status = 'active';

  select created_at
  into prior_created_at
  from public.coin_typing_sessions
  where user_id = uid
  order by created_at desc
  limit 1;

  if prior_created_at > now_value - interval '500 milliseconds' then
    raise exception 'Please wait before starting another rewarded test';
  end if;

  insert into public.coin_typing_sessions (
    user_id,
    test_mode,
    amount,
    started_at,
    last_activity_at
  )
  values (
    uid,
    p_test_mode,
    p_amount,
    now_value,
    now_value
  )
  returning id into session_id;

  return session_id;
end;
$$;

create or replace function public.record_coin_typing_activity(
  p_session_id uuid,
  p_activity_count integer
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  uid uuid := auth.uid();
  session_value public.coin_typing_sessions%rowtype;
  now_value timestamptz := clock_timestamp();
  activity_delta integer;
  elapsed_seconds numeric;
  credited_seconds numeric;
  minimum_activity integer;
begin
  if uid is null then
    raise exception 'Authentication required';
  end if;

  if p_activity_count is null or p_activity_count < 0 then
    raise exception 'Invalid typing activity count';
  end if;

  select *
  into session_value
  from public.coin_typing_sessions
  where id = p_session_id and user_id = uid
  for update;

  if not found or session_value.status <> 'active' then
    raise exception 'Typing reward session is not active';
  end if;

  if session_value.started_at < now_value - interval '30 minutes' then
    update public.coin_typing_sessions
    set status = 'expired'
    where id = p_session_id;
    return;
  end if;

  if p_activity_count <= session_value.last_activity_count then
    return;
  end if;

  activity_delta := p_activity_count - session_value.last_activity_count;
  if activity_delta > 200 then
    raise exception 'Typing activity count increased too quickly';
  end if;

  elapsed_seconds := greatest(
    0,
    extract(epoch from (now_value - session_value.last_activity_at))
  );
  credited_seconds := least(elapsed_seconds, 5);
  minimum_activity := greatest(1, ceil(credited_seconds / 2)::integer);

  update public.coin_typing_sessions
  set
    active_ms = least(
      900000,
      active_ms + case
        when activity_delta >= minimum_activity
          then floor(credited_seconds * 1000)::integer
        else 0
      end
    ),
    last_activity_count = p_activity_count,
    last_activity_at = now_value
  where id = p_session_id;
end;
$$;

create or replace function public.award_typing_coins(
  p_session_id uuid,
  p_typing_result_id uuid,
  p_activity_count integer
)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  uid uuid := auth.uid();
  session_value public.coin_typing_sessions%rowtype;
  result_value public.typing_results%rowtype;
  multiplier_value numeric;
  accuracy_value numeric;
  active_seconds numeric;
  base_coins integer;
  awarded_coins integer;
begin
  if uid is null then
    raise exception 'Authentication required';
  end if;

  perform 1
  from public.coin_wallets
  where user_id = uid
  for update;

  if not found then
    raise exception 'Coin wallet not found';
  end if;

  perform public.record_coin_typing_activity(
    p_session_id,
    p_activity_count
  );

  select *
  into session_value
  from public.coin_typing_sessions
  where id = p_session_id and user_id = uid
  for update;

  if not found or session_value.status <> 'active' then
    raise exception 'Typing reward session is invalid or already used';
  end if;

  select *
  into result_value
  from public.typing_results
  where id = p_typing_result_id and user_id = uid;

  if not found then
    raise exception 'Typing result not found';
  end if;

  if result_value.test_mode <> session_value.test_mode
    or result_value.amount <> session_value.amount
    or result_value.accuracy < 0
    or result_value.accuracy > 100
    or result_value.elapsed_ms <= 0
    or result_value.elapsed_ms > 1800000
    or result_value.created_at < session_value.started_at
    or result_value.created_at > session_value.started_at + interval '30 minutes' then
    raise exception 'Typing result does not match the reward session';
  end if;

  if result_value.correct_characters + result_value.incorrect_characters <= 0 then
    raise exception 'Typing result has no character activity';
  end if;

  accuracy_value := round(
    100.0 * result_value.correct_characters
    / (result_value.correct_characters + result_value.incorrect_characters),
    2
  );
  if result_value.accuracy <> accuracy_value then
    raise exception 'Typing result accuracy does not match its character totals';
  end if;

  select global_multiplier
  into multiplier_value
  from public.coin_reward_config
  where singleton = true;

  if multiplier_value is null then
    raise exception 'Coin reward configuration is missing';
  end if;

  active_seconds := least(
    session_value.active_ms::numeric / 1000,
    greatest(
      0,
      extract(epoch from (result_value.created_at - session_value.started_at))
    )
  );

  if accuracy_value < 50 or active_seconds <= 0 then
    awarded_coins := 0;
  else
    base_coins := floor(
      2 * active_seconds
      * ((accuracy_value - 50) / 50)
      * multiplier_value
    )::integer;
    awarded_coins := case
      when accuracy_value = 100
        then floor(base_coins * 1.5)::integer
      else base_coins
    end;
  end if;

  update public.coin_typing_sessions
  set
    status = 'awarded',
    typing_result_id = p_typing_result_id,
    coins_awarded = awarded_coins,
    completed_at = clock_timestamp()
  where id = p_session_id;

  if awarded_coins > 0 then
    update public.coin_wallets
    set
      balance = balance + awarded_coins,
      updated_at = clock_timestamp()
    where user_id = uid;

    insert into public.coin_transactions (
      user_id,
      direction,
      amount,
      source,
      typing_session_id
    )
    values (
      uid,
      'earned',
      awarded_coins,
      'typing-test',
      p_session_id
    );
  end if;

  return awarded_coins;
end;
$$;

create or replace function public.spend_coins(
  p_amount bigint,
  p_source text
)
returns bigint
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  uid uuid := auth.uid();
  current_balance bigint;
begin
  if uid is null then
    raise exception 'Authentication required';
  end if;

  if p_amount is null or p_amount <= 0 or p_amount > 1000000
    or p_source is null
    or char_length(btrim(p_source)) not between 1 and 120 then
    raise exception 'Invalid coin transaction';
  end if;

  select balance
  into current_balance
  from public.coin_wallets
  where user_id = uid
  for update;

  if not found then
    raise exception 'Coin wallet not found';
  end if;

  if current_balance < p_amount then
    raise exception 'Not enough coins';
  end if;

  update public.coin_wallets
  set
    balance = balance - p_amount,
    updated_at = clock_timestamp()
  where user_id = uid
  returning balance into current_balance;

  insert into public.coin_transactions (
    user_id,
    direction,
    amount,
    source
  )
  values (
    uid,
    'spent',
    p_amount,
    btrim(p_source)
  );

  return current_balance;
end;
$$;

create or replace function public.set_coin_reward_multiplier(
  p_multiplier numeric
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null or not exists (
    select 1
    from public.profiles
    where id = uid and is_owner = true
  ) then
    raise exception 'Owner access required';
  end if;

  if p_multiplier is null
    or p_multiplier < 0
    or p_multiplier > 10 then
    raise exception 'Coin multiplier must be between 0 and 10';
  end if;

  update public.coin_reward_config
  set
    global_multiplier = p_multiplier,
    updated_at = clock_timestamp()
  where singleton = true;
end;
$$;

revoke all on function public.create_coin_wallet_for_profile()
  from public, anon, authenticated;
revoke all on function public.start_coin_typing_test(text, integer)
  from public, anon, authenticated;
grant execute on function public.start_coin_typing_test(text, integer)
  to authenticated;
revoke all on function public.record_coin_typing_activity(uuid, integer)
  from public, anon, authenticated;
grant execute on function public.record_coin_typing_activity(uuid, integer)
  to authenticated;
revoke all on function public.award_typing_coins(uuid, uuid, integer)
  from public, anon, authenticated;
grant execute on function public.award_typing_coins(uuid, uuid, integer)
  to authenticated;
revoke all on function public.spend_coins(bigint, text)
  from public, anon, authenticated;
grant execute on function public.spend_coins(bigint, text)
  to authenticated;
revoke all on function public.set_coin_reward_multiplier(numeric)
  from public, anon, authenticated;
grant execute on function public.set_coin_reward_multiplier(numeric)
  to authenticated;

notify pgrst, 'reload schema';

commit;
