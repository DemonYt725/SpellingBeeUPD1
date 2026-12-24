begin;

create table if not exists public.daily_test_coin_claims (
  user_id uuid not null references public.profiles(id) on delete cascade,
  claim_day date not null,
  mode text not null check (mode in ('typing', 'spelling')),
  coins_awarded integer not null default 500 check (coins_awarded = 500),
  created_at timestamptz not null default now(),
  primary key (user_id, claim_day, mode)
);

alter table public.daily_test_coin_claims enable row level security;
revoke all on public.daily_test_coin_claims from public, anon, authenticated;

create function public.award_daily_test_bonus(p_mode text)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  uid uuid := auth.uid();
  claim_day_value date := (clock_timestamp() at time zone 'UTC')::date;
  awarded_coins integer;
begin
  if uid is null then
    raise exception 'Authentication required';
  end if;

  if p_mode not in ('typing', 'spelling') then
    raise exception 'Invalid daily reward mode';
  end if;

  perform 1
  from public.coin_wallets
  where user_id = uid
  for update;

  if not found then
    raise exception 'Coin wallet not found';
  end if;

  insert into public.daily_test_coin_claims (
    user_id,
    claim_day,
    mode
  )
  values (
    uid,
    claim_day_value,
    p_mode
  )
  on conflict (user_id, claim_day, mode) do nothing
  returning coins_awarded into awarded_coins;

  if not found then
    return 0;
  end if;

  update public.coin_wallets
  set
    balance = balance + awarded_coins,
    updated_at = clock_timestamp()
  where user_id = uid;

  insert into public.coin_transactions (
    user_id,
    direction,
    amount,
    source
  )
  values (
    uid,
    'earned',
    awarded_coins,
    'daily-first-' || p_mode
  );

  return awarded_coins;
end;
$$;

revoke all on function public.award_daily_test_bonus(text)
  from public, anon, authenticated;

alter function public.award_typing_coins(uuid, uuid, integer)
  rename to award_typing_coins_before_daily_bonus;
revoke all on function public.award_typing_coins_before_daily_bonus(
  uuid, uuid, integer
) from public, anon, authenticated;

create function public.award_typing_coins(
  p_session_id uuid,
  p_typing_result_id uuid,
  p_activity_count integer
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  uid uuid := auth.uid();
  base_result jsonb;
  base_coins integer;
  daily_bonus integer;
begin
  if uid is null then
    raise exception 'Authentication required';
  end if;

  base_result := public.award_typing_coins_before_daily_bonus(
    p_session_id,
    p_typing_result_id,
    p_activity_count
  );
  base_coins := coalesce((base_result ->> 'coins_awarded')::integer, 0);
  daily_bonus := public.award_daily_test_bonus('typing');

  if daily_bonus > 0 then
    update public.coin_typing_sessions
    set coins_awarded = coins_awarded + daily_bonus
    where id = p_session_id and user_id = uid;
  end if;

  return base_result || jsonb_build_object(
    'coins_awarded', base_coins + daily_bonus,
    'daily_bonus', daily_bonus
  );
end;
$$;

revoke all on function public.award_typing_coins(uuid, uuid, integer)
  from public, anon, authenticated;
grant execute on function public.award_typing_coins(uuid, uuid, integer)
  to authenticated;

alter function public.record_spelling_word(
  text, integer, text, numeric, bigint
) rename to record_spelling_word_before_daily_bonus;
revoke all on function public.record_spelling_word_before_daily_bonus(
  text, integer, text, numeric, bigint
) from public, anon, authenticated;

create function public.record_spelling_word(
  p_difficulty text,
  p_challenge_length integer,
  p_word text,
  p_wpm numeric,
  p_elapsed_ms bigint
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  uid uuid := auth.uid();
  base_result jsonb;
  base_coins integer;
  daily_bonus integer := 0;
begin
  if uid is null then
    raise exception 'Authentication required';
  end if;

  base_result := public.record_spelling_word_before_daily_bonus(
    p_difficulty,
    p_challenge_length,
    p_word,
    p_wpm,
    p_elapsed_ms
  );
  base_coins := coalesce((base_result ->> 'coins_awarded')::integer, 0);

  if not coalesce((base_result ->> 'banned')::boolean, false)
    and p_elapsed_ms > 0 then
    daily_bonus := public.award_daily_test_bonus('spelling');
  end if;

  return base_result || jsonb_build_object(
    'coins_awarded', base_coins + daily_bonus,
    'daily_bonus', daily_bonus
  );
end;
$$;

revoke all on function public.record_spelling_word(
  text, integer, text, numeric, bigint
) from public, anon, authenticated;
grant execute on function public.record_spelling_word(
  text, integer, text, numeric, bigint
) to authenticated;

notify pgrst, 'reload schema';

commit;
