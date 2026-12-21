begin;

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

alter table public.user_bans enable row level security;
revoke all on public.user_bans from public, anon, authenticated;

do $$
declare
  unexpected_signature text;
  signature_row record;
  function_oid oid;
  actual_argument_names text[];
  actual_return_type text;
begin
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
    and function_row.proname in (
      'record_spelling_word',
      'get_current_ban',
      'get_banned_players',
      'admin_unban_player',
      'admin_ban_player'
    )
    and function_row.oid not in (
      coalesce(
        to_regprocedure(
          'public.record_spelling_word(text, integer, text, numeric, bigint)'
        )::oid,
        0::oid
      ),
      coalesce(
        to_regprocedure(
          'public.record_spelling_word(text, integer, numeric, bigint)'
        )::oid,
        0::oid
      ),
      coalesce(
        to_regprocedure('public.get_current_ban()')::oid,
        0::oid
      ),
      coalesce(
        to_regprocedure('public.get_banned_players(integer)')::oid,
        0::oid
      ),
      coalesce(
        to_regprocedure('public.admin_unban_player(text)')::oid,
        0::oid
      ),
      coalesce(
        to_regprocedure('public.admin_ban_player(text)')::oid,
        0::oid
      )
    )
  limit 1;

  if unexpected_signature is not null then
    raise exception
      'Unexpected public ban RPC signature: %. Inspect it before applying this repair.',
      unexpected_signature;
  end if;

  for signature_row in
    select *
    from (
      values
        (
          'public.record_spelling_word(text, integer, text, numeric, bigint)',
          array['jsonb', 'uuid']::text[],
          array[
            'p_difficulty',
            'p_challenge_length',
            'p_word',
            'p_wpm',
            'p_elapsed_ms'
          ]::text[]
        ),
        (
          'public.get_current_ban()',
          array['jsonb']::text[],
          null::text[]
        ),
        (
          'public.get_banned_players(integer)',
          array['jsonb']::text[],
          array['p_page']::text[]
        ),
        (
          'public.admin_unban_player(text)',
          array['boolean']::text[],
          array['p_username']::text[]
        ),
        (
          'public.admin_ban_player(text)',
          array['boolean']::text[],
          array['p_username']::text[]
        )
    ) expected(signature, return_types, argument_names)
  loop
    function_oid := to_regprocedure(signature_row.signature);

    if function_oid is not null then
      actual_return_type := pg_get_function_result(function_oid);

      if not (actual_return_type = any(signature_row.return_types)) then
        raise exception
          'Unexpected return type for %: allowed %, found %',
          signature_row.signature,
          signature_row.return_types,
          actual_return_type;
      end if;

      if signature_row.argument_names is not null then
        select function_row.proargnames
        into actual_argument_names
        from pg_catalog.pg_proc function_row
        where function_row.oid = function_oid;

        if actual_argument_names
          is distinct from signature_row.argument_names then
          raise exception
            'Unexpected argument names for %: found %',
            signature_row.signature,
            actual_argument_names;
        end if;
      end if;
    end if;
  end loop;
end;
$$;

drop function if exists public.record_spelling_word(
  text, integer, text, numeric, bigint
);

drop function if exists public.record_spelling_word(
  text, integer, numeric, bigint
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
    where user_id = uid
      and active = true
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

create or replace function public.get_current_ban()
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

create or replace function public.get_banned_players(p_page integer)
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

create or replace function public.admin_unban_player(p_username text)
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

revoke all on function public.get_banned_players(integer)
  from public, anon, authenticated;
grant execute on function public.get_banned_players(integer)
  to authenticated;

revoke all on function public.admin_unban_player(text)
  from public, anon, authenticated;
grant execute on function public.admin_unban_player(text)
  to authenticated;

revoke all on function public.admin_ban_player(text)
  from public, anon, authenticated;
grant execute on function public.admin_ban_player(text)
  to authenticated;

notify pgrst, 'reload schema';

commit;
