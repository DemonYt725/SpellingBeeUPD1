begin;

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
      'get_spelling_dictionary',
      'get_spelling_wr_count',
      'get_world_record_leaderboard'
    )
    and function_row.oid not in (
      coalesce(
        to_regprocedure(
          'public.record_spelling_word(text, integer, text, numeric, bigint)'
        )::oid,
        0::oid
      ),
      coalesce(
        to_regprocedure('public.get_spelling_dictionary(text)')::oid,
        0::oid
      ),
      coalesce(
        to_regprocedure('public.get_spelling_wr_count(uuid)')::oid,
        0::oid
      ),
      coalesce(
        to_regprocedure('public.get_world_record_leaderboard(integer)')::oid,
        0::oid
      )
    )
  limit 1;

  if unexpected_signature is not null then
    raise exception
      'Unexpected spelling/WR RPC signature: %. Inspect it before applying this migration.',
      unexpected_signature;
  end if;

  function_oid := to_regprocedure(
    'public.record_spelling_word(text, integer, text, numeric, bigint)'
  );

  if function_oid is null then
    raise exception
      'Expected public.record_spelling_word(text, integer, text, numeric, bigint). Apply the permanent-ban restoration migration first.';
  end if;

  actual_return_type := pg_get_function_result(function_oid);
  if actual_return_type <> 'jsonb' then
    raise exception
      'Unexpected return type for record_spelling_word: expected jsonb, found %',
      actual_return_type;
  end if;

  select function_row.proargnames
  into actual_argument_names
  from pg_catalog.pg_proc function_row
  where function_row.oid = function_oid;

  if actual_argument_names is distinct from array[
    'p_difficulty',
    'p_challenge_length',
    'p_word',
    'p_wpm',
    'p_elapsed_ms'
  ]::text[] then
    raise exception
      'Unexpected record_spelling_word argument names: found %',
      actual_argument_names;
  end if;

  for signature_row in
    select *
    from (
      values
        (
          'public.get_spelling_dictionary(text)',
          'TABLE(word text, world_record_wpm numeric, world_record_username text, personal_best_wpm numeric)',
          array[
            'p_difficulty',
            'word',
            'world_record_wpm',
            'world_record_username',
            'personal_best_wpm'
          ]::text[]
        ),
        (
          'public.get_spelling_wr_count(uuid)',
          'integer',
          array['p_user_id']::text[]
        ),
        (
          'public.get_world_record_leaderboard(integer)',
          'TABLE(username text, wrs_claimed bigint)',
          array['p_limit', 'username', 'wrs_claimed']::text[]
        )
    ) expected(signature, return_type, argument_names)
  loop
    function_oid := to_regprocedure(signature_row.signature);

    if function_oid is not null then
      actual_return_type := pg_get_function_result(function_oid);
      if actual_return_type <> signature_row.return_type then
        raise exception
          'Unexpected return type for %: expected %, found %',
          signature_row.signature,
          signature_row.return_type,
          actual_return_type;
      end if;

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
  end loop;
end;
$$;

create table if not exists public.spelling_dictionary_words (
  difficulty text not null check (
    difficulty in (
      'beginner',
      'novice',
      'moderate',
      'advanced',
      'expert',
      'genius',
      'master'
    )
  ),
  word_groups text[] not null,
  primary key (difficulty)
);

revoke all on public.spelling_dictionary_words from public, anon, authenticated;

