begin;

create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique
    check (username ~ '^[A-Za-z0-9]{3,16}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles
  add column if not exists is_owner boolean not null default false;

create table if not exists public.user_stats (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  typing_tests_completed integer not null default 0,
  typing_time_ms bigint not null default 0,
  typing_max_wpm numeric(10,2) not null default 0,
  typing_average_wpm numeric(10,2) not null default 0,
  typing_total_wpm numeric(12,2) not null default 0,
  spelling_words_typed integer not null default 0,
  spelling_time_ms bigint not null default 0,
  spelling_max_wpm numeric(10,2) not null default 0,
  spelling_average_wpm numeric(10,2) not null default 0,
  spelling_total_wpm numeric(12,2) not null default 0,
  updated_at timestamptz not null default now()
);

create table if not exists public.typing_results (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  test_mode text not null check (test_mode in ('time', 'words')),
  amount integer not null check (amount > 0),
  wpm numeric(10,2) not null check (wpm >= 0),
  raw_wpm numeric(10,2) not null check (raw_wpm >= 0),
  accuracy numeric(6,2) not null check (accuracy >= 0 and accuracy <= 100),
  consistency numeric(6,2) not null check (consistency >= 0 and consistency <= 100),
  correct_characters integer not null check (correct_characters >= 0),
  incorrect_characters integer not null check (incorrect_characters >= 0),
  elapsed_ms bigint not null check (elapsed_ms >= 0),
  created_at timestamptz not null default now()
);

create table if not exists public.spelling_results (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  difficulty text not null,
  challenge_length integer not null check (challenge_length > 0),
  wpm numeric(10,2) not null check (wpm >= 0),
  words_typed integer not null check (words_typed >= 0),
  elapsed_ms bigint not null check (elapsed_ms >= 0),
  created_at timestamptz not null default now()
);

alter table public.spelling_results
  add column if not exists word text;

create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete set null,
  username text not null,
  kind text not null check (kind in ('global', 'wpm')),
  body text not null check (char_length(body) between 1 and 150),
  created_at timestamptz not null default now()
);

