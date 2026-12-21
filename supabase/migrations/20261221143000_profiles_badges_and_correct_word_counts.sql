begin;

create temp table migration_og_registration_order_state (
  registration_table_existed boolean not null
) on commit drop;

insert into migration_og_registration_order_state (registration_table_existed)
values (to_regclass('public.og_auth_registration_order') is not null);

create sequence if not exists public.og_auth_registration_order_seq
  as bigint
  start with 1;

create table if not exists public.og_auth_registration_order (
  registration_order bigint primary key check (registration_order > 0),
  user_id uuid unique,
  auth_created_at timestamptz,
  og_awarded boolean not null default false,
  check ((user_id is null) = (auth_created_at is null))
);

comment on table public.og_auth_registration_order is
  'Existing Auth users are ordered by auth.users.created_at then UUID; equal historical timestamps do not reveal their true signup order. New Auth users receive a serialized sequence ordinal. Account deletion clears the user ID and timestamp but preserves the ordinal and award history.';

create or replace function public.record_og_auth_registration()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('public.profiles.og_registration_order', 0)
  );

  insert into public.og_auth_registration_order (
    registration_order,
    user_id,
    auth_created_at
  )
  values (
    pg_catalog.nextval('public.og_auth_registration_order_seq'::regclass),
    new.id,
    new.created_at
  )
  on conflict (user_id) do nothing;

  return new;
end;
$$;

create or replace function public.preserve_og_auth_registration_order()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
begin
  update public.og_auth_registration_order
  set
    user_id = null,
    auth_created_at = null
  where user_id = old.id;

  return old;
end;
$$;

drop trigger if exists record_og_auth_registration on auth.users;
drop trigger if exists lock_og_auth_registration_order on auth.users;
create trigger record_og_auth_registration
before insert on auth.users
for each row execute function public.record_og_auth_registration();

drop function if exists public.lock_auth_user_registration_order();

drop trigger if exists preserve_og_auth_registration_order on auth.users;
create trigger preserve_og_auth_registration_order
after delete on auth.users
for each row execute function public.preserve_og_auth_registration_order();

do $$
declare
  registration_table_existed boolean;
  sequence_last_value bigint;
  sequence_is_called boolean;
  max_registration_order bigint;
begin
  select state.registration_table_existed
  into registration_table_existed
  from pg_temp.migration_og_registration_order_state state;

  if not registration_table_existed then
    insert into public.og_auth_registration_order (
      registration_order,
      user_id,
      auth_created_at
    )
    select
      row_number() over (order by auth_users.created_at asc, auth_users.id asc),
      auth_users.id,
      auth_users.created_at
    from auth.users auth_users
    order by auth_users.created_at asc, auth_users.id asc;
  elsif exists (
    select 1
    from auth.users auth_users
    where not exists (
      select 1
      from public.og_auth_registration_order registrations
      where registrations.user_id = auth_users.id
    )
  ) then
    raise exception
      'Auth registration-order ledger is missing active accounts; repair it before migration';
  end if;

  select last_value, is_called
  into sequence_last_value, sequence_is_called
  from public.og_auth_registration_order_seq;

  select max(registration_order)
  into max_registration_order
  from public.og_auth_registration_order;

  if max_registration_order is not null
    and (
      not sequence_is_called
      or sequence_last_value < max_registration_order
    ) then
    perform pg_catalog.setval(
      'public.og_auth_registration_order_seq'::regclass,
      max_registration_order,
      true
    );
  end if;
end;
$$;

alter table public.og_auth_registration_order enable row level security;
revoke all on public.og_auth_registration_order from public, anon, authenticated;
revoke all on sequence public.og_auth_registration_order_seq
  from public, anon, authenticated;
revoke all on function public.record_og_auth_registration()
  from public, anon, authenticated;
revoke all on function public.preserve_og_auth_registration_order()
  from public, anon, authenticated;

alter table public.profiles
  add column if not exists username_changed_at timestamptz;

alter table public.typing_results
  add column if not exists words_typed integer not null default 0
  check (words_typed >= 0);

alter table public.user_stats
  add column if not exists typing_words_typed integer not null default 0
  check (typing_words_typed >= 0);

alter table public.typing_results
  add column if not exists correct_words_typed integer
  check (correct_words_typed is null or correct_words_typed >= 0);

