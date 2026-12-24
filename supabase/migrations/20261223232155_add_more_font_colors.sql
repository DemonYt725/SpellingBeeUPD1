begin;

alter table public.player_color_inventory
  drop constraint if exists player_color_inventory_color_code_check;

alter table public.player_color_inventory
  add constraint player_color_inventory_color_code_check
  check (
    color_code in (
      'emerald',
      'sky',
      'violet',
      'rose',
      'red',
      'gold',
      'orange',
      'aqua',
      'blue',
      'indigo',
      'fuchsia',
      'pink',
      'lime',
      'teal',
      'lavender',
      'white',
      'navy',
      'coral',
      'mint',
      'burgundy',
      'turquoise',
      'silver',
      'chocolate',
      'chartreuse'
    )
  );

create or replace function public.buy_color_crate()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  uid uuid := auth.uid();
  current_balance bigint;
  chosen_color text;
  inventory_id uuid;
  already_owned boolean;
  refund_coins integer := 0;
  available_colors text[] := array[
    'emerald',
    'sky',
    'violet',
    'rose',
    'red',
    'gold',
    'orange',
    'aqua',
    'blue',
    'indigo',
    'fuchsia',
    'pink',
    'lime',
    'teal',
    'lavender',
    'white',
    'navy',
    'coral',
    'mint',
    'burgundy',
    'turquoise',
    'silver',
    'chocolate',
    'chartreuse'
  ];
begin
  if uid is null then
    raise exception 'Authentication required';
  end if;

  select balance
  into current_balance
  from public.coin_wallets
  where user_id = uid
  for update;

  if not found then
    raise exception 'Coin wallet not found';
  end if;

  if current_balance < 1000 then
    raise exception 'Not enough coins';
  end if;

  chosen_color := available_colors[
    floor(random() * array_length(available_colors, 1))::integer + 1
  ];

  select exists (
    select 1
    from public.player_color_inventory
    where user_id = uid and color_code = chosen_color
  )
  into already_owned;

  if already_owned then
    refund_coins := 250;
  else
    insert into public.player_color_inventory (user_id, color_code)
    values (uid, chosen_color)
    returning id into inventory_id;
  end if;

  update public.coin_wallets
  set
    balance = balance - 1000 + refund_coins,
    updated_at = clock_timestamp()
  where user_id = uid;

  insert into public.coin_transactions (user_id, direction, amount, source)
  values (uid, 'spent', 1000, 'font-color-crate');

  if refund_coins > 0 then
    insert into public.coin_transactions (user_id, direction, amount, source)
    values (uid, 'earned', refund_coins, 'crate-duplicate-refund');
  end if;

  return jsonb_build_object(
    'id', inventory_id,
    'color_code', chosen_color,
    'duplicate', already_owned,
    'refund_coins', refund_coins
  );
end;
$$;

revoke all on function public.buy_color_crate()
  from public, anon, authenticated;
grant execute on function public.buy_color_crate() to authenticated;

notify pgrst, 'reload schema';

commit;
