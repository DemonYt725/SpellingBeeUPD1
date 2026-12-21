begin;

do $$
declare
  unexpected_signature text;
  signature_row record;
  function_oid oid;
  actual_return_type text;
  actual_argument_names text[];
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
      'get_leaderboard',
      'get_world_record_leaderboard',
      'get_spelling_dictionary',
      'get_spelling_wr_count',
      'sync_spelling_world_record_from_result',
      'suppress_generic_wpm_for_record_claim'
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
          'public.get_leaderboard(text, text, text, integer)'
        )::oid,
        0::oid
      ),
      coalesce(
        to_regprocedure(
          'public.get_world_record_leaderboard(integer)'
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
        to_regprocedure(
          'public.sync_spelling_world_record_from_result()'
        )::oid,
        0::oid
      ),
      coalesce(
        to_regprocedure(
          'public.suppress_generic_wpm_for_record_claim()'
        )::oid,
        0::oid
      )
    )
  limit 1;

  if unexpected_signature is not null then
    raise exception
      'Unexpected spelling/leaderboard function signature: %. Inspect it before applying this repair.',
      unexpected_signature;
  end if;

  for signature_row in
    select *
    from (
      values
        (
          'public.record_spelling_word(text, integer, text, numeric, bigint)',
          array['jsonb']::text[],
          array[
            'p_difficulty',
            'p_challenge_length',
            'p_word',
            'p_wpm',
            'p_elapsed_ms'
          ]::text[]
        ),
        (
          'public.get_leaderboard(text, text, text, integer)',
          array[
            'TABLE(username text, total_words bigint, time_ms bigint, average_wpm numeric, max_wpm numeric)',
            'TABLE(username text, total_words bigint, time_ms bigint, average_wpm numeric, max_wpm numeric, overall_score numeric)'
          ]::text[],
          array[
            'p_metric',
            'p_mode',
            'p_period',
            'p_limit'
          ]::text[]
        ),
        (
          'public.get_world_record_leaderboard(integer)',
          array['TABLE(username text, wrs_claimed bigint)']::text[],
          array['p_limit']::text[]
        ),
        (
          'public.get_spelling_dictionary(text)',
          array[
            'TABLE(word text, world_record_wpm numeric, world_record_username text, personal_best_wpm numeric)'
          ]::text[],
          array['p_difficulty']::text[]
        ),
        (
          'public.get_spelling_wr_count(uuid)',
          array['integer']::text[],
          array['p_user_id']::text[]
        ),
        (
          'public.sync_spelling_world_record_from_result()',
          array['trigger']::text[],
          array[]::text[]
        ),
        (
          'public.suppress_generic_wpm_for_record_claim()',
          array['trigger']::text[],
          array[]::text[]
        )
    ) expected(signature, return_types, argument_names)
  loop
    function_oid := to_regprocedure(signature_row.signature);

    if function_oid is null then
      if signature_row.signature =
        'public.record_spelling_word(text, integer, text, numeric, bigint)' then
        raise exception
          'Required permanent-ban RPC is missing; apply its restoration migration first.';
      end if;
      continue;
    end if;

    actual_return_type := pg_get_function_result(function_oid);
    if not (actual_return_type = any(signature_row.return_types)) then
      raise exception
        'Unexpected return type for %: allowed %, found %',
        signature_row.signature,
        signature_row.return_types,
        actual_return_type;
    end if;

    select coalesce(
      array_agg(
        function_row.proargnames[arg.position]
        order by arg.position
      ),
      array[]::text[]
    )
    into actual_argument_names
    from pg_catalog.pg_proc function_row
    cross join lateral generate_subscripts(
      function_row.proargnames,
      1
    ) as arg(position)
    where function_row.oid = function_oid
      and (
        function_row.proargmodes is null
        or function_row.proargmodes[arg.position] in ('i', 'b', 'v')
      );

    if actual_argument_names
      is distinct from signature_row.argument_names then
      raise exception
        'Unexpected input argument names for %: found %',
        signature_row.signature,
        actual_argument_names;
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

create table if not exists public.spelling_word_records (
  word text primary key check (
    word = lower(btrim(word))
    and char_length(word) between 1 and 100
  ),
  user_id uuid not null references public.profiles(id) on delete cascade,
  wpm numeric(10,2) not null check (wpm >= 0),
  claimed_at timestamptz not null default now()
);

