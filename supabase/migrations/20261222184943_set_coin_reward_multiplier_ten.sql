begin;

update public.coin_reward_config
set
  global_multiplier = 10,
  updated_at = clock_timestamp()
where singleton = true;

commit;
