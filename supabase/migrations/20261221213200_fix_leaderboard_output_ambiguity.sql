begin;

do $$
declare
  function_oid oid;
  actual_return_type text;
  actual_argument_names text[];
  unexpected_signature text;
begin
  function_oid := to_regprocedure(
    'public.get_leaderboard(text, text, text, integer)'
  );
  if function_oid is null then
    raise exception
      'Expected public.get_leaderboard(text, text, text, integer) to exist';
  end if;

  select format(
    '%I(%s)',
    function_row.proname,
    pg_get_function_identity_arguments(function_row.oid)
  )
  into unexpected_signature
  from pg_catalog.pg_proc function_row
  join pg_catalog.pg_namespace schema_row
    on schema_row.oid = function_row.pronamespace
  where schema_row.nspname = 'public'
    and function_row.proname = 'get_leaderboard'
    and function_row.oid <> function_oid
  limit 1;

  if unexpected_signature is not null then
    raise exception
      'Unexpected get_leaderboard overload: %',
      unexpected_signature;
  end if;

  actual_return_type := pg_get_function_result(function_oid);
  if actual_return_type is distinct from
    'TABLE(username text, total_words bigint, time_ms bigint, average_wpm numeric, max_wpm numeric, overall_score numeric)' then
    raise exception
      'Unexpected get_leaderboard return type: %',
      actual_return_type;
  end if;

  select array_agg(
    function_row.proargnames[arg.position]
    order by arg.position
  )
  into actual_argument_names
  from pg_catalog.pg_proc function_row
  cross join lateral generate_subscripts(
    function_row.proargnames,
    1
  ) as arg(position)
  where function_row.oid = function_oid
    and (
      function_row.proargmodes is null
      or function_row.proargmodes[arg.position] in ('i', 'b', 'v')
    );

  if actual_argument_names is distinct from array[
    'p_metric',
    'p_mode',
    'p_period',
    'p_limit'
  ]::text[] then
    raise exception
      'Unexpected get_leaderboard input argument names: %',
      actual_argument_names;
  end if;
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
  max_wpm numeric,
  overall_score numeric
)
language plpgsql
security definer
set search_path = public, pg_temp
stable
as $$
begin
  if p_metric is null
    or p_metric not in (
      'overall',
      'words',
      'time',
      'average_wpm',
      'max_wpm'
    ) then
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
  ),
  eligible_stats as (
    select
      profiles.username,
      mode_stats.total_words,
      mode_stats.time_ms,
      coalesce(mode_stats.average_wpm, 0)::numeric as average_wpm,
      coalesce(mode_stats.max_wpm, 0)::numeric as max_wpm
    from mode_stats
    join public.profiles
      on profiles.id = mode_stats.user_id
    where not exists (
      select 1
      from public.user_bans bans
      where bans.user_id = mode_stats.user_id
        and bans.active = true
    )
  ),
  percentiles as (
    select
      eligible_stats.*,
      cume_dist() over (
        order by eligible_stats.total_words asc
      ) as words_percentile,
      cume_dist() over (
        order by eligible_stats.time_ms asc
      ) as time_percentile,
      cume_dist() over (
        order by eligible_stats.average_wpm asc
      ) as average_wpm_percentile,
      cume_dist() over (
        order by eligible_stats.max_wpm asc
      ) as max_wpm_percentile
    from eligible_stats
  ),
  scored_stats as (
    select
      percentiles.*,
      round(
        (
          (
            words_percentile
            + time_percentile
            + average_wpm_percentile
            + max_wpm_percentile
          ) * 25
        )::numeric,
        2
      ) as overall_score
    from percentiles
  )
  select
    scored_stats.username,
    scored_stats.total_words,
    scored_stats.time_ms,
    scored_stats.average_wpm,
    scored_stats.max_wpm,
    scored_stats.overall_score
  from scored_stats
  order by
    scored_stats.overall_score desc,
    scored_stats.total_words desc,
    scored_stats.time_ms desc,
    scored_stats.average_wpm desc,
    scored_stats.max_wpm desc,
    scored_stats.username asc
  limit greatest(1, least(coalesce(p_limit, 100), 100));
end;
$$;

notify pgrst, 'reload schema';

commit;
