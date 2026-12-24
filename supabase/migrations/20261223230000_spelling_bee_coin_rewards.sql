begin;

create or replace function public.reward_spelling_bee_coins()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  multiplier_value numeric;
  reward_value integer;
  recent_rewards numeric;
  awarded_coins integer;
  now_value timestamptz := clock_timestamp();
begin
  if new.word is null
    or new.elapsed_ms <= 0
    or new.wpm <= 0
    or exists (
      select 1
      from public.user_bans
      where user_id = new.user_id and active = true
    ) then
    return new;
  end if;

  perform 1
  from public.coin_wallets
  where user_id = new.user_id
  for update;

  if not found then
    raise exception 'Coin wallet not found';
  end if;

  select global_multiplier
  into multiplier_value
  from public.coin_reward_config
  where singleton = true;

  if multiplier_value is null then
    raise exception 'Coin reward configuration is missing';
  end if;

  reward_value := least(
    12,
    floor(
      (
        1
        + char_length(new.word)::numeric / 4
        + least(new.wpm, 120) / 40
      ) * multiplier_value
    )::integer
  );

  select coalesce(sum(amount), 0)
  into recent_rewards
  from public.coin_transactions
  where user_id = new.user_id
    and direction = 'earned'
    and source = 'spelling-bee'
    and created_at >= now_value - interval '1 minute';

  awarded_coins := least(
    reward_value,
    greatest(0, 120 - recent_rewards)::integer
  );

  if awarded_coins > 0 then
    update public.coin_wallets
    set
      balance = balance + awarded_coins,
      updated_at = now_value
    where user_id = new.user_id;

    insert into public.coin_transactions (
      user_id,
      direction,
      amount,
      source
    )
    values (
      new.user_id,
      'earned',
      awarded_coins,
      'spelling-bee'
    );
  end if;

  return new;
end;
$$;

revoke all on function public.reward_spelling_bee_coins()
  from public, anon, authenticated;

drop trigger if exists reward_spelling_bee_coins_after_insert
  on public.spelling_results;
create trigger reward_spelling_bee_coins_after_insert
after insert on public.spelling_results
for each row execute function public.reward_spelling_bee_coins();

commit;