insert into public.spelling_dictionary_words (difficulty, word_groups)
values
  ('beginner', array['air/heir', 'baby', 'bad', 'bag', 'ball/bawl', 'bat', 'bed', 'bee/be', 'blue/blew', 'book', 'cake', 'cat', 'dog', 'duck', 'eye/aye', 'fish/phish', 'five', 'four/for', 'gold', 'ink', 'kiss', 'milk', 'mix', 'one/won', 'pie/pi', 'rain/reign', 'read/red', 'size/sighs', 'sun/son', 'town', 'water', 'word/whirred']::text[]),
  ('novice', array['absorb', 'angel', 'bark', 'bean/been', 'bingo', 'black', 'bomb', 'brain', 'bread/bred', 'brown', 'cabin', 'circle', 'clever', 'cliff', 'clock', 'clutch', 'comply', 'convey', 'dairy', 'demon/daemon', 'echo', 'emoji', 'erupt', 'exile', 'film', 'filter', 'flower/flour', 'forbid', 'ghost', 'greedy', 'human', 'hungry', 'irony', 'noble/Nobel', 'pear/pair', 'pray/prey', 'random', 'robust', 'shark', 'stumble', 'twist', 'vein/vain', 'wrist']::text[]),
  ('moderate', array['abolish', 'absence', 'abstract', 'agaric', 'agnostic', 'alliance', 'alphabet', 'anatomical', 'appetite', 'automatic', 'bamboo', 'bayonet', 'biography', 'bizarre', 'breakthrough', 'broccoli', 'catalog/catalogue', 'chronic', 'congratulate', 'curious', 'daffodil', 'debris', 'diesel', 'dolphin', 'excellent', 'firefighter', 'formidable', 'gallant', 'gradual', 'guideline', 'heresy', 'immobilize', 'integrity', 'lactose', 'lightning', 'magnificent', 'meditate', 'paradox', 'plethora', 'pulsar', 'scrutiny', 'semicircle', 'sigma', 'strategic', 'subsidy', 'syntax', 'tangerine', 'telepathy', 'thesis', 'tremendous', 'uncomfortable', 'voluntary', 'zombie']::text[]),
  ('advanced', array['accommodation', 'ambiguous', 'anemone', 'bureaucracy', 'camouflage', 'chauffeur', 'conscientious', 'connoisseur', 'entrepreneur', 'exaggerate', 'hierarchy', 'indispensable', 'liaison', 'miscellaneous', 'mnemonic', 'reconnaissance', 'silhouette', 'sovereignty', 'ubiquitous', 'quintessential']::text[]),
  ('expert', array['acquiesce', 'antediluvian', 'apocryphal', 'capricious', 'dendrochronology', 'flibbertigibbet', 'gubernatorial', 'honorificabilitudinity', 'inchoate', 'lepidopterology', 'onomatopoeia', 'perspicacious', 'pulchritudinous', 'pusillanimous', 'sesquipedalian', 'syzygy']::text[]),
  ('genius', array['adrenocorticotropin/adrenocorticotrophin', 'antidisestablishmentarianism', 'autothaumaturgist', 'bourgeoisification', 'convolvulaceous', 'counterimmunoelectrophoresis', 'floccinaucinihilipilification', 'hippopotomonstrosesquippedaliophobia', 'otorhinolaryngological', 'pseudopseudohypoparathyroidism', 'supercalifragilisticexpialidocious']::text[]),
  ('master', array['acetylglucocoroglaucigenin', 'acrocephalopolydactylousdysplasia', 'canaliculodacryocystorhinostomy', 'cholangiopancreatography', 'chondromyxohemangioendotheliosarcoma', 'encephalocraniocutaneouslipomatosis', 'hematospectrophotometrically', 'immunoelectrochemiluminescence', 'lymphangioleiomyomatosis', 'neohesperidindihydrochalcone', 'pneumonoultramicroscopicsilicovolcanoconiosis', 'psychoneuroendocrinological', 'ribulosebisphosphatecarboxylaseoxygenase', 'stereoelectroencephalography', 'uvulopalatopharyngoplasty']::text[])
on conflict (difficulty) do nothing;

create table if not exists public.spelling_word_records (
  word text primary key check (
    word = lower(btrim(word))
    and char_length(word) between 1 and 100
  ),
  user_id uuid not null references public.profiles(id) on delete cascade,
  wpm numeric(10,2) not null check (wpm >= 0),
  claimed_at timestamptz not null default now()
);

alter table public.spelling_word_records enable row level security;
revoke all on public.spelling_word_records from public, anon, authenticated;

create index if not exists spelling_results_user_word_wpm_idx
on public.spelling_results (
  user_id,
  (lower(btrim(word))),
  wpm desc
);

insert into public.spelling_word_records (word, user_id, wpm)
select distinct on (lower(btrim(results.word)))
  lower(btrim(results.word)),
  results.user_id,
  results.wpm
from public.spelling_results results
join public.spelling_dictionary_words dictionary
  on dictionary.difficulty = results.difficulty
cross join lateral unnest(dictionary.word_groups) as word_group(value)
cross join lateral unnest(
  string_to_array(lower(word_group.value), '/')
) as spelling(word)
where results.word is not null
  and lower(btrim(results.word)) = spelling.word
order by
  lower(btrim(results.word)),
  results.wpm desc,
  results.created_at asc,
  results.id asc
on conflict (word) do nothing;