comment on column public.typing_results.correct_words_typed is
  'Correct whole-word count for new results; null means the historical result cannot be verified per word.';

comment on column public.typing_results.words_typed is
  'Client-supplied correct-word count for new results; legacy values defaulted to zero may be unknown when correct_words_typed is null.';

do $$
begin
  if exists (
    select lower(username)
    from public.profiles
    group by lower(username)
    having count(*) > 1
  ) then
    raise exception
      'Case-insensitive username conflicts exist; resolve them before migration';
  end if;

  if exists (
    select 1
    from public.profiles
    where lower(username) = 'owner'
      and username <> 'Owner'
  ) then
    raise exception
      'A case-variant of the reserved Owner username exists; rename it before migration';
  end if;
end;
$$;

create unique index if not exists profiles_username_lower_unique
  on public.profiles (lower(username));

create table if not exists public.player_badges (
  user_id uuid not null references public.profiles(id) on delete cascade,
  badge_code text not null check (badge_code in ('og')),
  awarded_at timestamptz not null default now(),
  is_equipped boolean not null default false,
  primary key (user_id, badge_code)
);

create unique index if not exists player_badges_one_equipped_per_user
  on public.player_badges (user_id)
  where is_equipped;

create table if not exists public.og_badge_recipients (
  user_id uuid primary key
    constraint og_badge_recipients_user_id_fkey
    references public.profiles(id) on delete cascade,
  registered_at timestamptz not null,
  awarded_at timestamptz not null default now()
);

do $$
begin
  if exists (
    select 1
    from public.og_badge_recipients recipients
    where not exists (
      select 1
      from public.profiles
      where profiles.id = recipients.user_id
    )
  ) then
    raise exception
      'OG recipient ledger contains deleted profiles; resolve before adding its foreign key';
  end if;

  if exists (
    select 1
    from pg_constraint
    where conrelid = 'public.og_badge_recipients'::regclass
      and conname = 'og_badge_recipients_user_id_fkey'
      and (
        contype <> 'f'
        or confrelid <> 'public.profiles'::regclass
        or confdeltype <> 'c'
      )
  ) then
    raise exception
      'OG recipient foreign key exists with an incompatible definition';
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.og_badge_recipients'::regclass
      and conname = 'og_badge_recipients_user_id_fkey'
      and contype = 'f'
      and confrelid = 'public.profiles'::regclass
      and confdeltype = 'c'
  ) then
    alter table public.og_badge_recipients
      add constraint og_badge_recipients_user_id_fkey
      foreign key (user_id)
      references public.profiles(id)
      on delete cascade;
  end if;
end;
$$;

alter table public.og_badge_recipients enable row level security;
revoke all on public.og_badge_recipients from public, anon, authenticated;

do $$
begin
  if exists (
    select 1
    from public.og_badge_recipients
    group by user_id
    having count(*) > 1
  ) then
    raise exception 'Duplicate OG recipient rows exist; resolve before migration';
  end if;

  if exists (
    select 1
    from public.og_badge_recipients recipients
    left join public.og_auth_registration_order registrations
      on registrations.user_id = recipients.user_id
    where registrations.registration_order is null
      or registrations.auth_created_at is null
  ) then
    raise exception
      'An OG recipient has no Auth registration-order record; resolve before migration';
  end if;

  if exists (
    with ranked_registrations as (
      select
        registration_order,
        user_id,
        row_number() over (order by registration_order) as registration_rank
      from public.og_auth_registration_order
    )
    select 1
    from public.player_badges badges
    left join ranked_registrations ranked
      on ranked.user_id = badges.user_id
    where badges.badge_code = 'og'
      and (
        ranked.registration_rank is null
        or ranked.registration_rank > 100
      )
  ) then
    raise exception
      'Existing OG badge recipient is not among the first 100 Auth registrations; resolve before migration';
  end if;

  if exists (
    with ranked_registrations as (
      select
        registration_order,
        user_id,
        row_number() over (order by registration_order) as registration_rank
      from public.og_auth_registration_order
    )
    select 1
    from public.og_badge_recipients recipients
    left join ranked_registrations ranked
      on ranked.user_id = recipients.user_id
    where ranked.registration_rank is null
      or ranked.registration_rank > 100
  ) then
    raise exception
      'Existing OG recipient ledger conflicts with Auth registration order';
  end if;

  if exists (
    with ranked_registrations as (
      select
        registration_order,
        og_awarded,
        row_number() over (order by registration_order) as registration_rank
      from public.og_auth_registration_order
    )
    select 1
    from ranked_registrations
    where og_awarded
      and registration_rank > 100
  ) then
    raise exception
      'An OG award history entry is outside the first 100 Auth registrations';
  end if;
