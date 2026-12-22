begin;

drop function public.award_typing_coins(uuid, uuid, integer);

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
  session_value public.coin_typing_sessions%rowtype;
  result_value public.typing_results%rowtype;
  multiplier_value numeric;
  accuracy_value numeric;
  active_seconds numeric;
  base_coins integer := 0;
  awarded_coins integer := 0;
  perfect_bonus integer := 0;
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

  if accuracy_value >= 50 and active_seconds > 0 then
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
    perfect_bonus := awarded_coins - base_coins;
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

  return jsonb_build_object(
    'coins_awarded', awarded_coins,
    'active_seconds', active_seconds,
    'accuracy', accuracy_value,
    'multiplier', multiplier_value,
    'base_coins', base_coins,
    'perfect_bonus', perfect_bonus
  );
end;
$$;

revoke all on function public.award_typing_coins(uuid, uuid, integer)
  from public, anon, authenticated;
grant execute on function public.award_typing_coins(uuid, uuid, integer)
  to authenticated;

notify pgrst, 'reload schema';

commit;