create table if not exists public.chat_mutes (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  muted_until timestamptz not null,
  mute_level integer not null check (mute_level >= 1),
  last_mute_at timestamptz not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.user_bans (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  username text not null,
  wpm numeric(10,2) not null,
  word text not null,
  reason text not null,
  banned_at timestamptz not null default now(),
  active boolean not null default true,
  unbanned_at timestamptz,
  unbanned_by uuid references public.profiles(id)
);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  requested_username text;
begin
  requested_username := coalesce(
    new.raw_user_meta_data->>'username',
    ''
  );

  if requested_username !~ '^[A-Za-z0-9]{3,16}$'
    or requested_username = 'Owner' then
    raise exception 'Username is invalid or reserved';
  end if;

  insert into public.profiles (id, username)
  values (new.id, requested_username)
  on conflict (id) do nothing;

  insert into public.user_stats (user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  return new;
end;
$$;

create or replace function public.protect_profile_identity()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if old.is_owner is distinct from new.is_owner then
    raise exception 'Owner status cannot be changed by a user';
  end if;

  if (old.username = 'Owner' or new.username = 'Owner')
    and old.username is distinct from new.username then
    raise exception 'Owner username is reserved';
  end if;

  return new;
end;
$$;

drop function if exists public.ensure_current_account();

create function public.ensure_current_account()
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  uid uuid := auth.uid();
  requested_username text;
begin
  if uid is null then
    raise exception 'Authentication required';
  end if;

  select coalesce(raw_user_meta_data->>'username', '')
  into requested_username
  from auth.users
  where id = uid;

  if requested_username !~ '^[A-Za-z0-9]{3,16}$' then
    raise exception 'Username must be 3-16 English letters or numbers';
  end if;

  insert into public.profiles (id, username)
  values (uid, requested_username)
  on conflict (id) do nothing;

  insert into public.user_stats (user_id)
  values (uid)
  on conflict (user_id) do nothing;

  return uid;
end;
$$;

update public.profiles
set is_owner = true
where username = 'Owner';

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

drop trigger if exists set_profiles_updated_at on public.profiles;
create trigger set_profiles_updated_at
before update on public.profiles
for each row execute function public.set_updated_at();

drop trigger if exists protect_profile_identity_trigger on public.profiles;
create trigger protect_profile_identity_trigger
before update of username, is_owner on public.profiles
for each row execute function public.protect_profile_identity();

drop trigger if exists set_user_stats_updated_at on public.user_stats;
create trigger set_user_stats_updated_at
before update on public.user_stats
for each row execute function public.set_updated_at();

drop trigger if exists set_chat_mutes_updated_at on public.chat_mutes;
create trigger set_chat_mutes_updated_at
before update on public.chat_mutes
for each row execute function public.set_updated_at();

drop function if exists public.record_typing_result(
  text, integer, numeric, numeric, numeric, numeric, integer, integer, bigint
);

create function public.record_typing_result(
  p_test_mode text,
  p_amount integer,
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

  insert into public.typing_results (
    user_id,
    test_mode,
    amount,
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

drop function if exists public.record_spelling_word(
  text, integer, numeric, bigint
);

drop function if exists public.record_spelling_word(
  text, integer, text, numeric, bigint
);

create function public.record_spelling_word(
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
  result_id uuid;
  banned boolean := false;
  reason_value text;
begin
  if uid is null then
    raise exception 'Authentication required';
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

  if p_wpm >= 400 and char_length(p_word) >= 7 then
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
      p_wpm,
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
    p_wpm,
    1,
    p_elapsed_ms
  )
  returning id into result_id;

  update public.user_stats
  set
    spelling_words_typed = spelling_words_typed + 1,
    spelling_time_ms = spelling_time_ms + p_elapsed_ms,
    spelling_max_wpm = greatest(spelling_max_wpm, p_wpm),
    spelling_total_wpm = spelling_total_wpm + p_wpm,
    spelling_average_wpm =
      (spelling_total_wpm + p_wpm) /
      (spelling_words_typed + 1)
  where user_id = uid;

  if p_wpm >= 300 then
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
        '[SERVER] %s just typed %s at %s WPM!',
        username_value,
        p_word,
        round(p_wpm, 1)
      )
    );
  end if;

  return jsonb_build_object(
    'banned', banned,
    'wpm', p_wpm,
    'word', p_word,
    'reason', reason_value
  );
end;
$$;

drop function if exists public.send_global_chat_message(text);

create function public.send_global_chat_message(p_body text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  uid uuid := auth.uid();
  username_value text;
  now_at timestamptz := clock_timestamp();
  recent_count integer;
  repeated_count integer;
  current_mute record;
  next_mute_level integer;
  mute_duration interval;
  muted_until_value timestamptz;
  warning_value boolean := false;
begin
  if uid is null then
    raise exception 'Authentication required';
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended(uid::text, 0)
  );

  if p_body is null
    or char_length(btrim(p_body)) = 0
    or char_length(p_body) > 150 then
    raise exception 'Chat messages must be 1-150 characters';
  end if;

  select username
  into username_value
  from public.profiles
  where id = uid;

  if username_value is null then
    raise exception 'Account profile not found';
  end if;

  select *
  into current_mute
  from public.chat_mutes
  where user_id = uid
  for update;

  if current_mute.muted_until is not null
    and current_mute.muted_until > now_at then
    return jsonb_build_object(
      'sent', false,
      'warning', false,
      'muted_until', current_mute.muted_until
    );
  end if;

  select count(*)::integer
  into recent_count
  from public.chat_messages
  where user_id = uid
    and kind = 'global'
    and created_at > now_at - interval '2 seconds';

  insert into public.chat_messages (
    user_id,
    username,
    kind,
    body
  )
  values (
    uid,
    username_value,
    'global',
    p_body
  );

  if recent_count >= 2 then
    if current_mute.muted_until is not null
      and now_at - current_mute.muted_until < interval '2 minutes' then
      next_mute_level := current_mute.mute_level + 1;
    else
      next_mute_level := 1;
    end if;

    mute_duration :=
      interval '1 minute' * power(5, next_mute_level - 1);
    muted_until_value := now_at + mute_duration;

    insert into public.chat_mutes (
      user_id,
      muted_until,
      mute_level,
      last_mute_at
    )
    values (
      uid,
      muted_until_value,
      next_mute_level,
      now_at
    )
    on conflict (user_id) do update
    set
      muted_until = excluded.muted_until,
      mute_level = excluded.mute_level,
      last_mute_at = excluded.last_mute_at;

    return jsonb_build_object(
      'sent', true,
      'warning', false,
      'muted_until', muted_until_value
    );
  end if;

  select count(*)::integer
  into repeated_count
  from (
    select body
    from public.chat_messages
    where user_id = uid
      and kind = 'global'
    order by created_at desc
    limit 4
  ) recent_messages
  where body = p_body;

  warning_value := repeated_count >= 4;

  return jsonb_build_object(
    'sent', true,
    'warning', warning_value,
    'warning_message',
      case
        when warning_value
          then 'Warning: please stop repeating the same message.'
        else null
      end,
    'muted_until', null
  );
end;
$$;

drop function if exists public.get_current_ban();

create function public.get_current_ban()
returns jsonb
language sql
security definer
set search_path = public, pg_temp
stable
as $$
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
  limit 1;
$$;

drop function if exists public.get_banned_players(integer);

create function public.get_banned_players(p_page integer)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  is_owner_value boolean;
  safe_page integer := greatest(1, coalesce(p_page, 1));
  page_count integer;
  items jsonb;
begin
  select is_owner
  into is_owner_value
  from public.profiles
  where id = auth.uid();

  if is_owner_value is distinct from true then
    raise exception 'Owner access required';
  end if;

  select greatest(
    1,
    ceil(count(*)::numeric / 5)::integer
  )
  into page_count
  from public.user_bans
  where active = true;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'username', username,
        'wpm', wpm,
        'word', word,
        'banned_at', banned_at
      )
      order by banned_at desc
    ),
    '[]'::jsonb
  )
  into items
  from (
    select username, wpm, word, banned_at
    from public.user_bans
    where active = true
    order by banned_at desc
    limit 5
    offset ((safe_page - 1) * 5)
  ) page_items;

  return jsonb_build_object(
    'items', items,
    'page', safe_page,
    'page_count', page_count
  );