do $$
declare
  column_row record;
  actual_type text;
begin
  for column_row in
    select *
    from (
      values
        ('profiles', 'id', 'uuid'),
        ('profiles', 'username', 'text'),
        ('typing_results', 'user_id', 'uuid'),
        ('typing_results', 'words_typed', 'integer'),
        ('typing_results', 'elapsed_ms', 'bigint'),
        ('typing_results', 'wpm', 'numeric(10,2)'),
        ('typing_results', 'created_at', 'timestamp with time zone'),
        ('spelling_results', 'id', 'uuid'),
        ('spelling_results', 'user_id', 'uuid'),
        ('spelling_results', 'difficulty', 'text'),
        ('spelling_results', 'word', 'text'),
        ('spelling_results', 'words_typed', 'integer'),
        ('spelling_results', 'elapsed_ms', 'bigint'),
        ('spelling_results', 'wpm', 'numeric(10,2)'),
        ('spelling_results', 'created_at', 'timestamp with time zone'),
        ('user_bans', 'user_id', 'uuid'),
        ('user_bans', 'active', 'boolean'),
        ('chat_messages', 'user_id', 'uuid'),
        ('chat_messages', 'username', 'text'),
        ('chat_messages', 'kind', 'text'),
        ('chat_messages', 'body', 'text'),
        ('chat_messages', 'created_at', 'timestamp with time zone'),
        ('spelling_dictionary_words', 'difficulty', 'text'),
        ('spelling_dictionary_words', 'word_groups', 'text[]'),
        ('spelling_word_records', 'word', 'text'),
        ('spelling_word_records', 'user_id', 'uuid'),
        ('spelling_word_records', 'wpm', 'numeric(10,2)'),
        ('spelling_word_records', 'claimed_at', 'timestamp with time zone')
    ) required(table_name, column_name, expected_type)
  loop
    select pg_catalog.format_type(
      attribute_row.atttypid,
      attribute_row.atttypmod
    )
    into actual_type
    from pg_catalog.pg_attribute attribute_row
    where attribute_row.attrelid = to_regclass(
      format('public.%I', column_row.table_name)
    )
      and attribute_row.attname = column_row.column_name
      and not attribute_row.attisdropped;

    if actual_type is distinct from column_row.expected_type then
      raise exception
        'Required column public.%.% must have type %, found %',
        column_row.table_name,
        column_row.column_name,
        column_row.expected_type,
        coalesce(actual_type, 'missing');
    end if;
  end loop;

  if not exists (
    select 1
    from pg_catalog.pg_index index_row
    join pg_catalog.pg_attribute attribute_row
      on attribute_row.attrelid = index_row.indrelid
      and attribute_row.attname = 'difficulty'
      and not attribute_row.attisdropped
    where index_row.indrelid =
      'public.spelling_dictionary_words'::regclass
      and index_row.indisunique
      and index_row.indisvalid
      and index_row.indpred is null
      and index_row.indnkeyatts = 1
      and index_row.indkey[0] = attribute_row.attnum
  ) then
    raise exception
      'spelling_dictionary_words requires a single-column unique key on difficulty';
  end if;

  if not exists (
    select 1
    from pg_catalog.pg_index index_row
    join pg_catalog.pg_attribute attribute_row
      on attribute_row.attrelid = index_row.indrelid
      and attribute_row.attname = 'word'
      and not attribute_row.attisdropped
    where index_row.indrelid =
      'public.spelling_word_records'::regclass
      and index_row.indisunique
      and index_row.indisvalid
      and index_row.indpred is null
      and index_row.indnkeyatts = 1
      and index_row.indkey[0] = attribute_row.attnum
  ) then
    raise exception
      'spelling_word_records requires a single-column unique key on word';
  end if;
end;
$$;

alter table public.spelling_dictionary_words enable row level security;
alter table public.spelling_word_records enable row level security;

revoke all on public.spelling_dictionary_words
  from public, anon, authenticated;
revoke all on public.spelling_word_records
  from public, anon, authenticated;

drop policy if exists "Dictionary words are publicly readable"
  on public.spelling_dictionary_words;