end;
$$;

update public.og_badge_recipients recipients
set registered_at = registrations.auth_created_at
from public.og_auth_registration_order registrations
where registrations.user_id = recipients.user_id
  and registrations.auth_created_at is not null
  and recipients.registered_at is distinct from registrations.auth_created_at;

insert into public.og_badge_recipients (user_id, registered_at)
select badges.user_id, registrations.auth_created_at
from public.player_badges badges
join public.og_auth_registration_order registrations
  on registrations.user_id = badges.user_id
where badges.badge_code = 'og'
  and registrations.auth_created_at is not null
on conflict (user_id) do nothing;

update public.og_auth_registration_order registrations
set og_awarded = true
where registrations.user_id is not null
  and not registrations.og_awarded
  and (
    exists (
      select 1
      from public.og_badge_recipients recipients
      where recipients.user_id = registrations.user_id
    )
    or exists (
      select 1
      from public.player_badges badges
      where badges.user_id = registrations.user_id
        and badges.badge_code = 'og'
    )
  );

insert into public.og_badge_recipients (user_id, registered_at)
select registrations.user_id, registrations.auth_created_at
from public.og_auth_registration_order registrations
join public.profiles
  on profiles.id = registrations.user_id
where registrations.og_awarded
  and registrations.user_id is not null
  and registrations.auth_created_at is not null
on conflict (user_id) do nothing;

insert into public.player_badges (user_id, badge_code, is_equipped)
select recipients.user_id, 'og', true
from public.og_badge_recipients recipients
join public.profiles
  on profiles.id = recipients.user_id
on conflict (user_id, badge_code) do nothing;

do $$
declare
  quota_table_existed boolean :=
    to_regclass('public.og_badge_award_quota') is not null;
  candidate record;
begin
  if not quota_table_existed then
    create table public.og_badge_award_quota (
      singleton boolean primary key default true check (singleton),
      awarded_count integer not null
        check (awarded_count between 0 and 100)
    );

    insert into public.og_badge_award_quota (singleton, awarded_count)
    select true, count(*)::integer
    from public.og_auth_registration_order
    where og_awarded;
  elsif not exists (
    select 1
    from public.og_badge_award_quota
    where singleton
  ) then
    raise exception
      'OG lifetime quota exists without its counter row; restore it before migration';
  end if;

  if (
    select count(*)
    from public.og_badge_award_quota
    where singleton
  ) <> 1 then
    raise exception 'OG lifetime quota must contain exactly one counter row';
  end if;

  if exists (
    select 1
    from public.og_badge_award_quota
    where singleton
      and (
        awarded_count > 100
        or awarded_count < (
          select count(*)
          from public.og_auth_registration_order
          where og_awarded
        )
      )
  ) then
    raise exception
      'OG lifetime quota conflicts with the persistent award history';
  end if;

  for candidate in
    with ranked_registrations as (
      select
        registration_order,
        user_id,
        auth_created_at,
        og_awarded,
        row_number() over (order by registration_order) as registration_rank
      from public.og_auth_registration_order
    )
    select
      ranked.registration_order,
      ranked.user_id,
      ranked.auth_created_at,
      ranked.og_awarded
    from ranked_registrations ranked
    join public.profiles
      on profiles.id = ranked.user_id
    where ranked.registration_rank <= 100
      and not exists (
        select 1
        from public.og_badge_recipients recipients
        where recipients.user_id = ranked.user_id
      )
    order by ranked.registration_rank
  loop
    if not candidate.og_awarded then
      update public.og_badge_award_quota
      set awarded_count = awarded_count + 1
      where singleton
        and awarded_count < 100;

      if not found then
        exit;
      end if;

      update public.og_auth_registration_order
      set og_awarded = true
      where registration_order = candidate.registration_order
        and not og_awarded;

      if not found then
        raise exception
          'Could not persist OG award history for registration order %',
          candidate.registration_order;
      end if;
    end if;

    insert into public.og_badge_recipients (user_id, registered_at)
    values (candidate.user_id, candidate.auth_created_at);

    insert into public.player_badges (user_id, badge_code, is_equipped)
    values (candidate.user_id, 'og', true)
    on conflict (user_id, badge_code) do nothing;
  end loop;