end;
$$;

drop function if exists public.admin_unban_player(text);

create function public.admin_unban_player(p_username text)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  is_owner_value boolean;
  target_id uuid;
begin
  select is_owner
  into is_owner_value
  from public.profiles
  where id = auth.uid();

  if is_owner_value is distinct from true then
    raise exception 'Owner access required';
  end if;

  select id
  into target_id
  from public.profiles
  where username = p_username;

  if target_id is null then
    return false;
  end if;

  update public.user_bans
  set
    active = false,
    unbanned_at = now(),
    unbanned_by = auth.uid()
  where user_id = target_id
    and active = true;

  return found;
end;
$$;

drop function if exists public.get_spelling_leaderboard(integer);

create function public.get_spelling_leaderboard(p_limit integer)
returns jsonb
language sql
security definer
set search_path = public, pg_temp
stable
as $$
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'username', username,
        'words_typed', spelling_words_typed,
        'max_wpm', spelling_max_wpm
      )
      order by spelling_words_typed desc, spelling_max_wpm desc
    ),
    '[]'::jsonb
  )
  from (
    select
      profiles.username,
      user_stats.spelling_words_typed,
      user_stats.spelling_max_wpm
    from public.user_stats
    join public.profiles
      on profiles.id = user_stats.user_id
    order by
      user_stats.spelling_words_typed desc,
      user_stats.spelling_max_wpm desc
    limit greatest(
      1,
      least(coalesce(p_limit, 10), 100)
    )
  ) leaderboard;