create policy "Dictionary words are publicly readable"
on public.spelling_dictionary_words
for select to anon, authenticated
using (true);

drop policy if exists "World records are publicly readable"
  on public.spelling_word_records;
create policy "World records are publicly readable"
on public.spelling_word_records
for select to anon, authenticated
using (true);

grant select on public.spelling_dictionary_words to anon, authenticated;
grant select on public.spelling_word_records to anon, authenticated;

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
  and not exists (
    select 1
    from public.user_bans bans
    where bans.user_id = results.user_id
      and bans.active = true
  )
order by
  lower(btrim(results.word)),
  results.wpm desc,
  results.created_at asc,
  results.id asc
on conflict (word) do nothing;

create or replace function public.sync_spelling_world_record_from_result()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  normalized_word text;
  username_value text;
  record_claimed boolean;
begin
  if exists (
    select 1
    from pg_catalog.pg_proc function_row
    where function_row.oid = to_regprocedure(
      'public.record_spelling_word(text, integer, text, numeric, bigint)'
    )
      and function_row.prosrc ilike
        '%insert into public.spelling_word_records%'
      and function_row.prosrc ilike '%world_record_claimed%'
      and function_row.prosrc ilike '%has just claimed a WR%'
  ) then
    return new;
  end if;

  if new.user_id is null or new.word is null or new.wpm is null then
    return new;
  end if;

  normalized_word := lower(btrim(new.word));
  if char_length(normalized_word) = 0
    or char_length(normalized_word) > 100 then
    return new;
  end if;

  if not exists (
    select 1
    from public.spelling_dictionary_words dictionary
    cross join lateral unnest(dictionary.word_groups) as word_group(value)
    cross join lateral unnest(
      string_to_array(lower(word_group.value), '/')
    ) as spelling(word)
    where dictionary.difficulty = new.difficulty
      and spelling.word = normalized_word
  ) then
    return new;
  end if;

  if exists (
    select 1
    from public.user_bans bans
    where bans.user_id = new.user_id
      and bans.active = true
  ) then
    return new;
  end if;

  insert into public.spelling_word_records as current_record (
    word,
    user_id,
    wpm,
    claimed_at
  )
  values (
    normalized_word,
    new.user_id,
    new.wpm,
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
    select profiles.username
    into username_value
    from public.profiles
    where profiles.id = new.user_id;

    if username_value is null then
      raise exception 'Spelling record owner profile not found';
    end if;

    insert into public.chat_messages (
      user_id,
      username,
      kind,
      body
    )
    values (
      new.user_id,
      username_value,
      'wpm',
      format(
        '[SERVER] %s has just claimed a WR on %s',
        username_value,
        normalized_word
      )
    );
  end if;

  return new;
end;
$$;

create or replace function public.suppress_generic_wpm_for_record_claim()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.kind <> 'wpm' or new.user_id is null then
    return new;
  end if;

  if exists (
    select 1
    from public.spelling_results results
    join public.spelling_word_records records
      on records.word = lower(btrim(results.word))
    where results.user_id = new.user_id
      and results.created_at = new.created_at
      and records.user_id = new.user_id
      and records.wpm = results.wpm
      and records.claimed_at = new.created_at
      and new.body in (
        format(
          '[SERVER] %s typed %s at %s WPM',
          new.username,
          results.word,
          round(results.wpm, 1)
        ),
        format(
          '[SERVER] %s just typed %s at %s WPM!',
          new.username,
          results.word,
          round(results.wpm, 1)
        )
      )
  ) then
    return null;
  end if;

  return new;
end;
$$;

revoke all on function public.sync_spelling_world_record_from_result()
  from public, anon, authenticated;
revoke all on function public.suppress_generic_wpm_for_record_claim()
  from public, anon, authenticated;

drop trigger if exists spelling_world_record_after_result
  on public.spelling_results;
create trigger spelling_world_record_after_result
after insert on public.spelling_results
for each row
execute function public.sync_spelling_world_record_from_result();

drop trigger if exists suppress_generic_wpm_for_record
  on public.chat_messages;
create trigger suppress_generic_wpm_for_record
before insert on public.chat_messages
for each row
execute function public.suppress_generic_wpm_for_record_claim();

drop function if exists public.get_leaderboard(
  text, text, text, integer
);

create function public.get_leaderboard(
  p_metric text,
  p_mode text,
  p_period text,
  p_limit integer
)
returns table (
  username text,
  total_words bigint,
  time_ms bigint,
  average_wpm numeric,
  max_wpm numeric,
  overall_score numeric
)
language plpgsql
security definer
set search_path = public, pg_temp
stable
as $$
begin
  if p_metric is null
    or p_metric not in (
      'overall',
      'words',
      'time',
      'average_wpm',
      'max_wpm'
    ) then
    raise exception 'Invalid leaderboard metric';
  end if;

  if p_mode is null or p_mode not in ('typing', 'spelling') then
    raise exception 'Invalid leaderboard mode';
  end if;

  if p_period is null or p_period not in ('weekly', 'all_time') then
    raise exception 'Invalid leaderboard period';
  end if;

  return query
  with mode_stats as (
    select
      results.user_id,
      sum(results.words_typed)::bigint as total_words,
      sum(results.elapsed_ms)::bigint as time_ms,
      avg(results.wpm)::numeric as average_wpm,
      max(results.wpm)::numeric as max_wpm
    from public.typing_results results
    where p_mode = 'typing'
      and (
        p_period = 'all_time'
        or results.created_at >= now() - interval '7 days'
      )
    group by results.user_id

    union all

    select
      results.user_id,
      sum(results.words_typed)::bigint as total_words,
      sum(results.elapsed_ms)::bigint as time_ms,
      (
        sum(results.wpm * results.words_typed)
        / nullif(sum(results.words_typed), 0)
      )::numeric as average_wpm,
      max(results.wpm)::numeric as max_wpm
    from public.spelling_results results
    where p_mode = 'spelling'
      and (
        p_period = 'all_time'
        or results.created_at >= now() - interval '7 days'
      )
    group by results.user_id
  ),
  eligible_stats as (
    select
      profiles.username,
      mode_stats.total_words,
      mode_stats.time_ms,
      coalesce(mode_stats.average_wpm, 0)::numeric as average_wpm,
      coalesce(mode_stats.max_wpm, 0)::numeric as max_wpm
    from mode_stats
    join public.profiles
      on profiles.id = mode_stats.user_id
    where not exists (
      select 1
      from public.user_bans bans
      where bans.user_id = mode_stats.user_id
        and bans.active = true
    )
  ),
  percentiles as (
    select
      eligible_stats.*,
      cume_dist() over (order by total_words asc) as words_percentile,
      cume_dist() over (order by time_ms asc) as time_percentile,
      cume_dist() over (order by average_wpm asc) as average_wpm_percentile,
      cume_dist() over (order by max_wpm asc) as max_wpm_percentile
    from eligible_stats
  ),
  scored_stats as (
    select
      percentiles.*,
      round(
        (
          (
            words_percentile
            + time_percentile
            + average_wpm_percentile
            + max_wpm_percentile
          ) * 25
        )::numeric,
        2
      ) as overall_score
    from percentiles
  )
  select
    scored_stats.username,
    scored_stats.total_words,
    scored_stats.time_ms,
    scored_stats.average_wpm,
    scored_stats.max_wpm,
    scored_stats.overall_score
  from scored_stats
  order by
    scored_stats.overall_score desc,
    scored_stats.total_words desc,
    scored_stats.time_ms desc,
    scored_stats.average_wpm desc,
    scored_stats.max_wpm desc,
    scored_stats.username asc
  limit greatest(1, least(coalesce(p_limit, 100), 100));
end;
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

revoke all on function public.get_leaderboard(
  text, text, text, integer
) from public, anon, authenticated;
grant execute on function public.get_leaderboard(
  text, text, text, integer
) to authenticated;

revoke all on function public.get_world_record_leaderboard(integer)
  from public, anon, authenticated;
grant execute on function public.get_world_record_leaderboard(integer)
  to anon, authenticated;

revoke all on function public.get_spelling_dictionary(text)
  from public, anon, authenticated;
grant execute on function public.get_spelling_dictionary(text)
  to anon, authenticated;

revoke all on function public.get_spelling_wr_count(uuid)
  from public, anon, authenticated;
grant execute on function public.get_spelling_wr_count(uuid)
  to anon, authenticated;

notify pgrst, 'reload schema';

commit;
