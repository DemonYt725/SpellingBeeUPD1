begin;

create or replace function public.admin_grant_coins(
  p_username text,
  p_amount integer
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  caller_is_owner boolean;
  target_id uuid;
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

  if p_amount is null or p_amount not in (250, 500, 1000, 2500) then
    raise exception 'Invalid coin grant amount';
  end if;

  select id
  into target_id
  from public.profiles
  where username = p_username;

  if target_id is null then
    return false;
  end if;

  perform 1
  from public.coin_wallets
  where user_id = target_id
  for update;

  if not found then
    raise exception 'Coin wallet not found';
  end if;

  update public.coin_wallets
  set
    balance = balance + p_amount,
    updated_at = clock_timestamp()
  where user_id = target_id;

  insert into public.coin_transactions (
    user_id,
    direction,
    amount,
    source
  )
  values (
    target_id,
    'earned',
    p_amount,
    'admin-grant'
  );

  return true;
end;
$$;

revoke all on function public.admin_grant_coins(text, integer)
  from public, anon, authenticated;
grant execute on function public.admin_grant_coins(text, integer)
  to authenticated;

notify pgrst, 'reload schema';

commit;
