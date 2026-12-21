begin;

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

revoke all on function public.get_current_ban()
  from public, anon, authenticated;
grant execute on function public.get_current_ban()
  to authenticated;

notify pgrst, 'reload schema';

commit;
