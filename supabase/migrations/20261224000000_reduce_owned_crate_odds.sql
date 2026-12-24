begin;

create or replace function public.buy_font_crate()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  uid uuid := auth.uid();
  current_balance bigint;
  chosen_font text;
  inventory_id uuid;
  already_owned boolean;
  refund_coins integer := 0;
  available_fonts text[] := array[
    'geist-mono',
    'system-mono',
    'courier-new',
    'consolas',
    'lucida-console',
    'sans',
    'system-sans',
    'verdana',
    'trebuchet',
    'comic-sans',
    'serif',
    'times-new-roman',
    'impact'
  ];
  weighted_fonts text[];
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

  select array_agg(
    available.font_code
    order by available.position, copies.copy_number
  )
  into weighted_fonts
  from unnest(available_fonts) with ordinality
    as available(font_code, position)
  cross join lateral generate_series(
    1,
    case
      when exists (
        select 1
        from public.player_font_inventory owned
        where owned.user_id = uid
          and owned.font_code = available.font_code
      ) then 1
      else 2
    end
  ) as copies(copy_number);

  chosen_font := weighted_fonts[
    floor(random() * array_length(weighted_fonts, 1))::integer + 1
  ];

  select exists (
    select 1
    from public.player_font_inventory
    where user_id = uid and font_code = chosen_font
  )
  into already_owned;

  if already_owned then
    refund_coins := 250;
  else
    insert into public.player_font_inventory (user_id, font_code)
    values (uid, chosen_font)
    returning id into inventory_id;
  end if;

  update public.coin_wallets
  set
    balance = balance - 1000 + refund_coins,
    updated_at = clock_timestamp()
  where user_id = uid;

  insert into public.coin_transactions (user_id, direction, amount, source)
  values (uid, 'spent', 1000, 'font-crate');

  if refund_coins > 0 then
    insert into public.coin_transactions (user_id, direction, amount, source)
    values (uid, 'earned', refund_coins, 'crate-duplicate-refund');
  end if;

  return jsonb_build_object(
    'id', inventory_id,
    'font_code', chosen_font,
    'duplicate', already_owned,
    'refund_coins', refund_coins
  );
end;
$$;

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
  weighted_colors text[];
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

  select array_agg(
    available.color_code
    order by available.position, copies.copy_number
  )
  into weighted_colors
  from unnest(available_colors) with ordinality
    as available(color_code, position)
  cross join lateral generate_series(
    1,
    case
      when exists (
        select 1
        from public.player_color_inventory owned
        where owned.user_id = uid
          and owned.color_code = available.color_code
      ) then 1
      else 2
    end
  ) as copies(copy_number);

  chosen_color := weighted_colors[
    floor(random() * array_length(weighted_colors, 1))::integer + 1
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

revoke all on function public.buy_font_crate()
  from public, anon, authenticated;
grant execute on function public.buy_font_crate() to authenticated;

revoke all on function public.buy_color_crate()
  from public, anon, authenticated;
grant execute on function public.buy_color_crate() to authenticated;

notify pgrst, 'reload schema';

commit;
