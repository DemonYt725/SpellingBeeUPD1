begin;

create or replace function public.lock_spelling_result_user()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform pg_advisory_xact_lock(61001, hashtext(new.user_id::text));
  return new;
end;
$$;

revoke all on function public.lock_spelling_result_user()
  from public, anon, authenticated;

drop trigger if exists lock_spelling_result_user
  on public.spelling_results;
create trigger lock_spelling_result_user
before insert on public.spelling_results
for each row
execute function public.lock_spelling_result_user();

create or replace function public.refresh_spelling_world_records_for_user(
  p_user_id uuid,
  p_include_history boolean default false
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  record_word text;
  replacement_user_id uuid;
  replacement_wpm numeric(10,2);
  replacement_claimed_at timestamptz;
begin
  for record_word in
    select affected_words.word
    from (
      select records.word
      from public.spelling_word_records records
      where records.user_id = p_user_id

      union

      select lower(btrim(results.word))
      from public.spelling_results results
      where p_include_history
        and results.user_id = p_user_id
        and results.word is not null
    ) affected_words
    where char_length(affected_words.word) between 1 and 100
    order by affected_words.word
  loop
    perform pg_advisory_xact_lock(hashtextextended(record_word, 0));

    perform 1
    from public.spelling_word_records records
    where records.word = record_word
    for update;

    select
      results.user_id,
      results.wpm,
      results.created_at
    into
      replacement_user_id,
      replacement_wpm,
      replacement_claimed_at
    from public.spelling_results results
    where lower(btrim(results.word)) = record_word
      and not exists (
        select 1
        from public.user_bans bans
        where bans.user_id = results.user_id
          and bans.active = true
      )
    order by
      results.wpm desc,
      results.created_at asc,
      results.id asc
    limit 1;

    if found then
      insert into public.spelling_word_records as current_record (
        word,
        user_id,
        wpm,
        claimed_at
      )
      values (
        record_word,
        replacement_user_id,
        replacement_wpm,
        replacement_claimed_at
      )
      on conflict (word) do update
      set
        user_id = excluded.user_id,
        wpm = excluded.wpm,
        claimed_at = excluded.claimed_at
      where current_record.user_id = p_user_id
        or excluded.wpm > current_record.wpm
        or exists (
          select 1
          from public.user_bans current_ban
          where current_ban.user_id = current_record.user_id
            and current_ban.active = true
        );
    else
      delete from public.spelling_word_records records
      where records.word = record_word
        and (
          records.user_id = p_user_id
          or exists (
            select 1
            from public.user_bans current_ban
            where current_ban.user_id = records.user_id
              and current_ban.active = true
          )
        );
    end if;
  end loop;
end;
$$;

revoke all on function public.refresh_spelling_world_records_for_user(
  uuid, boolean
)
  from public, anon, authenticated;

create or replace function public.refresh_spelling_world_records_after_ban()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  owner_account boolean;
begin
  if tg_op = 'UPDATE' then
    if old.active = new.active and old.user_id = new.user_id then
      return new;
    end if;
  end if;

  if new.active is true then
    select profiles.is_owner
    into owner_account
    from public.profiles
    where profiles.id = new.user_id;

    if owner_account is true then
      return new;
    end if;
  end if;

  perform pg_advisory_xact_lock(61001, hashtext(new.user_id::text));
  perform public.refresh_spelling_world_records_for_user(
    new.user_id,
    new.active is false
  );
  return new;
end;
$$;

revoke all on function public.refresh_spelling_world_records_after_ban()
  from public, anon, authenticated;

drop trigger if exists refresh_spelling_world_records_after_ban
  on public.user_bans;
create trigger refresh_spelling_world_records_after_ban
after insert or update of active, user_id on public.user_bans
for each row
execute function public.refresh_spelling_world_records_after_ban();

create or replace function public.prevent_banned_spelling_world_record()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if exists (
    select 1
    from public.user_bans bans
    where bans.user_id = new.user_id
      and bans.active = true
  ) then
    return null;
  end if;

  return new;
end;
$$;

revoke all on function public.prevent_banned_spelling_world_record()
  from public, anon, authenticated;

drop trigger if exists prevent_banned_spelling_world_record
  on public.spelling_word_records;
create trigger prevent_banned_spelling_world_record
before insert or update on public.spelling_word_records
for each row
execute function public.prevent_banned_spelling_world_record();

create or replace function public.get_world_record_leaderboard(
  p_limit integer
)
returns table (
  username text,
  wrs_claimed bigint
)
language sql
security definer
stable
set search_path = public, pg_temp
as $$
  select
    profiles.username,
    count(*) as wrs_claimed
  from public.spelling_word_records records
  join public.profiles
    on profiles.id = records.user_id
  where not exists (
    select 1
    from public.user_bans bans
    where bans.user_id = records.user_id
      and bans.active = true
  )
  group by profiles.id, profiles.username
  order by count(*) desc, profiles.username asc
  limit greatest(1, least(coalesce(p_limit, 100), 100));
$$;

revoke all on function public.get_world_record_leaderboard(integer)
  from public, anon, authenticated;
grant execute on function public.get_world_record_leaderboard(integer)
  to anon, authenticated;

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
    where not exists (
      select 1
      from public.user_bans bans
      where bans.user_id = records.user_id
        and bans.active = true
    )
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

create or replace function public.get_spelling_wr_count(
  p_user_id uuid
)
returns integer
language sql
security definer
stable
set search_path = public, pg_temp
as $$
  select count(*)::integer
  from public.spelling_word_records records
  where records.user_id = p_user_id
    and not exists (
      select 1
      from public.user_bans bans
      where bans.user_id = p_user_id
        and bans.active = true
    );
$$;

revoke all on function public.get_spelling_wr_count(uuid)
  from public, anon, authenticated;
grant execute on function public.get_spelling_wr_count(uuid)
  to anon, authenticated;

do $$
declare
  banned_user record;
begin
  for banned_user in
    select bans.user_id
    from public.user_bans bans
    join public.profiles profiles on profiles.id = bans.user_id
    where bans.active = true
      and profiles.is_owner is distinct from true
    order by bans.user_id
  loop
    perform pg_advisory_xact_lock(
      61001,
      hashtext(banned_user.user_id::text)
    );
    perform public.refresh_spelling_world_records_for_user(
      banned_user.user_id,
      false
    );
  end loop;
end;
$$;

notify pgrst, 'reload schema';

commit;
