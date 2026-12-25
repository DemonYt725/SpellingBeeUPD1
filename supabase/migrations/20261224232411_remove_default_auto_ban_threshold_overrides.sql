begin;

create or replace function public.get_auto_ban_threshold_overrides()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
stable
as $$
declare
  is_owner_value boolean;
  overrides jsonb;
begin
  select is_owner
  into is_owner_value
  from public.profiles
  where id = auth.uid();

  if is_owner_value is distinct from true then
    raise exception 'Owner access required';
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'username', profiles.username,
        'threshold_wpm', thresholds.threshold_wpm,
        'updated_at', thresholds.updated_at
      )
      order by lower(profiles.username)
    ),
    '[]'::jsonb
  )
  into overrides
  from public.user_auto_ban_thresholds thresholds
  join public.profiles profiles
    on profiles.id = thresholds.user_id
  where thresholds.threshold_wpm <> 400;

  return overrides;
end;
$$;

create or replace function public.admin_set_auto_ban_threshold(
  p_username text,
  p_threshold_wpm integer
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  is_owner_value boolean;
  target_id uuid;
  target_is_owner boolean;
begin
  select is_owner
  into is_owner_value
  from public.profiles
  where id = auth.uid();

  if is_owner_value is distinct from true then
    raise exception 'Owner access required';
  end if;

  if p_username is null or p_username = '' then
    raise exception 'An exact username is required';
  end if;

  if p_threshold_wpm is null
    or p_threshold_wpm not in (400, 500, 550, 600, 650, 700, 750, 800) then
    raise exception 'Invalid automatic-ban WPM threshold';
  end if;

  select id, is_owner
  into target_id, target_is_owner
  from public.profiles
  where username = p_username;

  if target_id is null then
    return false;
  end if;

  if target_is_owner then
    raise exception 'Owner accounts are exempt from automatic bans';
  end if;

  if p_threshold_wpm = 400 then
    delete from public.user_auto_ban_thresholds
    where user_id = target_id;
    return true;
  end if;

  insert into public.user_auto_ban_thresholds (
    user_id,
    threshold_wpm,
    updated_at
  )
  values (
    target_id,
    p_threshold_wpm,
    now()
  )
  on conflict (user_id) do update
  set
    threshold_wpm = excluded.threshold_wpm,
    updated_at = now();

  return true;
end;
$$;

delete from public.user_auto_ban_thresholds
where threshold_wpm = 400;

notify pgrst, 'reload schema';

commit;
