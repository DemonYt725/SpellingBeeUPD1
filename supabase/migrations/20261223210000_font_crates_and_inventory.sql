begin;

create table if not exists public.player_font_inventory (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  font_code text not null check (
    font_code in (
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
    )
  ),
  acquired_at timestamptz not null default now()
);

create index if not exists player_font_inventory_user_acquired_idx
  on public.player_font_inventory (user_id, acquired_at desc);

alter table public.player_font_inventory enable row level security;

drop policy if exists "Users read their font inventory"
  on public.player_font_inventory;
create policy "Users read their font inventory"
  on public.player_font_inventory
  for select
  to authenticated
  using (user_id = (select auth.uid()));

revoke all on public.player_font_inventory from public, anon, authenticated;
grant select on public.player_font_inventory to authenticated;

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

  chosen_font := available_fonts[
    floor(random() * array_length(available_fonts, 1))::integer + 1
  ];

  update public.coin_wallets
  set balance = balance - 1000, updated_at = clock_timestamp()
  where user_id = uid;

  insert into public.coin_transactions (user_id, direction, amount, source)
  values (uid, 'spent', 1000, 'font-crate');

  insert into public.player_font_inventory (user_id, font_code)
  values (uid, chosen_font)
  returning id into inventory_id;

  return jsonb_build_object('id', inventory_id, 'font_code', chosen_font);
end;
$$;

revoke all on function public.buy_font_crate() from public, anon, authenticated;
grant execute on function public.buy_font_crate() to authenticated;

notify pgrst, 'reload schema';

commit;
