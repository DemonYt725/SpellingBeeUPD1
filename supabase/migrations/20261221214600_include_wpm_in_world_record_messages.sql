begin;

do $$
begin
  if to_regprocedure(
    'public.sync_spelling_world_record_from_result()'
  ) is null then
    raise exception
      'Expected public.sync_spelling_world_record_from_result() to exist';
  end if;

  if to_regprocedure(
    'public.record_spelling_word(text, integer, text, numeric, bigint)'
  ) is null then
    raise exception
      'Expected public.record_spelling_word(text, integer, text, numeric, bigint) to exist';
  end if;
end;
$$;

create or replace function public.sync_spelling_world_record_from_result()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  normalized_word text;
  username_value text;
  previous_wpm numeric;
  record_claimed boolean;
begin
  if exists (
    select 1
    from pg_catalog.pg_proc function_row
    where function_row.oid = to_regprocedure(
      'public.record_spelling_word(text, integer, text, numeric, bigint)'
    )
      and function_row.prosrc ilike
        '%insert into public.spelling_word_records%'
      and function_row.prosrc ilike '%world_record_claimed%'
      and function_row.prosrc ilike '%has just claimed a WR%'
  ) then
    return new;
  end if;

  if new.user_id is null or new.word is null or new.wpm is null then
    return new;
  end if;

  normalized_word := lower(btrim(new.word));
  if char_length(normalized_word) = 0
    or char_length(normalized_word) > 100 then
    return new;
  end if;

  if not exists (
    select 1
    from public.spelling_dictionary_words dictionary
    cross join lateral unnest(dictionary.word_groups) as word_group(value)
    cross join lateral unnest(
      string_to_array(lower(word_group.value), '/')
    ) as spelling(word)
    where dictionary.difficulty = new.difficulty
      and spelling.word = normalized_word
  ) then
    return new;
  end if;

  if exists (
    select 1
    from public.user_bans bans
    where bans.user_id = new.user_id
      and bans.active = true
  ) then
    return new;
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
    new.user_id,
    new.wpm,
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
    select profiles.username
    into username_value
    from public.profiles
    where profiles.id = new.user_id;

    if username_value is null then
      raise exception 'Spelling record owner profile not found';
    end if;

    insert into public.chat_messages (
      user_id,
      username,
      kind,
      body
    )
    values (
      new.user_id,
      username_value,
      'wpm',
      format(
        '[SERVER] %s has just claimed a WR on %s (%s -> %s WPM)',
        username_value,
        normalized_word,
        trim_scale(round(previous_wpm, 1)),
        trim_scale(round(new.wpm, 1))
      )
    );
  end if;

  return new;
end;
$$;

notify pgrst, 'reload schema';

commit;