create or replace function public.record_spelling_word(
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
  normalized_word text;
  effective_wpm numeric;
  banned boolean := false;
  reason_value text;
  record_claimed boolean := false;
  valid_word boolean;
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

  if p_difficulty is null
    or p_difficulty not in (
      'beginner',
      'novice',
      'moderate',
      'advanced',
      'expert',
      'genius',
      'master'
    ) then
    raise exception 'Invalid spelling difficulty';
  end if;

  normalized_word := lower(btrim(coalesce(p_word, '')));
  if char_length(normalized_word) = 0
    or char_length(normalized_word) > 100 then
    raise exception 'Spelling word must be 1-100 characters';
  end if;

  select exists (
    select 1
    from public.spelling_dictionary_words dictionary
    cross join lateral unnest(dictionary.word_groups) as word_group(value)
    cross join lateral unnest(
      string_to_array(lower(word_group.value), '/')
    ) as spelling(word)
    where dictionary.difficulty = p_difficulty
      and spelling.word = normalized_word
  )
  into valid_word;

  if not valid_word then
    raise exception 'Word is not in the selected spelling difficulty';
  end if;

  effective_wpm := case
    when p_elapsed_ms > 0
      then char_length(normalized_word) * 12000.0 / p_elapsed_ms
    else 0
  end;

  if effective_wpm >= 400 and char_length(normalized_word) >= 7 then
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
      normalized_word,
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
    normalized_word,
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

  insert into public.spelling_word_records as current_record (
    word,
    user_id,
    wpm,
    claimed_at
  )
  values (
    normalized_word,
    uid,
    effective_wpm,
    now()
  )
  on conflict (word) do update
  set
    user_id = excluded.user_id,
    wpm = excluded.wpm,
    claimed_at = now()
  where excluded.wpm > current_record.wpm
  returning true into record_claimed;

  record_claimed := found;

  if record_claimed then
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
        '[SERVER] %s has just claimed a WR on %s',
        username_value,
        normalized_word
      )
    );
  elsif effective_wpm >= 300 then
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
        normalized_word,
        round(effective_wpm, 1)
      )
    );
  end if;

  return jsonb_build_object(
    'banned', banned,
    'wpm', effective_wpm,
    'word', normalized_word,
    'reason', reason_value,
    'world_record_claimed', record_claimed
  );
end;
$$;

create or replace function public.get_spelling_dictionary(
  p_difficulty text
)
returns table (
  word text,
  world_record_wpm numeric,
  world_record_username text,
  personal_best_wpm numeric
)
language plpgsql
security definer
stable
set search_path = public, pg_temp
as $$
declare
  uid uuid := auth.uid();
begin
  if p_difficulty is null
    or p_difficulty not in (
      'beginner',
      'novice',
      'moderate',
      'advanced',
      'expert',
      'genius',
      'master'
    ) then
    raise exception 'Invalid spelling difficulty';
  end if;

  return query
  select
    spelling.word,
    coalesce(records.wpm, 0)::numeric,
    coalesce(profiles.username, '???'),
    coalesce((
      select max(results.wpm)
      from public.spelling_results results
      where uid is not null
        and results.user_id = uid
        and lower(btrim(results.word)) = spelling.word
    ), 0)::numeric
  from public.spelling_dictionary_words dictionary
  cross join lateral unnest(dictionary.word_groups) as word_group(value)
  cross join lateral unnest(
    string_to_array(lower(word_group.value), '/')
  ) as spelling(word)
  left join public.spelling_word_records records
    on records.word = spelling.word
  left join public.profiles
    on profiles.id = records.user_id
  where dictionary.difficulty = p_difficulty
  order by spelling.word;
end;
$$;

create or replace function public.get_spelling_wr_count(
  p_user_id uuid
)
returns integer
language sql
security definer
stable
set search_path = public, pg_temp
as $$
  select count(*)::integer
  from public.spelling_word_records
  where user_id = p_user_id;
$$;

create or replace function public.get_world_record_leaderboard(
  p_limit integer
)
returns table (
  username text,
  wrs_claimed bigint
)
language sql
security definer
stable
set search_path = public, pg_temp
as $$
  select
    profiles.username,
    count(*) as wrs_claimed
  from public.spelling_word_records records
  join public.profiles
    on profiles.id = records.user_id
  group by profiles.id, profiles.username
  order by count(*) desc, profiles.username asc
  limit greatest(1, least(coalesce(p_limit, 100), 100));
$$;

revoke all on function public.record_spelling_word(
  text, integer, text, numeric, bigint
) from public, anon, authenticated;
grant execute on function public.record_spelling_word(
  text, integer, text, numeric, bigint
) to authenticated;

revoke all on function public.get_spelling_dictionary(text)
  from public, anon, authenticated;
grant execute on function public.get_spelling_dictionary(text)
  to anon, authenticated;

revoke all on function public.get_spelling_wr_count(uuid)
  from public, anon, authenticated;
grant execute on function public.get_spelling_wr_count(uuid)
  to anon, authenticated;

revoke all on function public.get_world_record_leaderboard(integer)
  from public, anon, authenticated;
grant execute on function public.get_world_record_leaderboard(integer)
  to anon, authenticated;

notify pgrst, 'reload schema';

commit;