end;
$$;

alter table public.og_badge_award_quota enable row level security;
revoke all on public.og_badge_award_quota from public, anon, authenticated;

create or replace function public.lock_profile_registration_order()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if lower(new.username) = 'owner' then
    raise exception 'Owner username is reserved';
  end if;

  if not exists (
    select 1
    from public.og_auth_registration_order registrations
    where registrations.user_id = new.id
  ) then
    raise exception 'Profile has no Auth registration-order record';
  end if;

  return new;
end;
$$;

drop trigger if exists lock_profile_registration_order
  on public.profiles;
create trigger lock_profile_registration_order
before insert on public.profiles
for each row execute function public.lock_profile_registration_order();

create or replace function public.award_og_badges_to_first_hundred()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  registration_order_value bigint;
  registration_time timestamptz;
  registration_rank bigint;
  was_awarded boolean;
begin
  select
    registrations.registration_order,
    registrations.auth_created_at,
    registrations.og_awarded,
    (
      select count(*)
      from public.og_auth_registration_order earlier
      where earlier.registration_order <= registrations.registration_order
    )
  into
    registration_order_value,
    registration_time,
    was_awarded,
    registration_rank
  from public.og_auth_registration_order registrations
  where registrations.user_id = new.id;

  if not found then
    raise exception 'Profile has no Auth registration-order record';
  end if;

  if registration_rank > 100 then
    return new;
  end if;

  if was_awarded then
    insert into public.og_badge_recipients (user_id, registered_at)
    values (new.id, registration_time)
    on conflict (user_id) do nothing;

    insert into public.player_badges (user_id, badge_code, is_equipped)
    values (new.id, 'og', true)
    on conflict (user_id, badge_code) do nothing;

    return new;
  end if;

  update public.og_auth_registration_order
  set og_awarded = true
  where registration_order = registration_order_value
    and user_id = new.id
    and not og_awarded;

  if not found then
    return new;
  end if;

  if not exists (
    select 1
    from public.og_badge_award_quota
    where singleton
  ) then
    raise exception 'OG lifetime quota counter row is missing';
  end if;

  update public.og_badge_award_quota
  set awarded_count = awarded_count + 1
  where singleton
    and awarded_count < 100;

  if found then
    insert into public.og_badge_recipients (user_id, registered_at)
    values (new.id, registration_time);

    insert into public.player_badges (user_id, badge_code, is_equipped)
    values (new.id, 'og', true)
    on conflict (user_id, badge_code) do nothing;
  else
    update public.og_auth_registration_order
    set og_awarded = false
    where registration_order = registration_order_value
      and user_id = new.id;
  end if;

  return new;
end;
$$;

drop trigger if exists award_og_badge_to_first_hundred
  on public.profiles;
create trigger award_og_badge_to_first_hundred
after insert on public.profiles
for each row execute function public.award_og_badges_to_first_hundred();

create or replace function public.protect_profile_identity()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if old.is_owner is distinct from new.is_owner then
    raise exception 'Owner status cannot be changed by a user';
  end if;

  if lower(new.username) = 'owner'
    and old.username is distinct from new.username then
    raise exception 'Owner username is reserved';
  end if;

  return new;
end;
$$;

drop trigger if exists protect_profile_identity_trigger
  on public.profiles;
create trigger protect_profile_identity_trigger
before update of username, is_owner on public.profiles
for each row execute function public.protect_profile_identity();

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
    or lower(requested_username) = 'owner' then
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

