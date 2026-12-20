begin;

alter table public.user_stats
  add column if not exists typing_words_typed integer not null default 0
  check (typing_words_typed >= 0);

alter table public.typing_results
  add column if not exists words_typed integer not null default 0
  check (words_typed >= 0);

update public.typing_results
set words_typed = amount
where test_mode = 'words'
  and words_typed = 0;

update public.spelling_results
set wpm = char_length(word) * 12000.0 / elapsed_ms
where word is not null
  and elapsed_ms > 0;

with typing_totals as (
  select
    user_id,
    count(*)::integer as tests_completed,
    sum(words_typed)::integer as words_typed,
    sum(elapsed_ms) as time_ms,
    max(wpm) as max_wpm,
    sum(wpm) as total_wpm,
    avg(wpm) as average_wpm
  from public.typing_results
  group by user_id
),
spelling_totals as (
  select
    user_id,
    sum(words_typed)::integer as words_typed,
    sum(elapsed_ms) as time_ms,
    max(wpm) as max_wpm,
    sum(wpm * words_typed) as total_wpm,
    sum(wpm * words_typed) /
      nullif(sum(words_typed), 0) as average_wpm
  from public.spelling_results
  group by user_id
),
totals as (
  select
    stats.user_id,
    coalesce(typing.tests_completed, 0) as typing_tests_completed,
    coalesce(typing.words_typed, 0) as typing_words_typed,
    coalesce(typing.time_ms, 0) as typing_time_ms,
    coalesce(typing.max_wpm, 0) as typing_max_wpm,
    coalesce(typing.total_wpm, 0) as typing_total_wpm,
    coalesce(typing.average_wpm, 0) as typing_average_wpm,
    coalesce(spelling.words_typed, 0) as spelling_words_typed,
    coalesce(spelling.time_ms, 0) as spelling_time_ms,
    coalesce(spelling.max_wpm, 0) as spelling_max_wpm,
    coalesce(spelling.total_wpm, 0) as spelling_total_wpm,
    coalesce(spelling.average_wpm, 0) as spelling_average_wpm
  from public.user_stats stats
  left join typing_totals typing
    on typing.user_id = stats.user_id
  left join spelling_totals spelling
    on spelling.user_id = stats.user_id
)
update public.user_stats stats
set
  typing_tests_completed = totals.typing_tests_completed,
  typing_words_typed = totals.typing_words_typed,
  typing_time_ms = totals.typing_time_ms,
  typing_max_wpm = totals.typing_max_wpm,
  typing_total_wpm = totals.typing_total_wpm,
  typing_average_wpm = totals.typing_average_wpm,
  spelling_words_typed = totals.spelling_words_typed,
  spelling_time_ms = totals.spelling_time_ms,
  spelling_max_wpm = totals.spelling_max_wpm,
  spelling_total_wpm = totals.spelling_total_wpm,
  spelling_average_wpm = totals.spelling_average_wpm
from totals
where stats.user_id = totals.user_id;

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
  effective_wpm numeric;
  banned boolean := false;
  reason_value text;
begin
  if uid is null then
    raise exception 'Authentication required';
  end if;

  if p_elapsed_ms is null or p_elapsed_ms < 0 then
    raise exception 'Invalid spelling duration';
  end if;

  if exists (
    select 1
    from public.user_bans
    where user_id = uid and active = true
  ) then
    raise exception 'Account is banned';
  end if;

  select username
  into username_value
  from public.profiles
  where id = uid;

  if username_value is null then
    raise exception 'Account profile not found';
  end if;

  if p_word is null
    or char_length(p_word) = 0
    or char_length(p_word) > 100 then
    raise exception 'Spelling word must be 1-100 characters';
  end if;

  effective_wpm := case
    when p_elapsed_ms > 0
      then char_length(p_word) * 12000.0 / p_elapsed_ms
    else 0
  end;

  if effective_wpm >= 400 and char_length(p_word) >= 7 then
    banned := true;
    reason_value :=
      'Exceeded 400 WPM on a word with 7 or more letters';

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
      p_word,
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
    p_word,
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

  if effective_wpm >= 300 then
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
        p_word,
        round(effective_wpm, 1)
      )
    );
  end if;

  return jsonb_build_object(
    'banned', banned,
    'wpm', effective_wpm,
    'word', p_word,
    'reason', reason_value
  );
end;
$$;

drop function if exists public.record_typing_result(
  text, integer, numeric, numeric, numeric, numeric, integer, integer, bigint
);

create function public.record_typing_result(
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

  if p_words_typed is null
    or p_words_typed < 0
    or (p_test_mode = 'words' and p_words_typed > p_amount) then
    raise exception 'Invalid words typed count';
  end if;

  insert into public.typing_results (
    user_id,
    test_mode,
    amount,
    words_typed,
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
      (typing_total_wpm + p_wpm) /
      (typing_tests_completed + 1)
  where user_id = uid;

  return result_id;
end;
$$;

revoke all on function public.record_typing_result(
  text, integer, integer, numeric, numeric, numeric, numeric,
  integer, integer, bigint
) from public;
grant execute on function public.record_typing_result(
  text, integer, integer, numeric, numeric, numeric, numeric,
  integer, integer, bigint
) to authenticated;

notify pgrst, 'reload schema';

commit;
