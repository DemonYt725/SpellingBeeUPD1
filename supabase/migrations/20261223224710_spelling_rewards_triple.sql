begin;

create or replace function public.record_spelling_word_before_daily_bonus(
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
  username_value text;
  owner_value boolean;
  normalized_word text;
  effective_wpm numeric;
  previous_wpm numeric;
  auto_ban_threshold integer;
  banned boolean := false;
  reason_value text;
  record_claimed boolean := false;
  valid_word boolean;
  letter_coins integer := 0;
  speed_bonus_coins integer := 0;
  completion_bonus integer := 0;
  base_coins integer := 0;
  coins_awarded integer := 0;
  recent_spelling_coins numeric;
begin
  if uid is null then
    raise exception 'Authentication required';
  end if;

  if p_elapsed_ms is null or p_elapsed_ms < 0 then
    raise exception 'Invalid spelling duration';
  end if;

  select username, is_owner
  into username_value, owner_value
  from public.profiles
  where id = uid;

  if username_value is null then
    raise exception 'Account profile not found';
  end if;

  if owner_value is distinct from true and exists (
    select 1
    from public.user_bans
    where user_id = uid
      and active = true
  ) then
    raise exception 'Account is banned';
  end if;

  if p_difficulty is null
    or p_difficulty not in (
      'beginner',
      'novice',
      'moderate',
      'advanced',
      'expert',
      'genius',
      'master'
    ) then
    raise exception 'Invalid spelling difficulty';
  end if;

  normalized_word := lower(btrim(coalesce(p_word, '')));
  if char_length(normalized_word) = 0
    or char_length(normalized_word) > 100 then
    raise exception 'Spelling word must be 1-100 characters';
  end if;

  select exists (
    select 1
    from public.spelling_dictionary_words dictionary
    cross join lateral unnest(dictionary.word_groups) as word_group(value)
    cross join lateral unnest(
      string_to_array(lower(word_group.value), '/')
    ) as spelling(word)
    where dictionary.difficulty = p_difficulty
      and spelling.word = normalized_word
  )
  into valid_word;

  if not valid_word then
    raise exception 'Word is not in the selected spelling difficulty';
  end if;

  effective_wpm := case
    when p_elapsed_ms > 0
      then char_length(normalized_word) * 12000.0 / p_elapsed_ms
    else 0
  end;

  select coalesce(
    (
      select thresholds.threshold_wpm
      from public.user_auto_ban_thresholds thresholds
      where thresholds.user_id = uid
    ),
    400
  )
  into auto_ban_threshold;

  if owner_value is distinct from true
    and effective_wpm >= auto_ban_threshold
    and char_length(normalized_word) >= 7 then
    banned := true;
    reason_value := format(
      'Exceeded %s WPM on a word with 7 or more letters',
      auto_ban_threshold
    );

    insert into public.user_bans (
      user_id,
      username,
      wpm,
      word,
      reason,
      active
    )
    values (
      uid,
      username_value,
      effective_wpm,
      normalized_word,
      reason_value,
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
  end if;

  insert into public.spelling_results (
    user_id,
    difficulty,
    challenge_length,
    word,
    wpm,
    words_typed,
    elapsed_ms
  )
  values (
    uid,
    p_difficulty,
    p_challenge_length,
    normalized_word,
    effective_wpm,
    1,
    p_elapsed_ms
  );

  update public.user_stats
  set
    spelling_words_typed = spelling_words_typed + 1,
    spelling_time_ms = spelling_time_ms + p_elapsed_ms,
    spelling_max_wpm = greatest(spelling_max_wpm, effective_wpm),
    spelling_total_wpm = spelling_total_wpm + effective_wpm,
    spelling_average_wpm =
      (spelling_total_wpm + effective_wpm) /
      (spelling_words_typed + 1)
  where user_id = uid;

  if not banned and p_elapsed_ms > 0 then
    perform 1
    from public.coin_wallets
    where user_id = uid
    for update;

    if not found then
      raise exception 'Coin wallet not found';
    end if;

    letter_coins := least(25, char_length(normalized_word)) * 3;
    speed_bonus_coins :=
      floor(least(effective_wpm, 120) / 40)::integer * 3;
    completion_bonus := 3;
    base_coins := least(
      87,
      letter_coins + speed_bonus_coins + completion_bonus
    );

    select coalesce(sum(amount), 0)
    into recent_spelling_coins
    from public.coin_transactions
    where user_id = uid
      and direction = 'earned'
      and source = 'spelling-bee'
      and created_at >= clock_timestamp() - interval '1 minute';

    coins_awarded := least(
      base_coins,
      greatest(0, 360 - recent_spelling_coins)::integer
    );

    if coins_awarded > 0 then
      update public.coin_wallets
      set
        balance = balance + coins_awarded,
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
        coins_awarded,
        'spelling-bee'
      );
    end if;
  end if;

  perform pg_advisory_xact_lock(hashtextextended(normalized_word, 0));

  select records.wpm
  into previous_wpm
  from public.spelling_word_records records
  where records.word = normalized_word
  for update;

  previous_wpm := coalesce(previous_wpm, 0);

  insert into public.spelling_word_records as current_record (
    word,
    user_id,
    wpm,
    claimed_at
  )
  values (
    normalized_word,
    uid,
    effective_wpm,
    now()
  )
  on conflict (word) do update
  set
    user_id = excluded.user_id,
    wpm = excluded.wpm,
    claimed_at = now()
  where excluded.wpm > current_record.wpm
  returning true into record_claimed;

  record_claimed := found;

  if record_claimed then
    insert into public.chat_messages (
      user_id,
      username,
      kind,
      body
    )
    values (
      uid,
      username_value,
      'wpm',
      format(
        '[SERVER] %s has just claimed a WR on %s (%s -> %s WPM)',
        username_value,
        normalized_word,
        trim_scale(round(previous_wpm, 1)),
        trim_scale(round(effective_wpm, 1))
      )
    );
  elsif effective_wpm >= 300 then
    insert into public.chat_messages (
      user_id,
      username,
      kind,
      body
    )
    values (
      uid,
      username_value,
      'wpm',
      format(
        '[SERVER] %s typed %s at %s WPM',
        username_value,
        normalized_word,
        round(effective_wpm, 1)
      )
    );
  end if;

  return jsonb_build_object(
    'banned', banned,
    'wpm', effective_wpm,
    'word', normalized_word,
    'reason', reason_value,
    'world_record_claimed', record_claimed,
    'coins_awarded', coins_awarded,
    'base_coins', base_coins,
    'word_length', char_length(normalized_word),
    'letter_coins', letter_coins,
    'speed_bonus_coins', speed_bonus_coins,
    'completion_bonus', completion_bonus,
    'reward_limited', coins_awarded < base_coins
  );
end;
$$;

notify pgrst, 'reload schema';

commit;