create or replace function public.ensure_current_account()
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

  if not exists (
    select 1
    from public.profiles
    where id = uid
  ) then
    select coalesce(raw_user_meta_data->>'username', '')
    into requested_username
    from auth.users
    where id = uid;

    if requested_username !~ '^[A-Za-z0-9]{3,16}$'
      or lower(requested_username) = 'owner' then
      raise exception
        'Username must be 3-16 letters or numbers and cannot be Owner';
    end if;

    insert into public.profiles (id, username)
    values (uid, requested_username)
    on conflict (id) do nothing;
  end if;

  insert into public.user_stats (user_id)
  values (uid)
  on conflict (user_id) do nothing;

  return uid;
end;
$$;

alter table public.player_badges enable row level security;

drop policy if exists "Player badges are publicly readable"
  on public.player_badges;
create policy "Player badges are publicly readable"
on public.player_badges for select
to anon, authenticated
using (true);

revoke all on public.player_badges from anon, authenticated;
grant select on public.player_badges to anon, authenticated;

create or replace function public.update_own_username(p_username text)
returns timestamptz
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  uid uuid := auth.uid();
  current_username text;
  last_changed_at timestamptz;
  next_change_at timestamptz;
begin
  if uid is null then
    raise exception 'Authentication required';
  end if;

  if p_username is null
    or p_username !~ '^[A-Za-z0-9]{3,16}$'
    or lower(p_username) = 'owner' then
    raise exception 'Username must be 3-16 letters or numbers and cannot be Owner';
  end if;

  select username, username_changed_at
  into current_username, last_changed_at
  from public.profiles
  where id = uid
  for update;

  if not found then
    raise exception 'Account profile not found';
  end if;

  next_change_at := last_changed_at + interval '14 days';

  if current_username = p_username then
    return next_change_at;
  end if;

  if last_changed_at is not null and next_change_at > now() then
    raise exception 'Username can next be changed after %', next_change_at;
  end if;

  update public.profiles
  set
    username = p_username,
    username_changed_at = now()
  where id = uid;

  return now() + interval '14 days';
end;
$$;

create or replace function public.equip_player_badge(p_badge_code text)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'Authentication required';
  end if;

  if p_badge_code is not null and not exists (
    select 1
    from public.player_badges
    where user_id = uid and badge_code = p_badge_code
  ) then
    raise exception 'Badge is not owned by this player';
  end if;

  update public.player_badges
  set is_equipped = false
  where user_id = uid and is_equipped;

  if p_badge_code is not null then
    update public.player_badges
    set is_equipped = true
    where user_id = uid and badge_code = p_badge_code;
  end if;

  return true;
end;
$$;

revoke all on function public.update_own_username(text) from public;
revoke execute on function public.update_own_username(text) from anon;
grant execute on function public.update_own_username(text) to authenticated;

revoke all on function public.equip_player_badge(text) from public;
revoke execute on function public.equip_player_badge(text) from anon;
grant execute on function public.equip_player_badge(text) to authenticated;

drop policy if exists "Users update their own profile"
  on public.profiles;
revoke update on public.profiles from public, anon, authenticated;

do $$
declare
  profile_column record;
begin
  for profile_column in
    select attribute.attname
    from pg_attribute attribute
    where attribute.attrelid = 'public.profiles'::regclass
      and attribute.attnum > 0
      and not attribute.attisdropped
  loop
    execute format(
      'revoke update (%I) on public.profiles from public, anon, authenticated',
      profile_column.attname
    );
  end loop;
end;
$$;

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

do $$
begin
  if to_regprocedure(
    'public.record_typing_result(text,integer,numeric,numeric,numeric,numeric,integer,integer,bigint)'
  ) is not null then
    execute
      'revoke all on function public.record_typing_result(text, integer, numeric, numeric, numeric, numeric, integer, integer, bigint) from public, anon, authenticated';
  end if;
end;
$$;

revoke all on function public.record_typing_result(
  text, integer, integer, numeric, numeric, numeric, numeric,
  integer, integer, bigint
) from public;
revoke execute on function public.record_typing_result(
  text, integer, integer, numeric, numeric, numeric, numeric,
  integer, integer, bigint
) from anon;
grant execute on function public.record_typing_result(
  text, integer, integer, numeric, numeric, numeric, numeric,
  integer, integer, bigint
) to authenticated;

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'player_badges'
  ) then
    alter publication supabase_realtime add table public.player_badges;
  end if;
end;
$$;

notify pgrst, 'reload schema';

commit;
