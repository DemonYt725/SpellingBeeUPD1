begin;

create table if not exists public.user_auto_ban_thresholds (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  threshold_wpm integer not null check (
    threshold_wpm in (400, 500, 550, 600, 650, 700, 750, 800)
  ),
  updated_at timestamptz not null default now()
);

alter table public.user_auto_ban_thresholds enable row level security;
revoke all on public.user_auto_ban_thresholds from public, anon, authenticated;

update public.user_bans bans
set
  active = false,
  unbanned_at = coalesce(bans.unbanned_at, now()),
  unbanned_by = null
from public.profiles profiles
where profiles.id = bans.user_id
  and profiles.is_owner = true
  and bans.active = true;

create or replace function public.record_typing_result(
  p_test_mode text,
  p_amount integer,
  p_words_typed integer,
  p_wpm numeric,
  p_raw_wpm numeric,
  p_accuracy numeric,
  p_consistency numeric,
  p_correct_characters integer,
  p_incorrect_characters integer,
  p_elapsed_ms bigint
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  uid uuid := auth.uid();
  result_id uuid;
begin
  if uid is null then
    raise exception 'Authentication required';
  end if;

  if not exists (
    select 1
    from public.profiles
    where id = uid
      and is_owner = true
  ) and exists (
    select 1
    from public.user_bans
    where user_id = uid
      and active = true
  ) then
    raise exception 'Account is banned';
  end if;

  if p_words_typed is null
    or p_words_typed < 0
    or (p_test_mode = 'words' and p_words_typed > p_amount) then
    raise exception 'Invalid correct words typed count';
  end if;

  insert into public.typing_results (
    user_id,
    test_mode,
    amount,
    words_typed,
    correct_words_typed,
    wpm,
    raw_wpm,
    accuracy,
    consistency,
    correct_characters,
    incorrect_characters,
    elapsed_ms
  )
  values (
    uid,
    p_test_mode,
    p_amount,
    p_words_typed,
    p_words_typed,
    p_wpm,
    p_raw_wpm,
    p_accuracy,
    p_consistency,
    p_correct_characters,
    p_incorrect_characters,
    p_elapsed_ms
  )
  returning id into result_id;

  update public.user_stats
  set
    typing_tests_completed = typing_tests_completed + 1,
    typing_words_typed = typing_words_typed + p_words_typed,
    typing_time_ms = typing_time_ms + p_elapsed_ms,
    typing_max_wpm = greatest(typing_max_wpm, p_wpm),
    typing_total_wpm = typing_total_wpm + p_wpm,
    typing_average_wpm =
      (typing_total_wpm + p_wpm) / (typing_tests_completed + 1)
  where user_id = uid;

  return result_id;
end;
$$;

create or replace function public.record_spelling_word(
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
  auto_ban_threshold integer;
  banned boolean := false;
  reason_value text;
  record_claimed boolean := false;
  valid_word boolean;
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
        '[SERVER] %s has just claimed a WR on %s',
        username_value,
        normalized_word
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
    'world_record_claimed', record_claimed
  );
end;
$$;

create or replace function public.get_current_ban()
returns jsonb
language sql
security definer
set search_path = public, pg_temp
stable
as $$
  select case
    when exists (
      select 1
      from public.profiles
      where id = auth.uid()
        and is_owner = true
    ) then null
    else (
      select jsonb_build_object(
        'username', username,
        'wpm', wpm,
        'word', word,
        'reason', reason,
        'banned_at', banned_at
      )
      from public.user_bans
      where user_id = auth.uid()
        and active = true
      limit 1
    )
  end;
$$;

create or replace function public.get_auto_ban_threshold_overrides()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
stable
as $$
declare
  is_owner_value boolean;
  overrides jsonb;
begin
  select is_owner
  into is_owner_value
  from public.profiles
  where id = auth.uid();

  if is_owner_value is distinct from true then
    raise exception 'Owner access required';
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
    on profiles.id = thresholds.user_id;

  return overrides;
end;
$$;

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
  is_owner_value boolean;
  target_id uuid;
  target_is_owner boolean;
begin
  select is_owner
  into is_owner_value
  from public.profiles
  where id = auth.uid();

  if is_owner_value is distinct from true then
    raise exception 'Owner access required';
  end if;

  if p_username is null or p_username = '' then
    raise exception 'An exact username is required';
  end if;

  if p_threshold_wpm is null
    or p_threshold_wpm not in (400, 500, 550, 600, 650, 700, 750, 800) then
    raise exception 'Invalid automatic-ban WPM threshold';
  end if;

  select id, is_owner
  into target_id, target_is_owner
  from public.profiles
  where username = p_username;

  if target_id is null then
    return false;
  end if;

  if target_is_owner then
    raise exception 'Owner accounts are exempt from automatic bans';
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

revoke all on function public.record_typing_result(
  text, integer, integer, numeric, numeric, numeric, numeric,
  integer, integer, bigint
) from public, anon, authenticated;
grant execute on function public.record_typing_result(
  text, integer, integer, numeric, numeric, numeric, numeric,
  integer, integer, bigint
) to authenticated;

revoke all on function public.record_spelling_word(
  text, integer, text, numeric, bigint
) from public, anon, authenticated;
grant execute on function public.record_spelling_word(
  text, integer, text, numeric, bigint
) to authenticated;

revoke all on function public.get_current_ban()
  from public, anon, authenticated;
grant execute on function public.get_current_ban()
  to authenticated;

revoke all on function public.get_auto_ban_threshold_overrides()
  from public, anon, authenticated;
grant execute on function public.get_auto_ban_threshold_overrides()
  to authenticated;

revoke all on function public.admin_set_auto_ban_threshold(text, integer)
  from public, anon, authenticated;
grant execute on function public.admin_set_auto_ban_threshold(text, integer)
  to authenticated;

notify pgrst, 'reload schema';

commit;
