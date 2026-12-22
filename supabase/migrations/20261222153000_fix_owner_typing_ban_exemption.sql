begin;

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

notify pgrst, 'reload schema';

commit;
