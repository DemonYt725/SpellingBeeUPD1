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

  if exists (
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
  target_username text;
begin
  select is_owner
  into caller_is_owner
  from public.profiles
  where id = auth.uid();

  if caller_is_owner is distinct from true then
    raise exception 'Owner access required';
  end if;

  if p_username is null or p_username = '' then
    raise exception 'An exact username is required';
  end if;

  select id, username, is_owner
  into target_id, target_username, target_is_owner
  from public.profiles
  where username = p_username;

  if target_id is null then
    return false;
  end if;

  if target_is_owner or target_id = auth.uid() then
    raise exception 'The owner account cannot be banned';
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
    'Manually banned by the site owner',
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

create or replace function public.get_leaderboard(
  p_metric text,
  p_mode text,
  p_period text,
  p_limit integer
)
returns table (
  username text,
  total_words bigint,
  time_ms bigint,
  average_wpm numeric,
  max_wpm numeric
)
language plpgsql
security definer
set search_path = public, pg_temp
stable
as $$
begin
  if p_metric is null
    or p_metric not in ('words', 'time', 'average_wpm', 'max_wpm') then
    raise exception 'Invalid leaderboard metric';
  end if;

  if p_mode is null or p_mode not in ('typing', 'spelling') then
    raise exception 'Invalid leaderboard mode';
  end if;

  if p_period is null or p_period not in ('weekly', 'all_time') then
    raise exception 'Invalid leaderboard period';
  end if;

  return query
  with mode_stats as (
    select
      results.user_id,
      sum(results.words_typed)::bigint as total_words,
      sum(results.elapsed_ms)::bigint as time_ms,
      avg(results.wpm)::numeric as average_wpm,
      max(results.wpm)::numeric as max_wpm
    from public.typing_results results
    where p_mode = 'typing'
      and (
        p_period = 'all_time'
        or results.created_at >= now() - interval '7 days'
      )
    group by results.user_id

    union all

    select
      results.user_id,
      sum(results.words_typed)::bigint as total_words,
      sum(results.elapsed_ms)::bigint as time_ms,
      (
        sum(results.wpm * results.words_typed)
        / nullif(sum(results.words_typed), 0)
      )::numeric as average_wpm,
      max(results.wpm)::numeric as max_wpm
    from public.spelling_results results
    where p_mode = 'spelling'
      and (
        p_period = 'all_time'
        or results.created_at >= now() - interval '7 days'
      )
    group by results.user_id
  )
  select
    profiles.username,
    mode_stats.total_words,
    mode_stats.time_ms,
    coalesce(mode_stats.average_wpm, 0)::numeric,
    coalesce(mode_stats.max_wpm, 0)::numeric
  from mode_stats
  join public.profiles
    on profiles.id = mode_stats.user_id
  where not exists (
    select 1
    from public.user_bans bans
    where bans.user_id = mode_stats.user_id
      and bans.active = true
  )
  order by
    case when p_metric = 'words' then mode_stats.total_words end desc nulls last,
    case when p_metric = 'time' then mode_stats.time_ms end desc nulls last,
    case when p_metric = 'average_wpm'
      then coalesce(mode_stats.average_wpm, 0)
    end desc nulls last,
    case when p_metric = 'max_wpm' then mode_stats.max_wpm end desc nulls last,
    mode_stats.total_words desc,
    profiles.username asc
  limit greatest(1, least(coalesce(p_limit, 100), 100));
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

revoke all on function public.admin_ban_player(text)
  from public, anon, authenticated;
grant execute on function public.admin_ban_player(text)
  to authenticated;

revoke all on function public.get_leaderboard(text, text, text, integer)
  from public, anon, authenticated;
grant execute on function public.get_leaderboard(text, text, text, integer)
  to authenticated;

notify pgrst, 'reload schema';

commit;
