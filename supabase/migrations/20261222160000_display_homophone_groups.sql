begin;

create or replace function public.get_spelling_dictionary(
  p_difficulty text
)
returns table (
  word text,
  world_record_wpm numeric,
  world_record_username text,
  personal_best_wpm numeric
)
language plpgsql
security definer
stable
set search_path = public, pg_temp
as $$
declare
  uid uuid := auth.uid();
begin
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

  return query
  select
    lower(btrim(word_group.value)),
    coalesce(world_record.wpm, 0)::numeric,
    coalesce(world_record.username, '???'),
    coalesce((
      select max(results.wpm)
      from public.spelling_results results
      where uid is not null
        and results.user_id = uid
        and lower(btrim(results.word)) = any(
          string_to_array(lower(btrim(word_group.value)), '/')
        )
    ), 0)::numeric
  from public.spelling_dictionary_words dictionary
  cross join lateral unnest(dictionary.word_groups) as word_group(value)
  left join lateral (
    select records.wpm, profiles.username
    from unnest(
      string_to_array(lower(btrim(word_group.value)), '/')
    ) as spelling(word)
    join public.spelling_word_records records
      on records.word = spelling.word
    left join public.profiles
      on profiles.id = records.user_id
    order by records.wpm desc, spelling.word asc
    limit 1
  ) world_record on true
  where dictionary.difficulty = p_difficulty
  order by lower(btrim(word_group.value));
end;
$$;

revoke all on function public.get_spelling_dictionary(text)
  from public, anon, authenticated;
grant execute on function public.get_spelling_dictionary(text)
  to anon, authenticated;

commit;