$$;

alter table public.profiles enable row level security;
alter table public.user_stats enable row level security;
alter table public.typing_results enable row level security;
alter table public.spelling_results enable row level security;
alter table public.chat_messages enable row level security;
alter table public.chat_mutes enable row level security;
alter table public.user_bans enable row level security;

drop policy if exists "Profiles are publicly readable" on public.profiles;
create policy "Profiles are publicly readable"
on public.profiles for select
to anon, authenticated
using (true);

drop policy if exists "Users update their own profile" on public.profiles;
create policy "Users update their own profile"
on public.profiles for update
to authenticated
using (auth.uid() = id)
with check (auth.uid() = id);

drop policy if exists "Stats are publicly readable" on public.user_stats;
create policy "Stats are publicly readable"
on public.user_stats for select
to anon, authenticated
using (true);

drop policy if exists "Typing results are publicly readable" on public.typing_results;
create policy "Typing results are publicly readable"
on public.typing_results for select
to anon, authenticated
using (true);

drop policy if exists "Spelling results are publicly readable" on public.spelling_results;
create policy "Spelling results are publicly readable"
on public.spelling_results for select
to anon, authenticated
using (true);

drop policy if exists "Chat messages are publicly readable" on public.chat_messages;
create policy "Chat messages are publicly readable"
on public.chat_messages for select
to anon, authenticated
using (true);

revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to anon, authenticated;
grant update on public.profiles to authenticated;

revoke all on public.user_stats from anon, authenticated;
grant select on public.user_stats to anon, authenticated;

revoke all on public.typing_results from anon, authenticated;
grant select on public.typing_results to anon, authenticated;

revoke all on public.spelling_results from anon, authenticated;
grant select on public.spelling_results to anon, authenticated;

revoke all on public.chat_messages from anon, authenticated;
grant select on public.chat_messages to anon, authenticated;

revoke all on public.chat_mutes from anon, authenticated;
revoke all on public.user_bans from anon, authenticated;

revoke all on function public.ensure_current_account() from public;
revoke execute on function public.ensure_current_account() from anon;
grant execute on function public.ensure_current_account() to authenticated;

revoke all on function public.record_typing_result(
  text, integer, numeric, numeric, numeric, numeric, integer, integer, bigint
) from public;
grant execute on function public.record_typing_result(
  text, integer, numeric, numeric, numeric, numeric, integer, integer, bigint
) to authenticated;

revoke all on function public.record_spelling_word(
  text, integer, text, numeric, bigint
) from public;
grant execute on function public.record_spelling_word(
  text, integer, text, numeric, bigint
) to authenticated;

revoke all on function public.send_global_chat_message(text) from public;
revoke execute on function public.send_global_chat_message(text) from anon;
grant execute on function public.send_global_chat_message(text) to authenticated;

revoke all on function public.get_current_ban() from public;
revoke execute on function public.get_current_ban() from anon;
grant execute on function public.get_current_ban() to authenticated;

revoke all on function public.get_banned_players(integer) from public;
revoke execute on function public.get_banned_players(integer) from anon;
grant execute on function public.get_banned_players(integer) to authenticated;

revoke all on function public.admin_unban_player(text) from public;
revoke execute on function public.admin_unban_player(text) from anon;
grant execute on function public.admin_unban_player(text) to authenticated;

revoke all on function public.get_spelling_leaderboard(integer) from public;
revoke execute on function public.get_spelling_leaderboard(integer) from anon;
grant execute on function public.get_spelling_leaderboard(integer) to authenticated;

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'chat_messages'
  ) then
    alter publication supabase_realtime add table public.chat_messages;
  end if;
end;
$$;

notify pgrst, 'reload schema';

commit;
