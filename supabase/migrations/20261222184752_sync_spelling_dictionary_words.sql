begin;

insert into public.spelling_dictionary_words (difficulty, word_groups)
values
  (
    'beginner',
    array[
      'air/heir', 'baby', 'bad', 'bag', 'ball/bawl', 'bat', 'bed',
      'bee/be', 'blue/blew', 'book', 'cake', 'cat', 'dog', 'duck',
      'eye/aye', 'fish/phish', 'five', 'four/for', 'gold', 'ink',
      'kiss', 'milk', 'mix', 'one/won', 'pie/pi', 'rain/reign',
      'read/red', 'size/sighs', 'sun/son', 'town', 'water',
      'word/whirred', 'mop', 'pet', 'hot', 'aim', 'tree', 'go',
      'she', 'two'
    ]::text[]
  ),
  (
    'novice',
    array[
      'absorb', 'angel', 'bark', 'bean/been', 'bingo', 'black',
      'bomb', 'brain', 'bread/bred', 'brown', 'cabin', 'circle',
      'clever', 'cliff', 'clock', 'clutch', 'comply', 'convey',
      'dairy', 'demon/daemon', 'echo', 'emoji', 'erupt', 'exile',
      'film', 'filter', 'flower/flour', 'forbid', 'ghost', 'greedy',
      'human', 'hungry', 'irony', 'noble/Nobel', 'pear/pair',
      'pray/prey', 'random', 'robust', 'shark', 'stumble', 'twist',
      'vein/vain', 'wrist', 'tank', 'house', 'power', 'going',
      'meow', 'tough', 'alone', 'most', 'post', 'bank', 'mice',
      'train', 'orange', 'lime'
    ]::text[]
  ),
  (
    'moderate',
    array[
      'abolish', 'absence', 'abstract', 'agaric', 'agnostic',
      'alliance', 'alphabet', 'anatomical', 'appetite', 'automatic',
      'bamboo', 'bayonet', 'biography', 'bizarre', 'breakthrough',
      'broccoli', 'catalog/catalogue', 'chronic', 'congratulate',
      'curious', 'daffodil', 'debris', 'diesel', 'dolphin',
      'excellent', 'firefighter', 'formidable', 'gallant', 'gradual',
      'guideline', 'heresy', 'immobilize', 'integrity', 'lactose',
      'lightning', 'magnificent', 'meditate', 'paradox', 'plethora',
      'pulsar', 'scrutiny', 'semicircle', 'sigma', 'strategic',
      'subsidy', 'syntax', 'tangerine', 'telepathy', 'thesis',
      'tremendous', 'uncomfortable', 'voluntary', 'zombie',
      'microscope', 'kaleidoscope'
    ]::text[]
  ),
  (
    'advanced',
    array[
      'accommodation', 'ambiguous', 'anemone', 'bureaucracy',
      'camouflage', 'chauffeur', 'conscientious', 'connoisseur',
      'entrepreneur', 'exaggerate', 'hierarchy', 'indispensable',
      'liaison', 'miscellaneous', 'mnemonic', 'reconnaissance',
      'silhouette', 'sovereignty', 'ubiquitous', 'quintessential',
      'decentralization', 'expostulation', 'xylotypographical',
      'powerhouse'
    ]::text[]
  ),
  (
    'expert',
    array[
      'acquiesce', 'antediluvian', 'apocryphal', 'capricious',
      'dendrochronology', 'flibbertigibbet', 'gubernatorial',
      'inchoate', 'lepidopterology', 'onomatopoeia',
      'perspicacious', 'pulchritudinous', 'pusillanimous',
      'sesquipedalian', 'syzygy'
    ]::text[]
  ),
  (
    'genius',
    array[
      'adrenocorticotropin/adrenocorticotrophin',
      'antidisestablishmentarianism', 'autothaumaturgist',
      'bourgeoisification', 'convolvulaceous',
      'counterimmunoelectrophoresis',
      'floccinaucinihilipilification',
      'hippopotomonstrosesquippedaliophobia/hippopotomonstrosesquipedaliophobia',
      'otorhinolaryngological',
      'pseudopseudohypoparathyroidism',
      'supercalifragilisticexpialidocious', 'institutionalization',
      'subcompartmentalization', 'xenotransplantation',
      'oligonucleotide', 'photoplethysmography',
      'bromochlorodifluoromethane',
      'honorificabilitudinitatibus/honourificabilutidinitatibus',
      'honorificabilitudinity'
    ]::text[]
  ),
  (
    'master',
    array[
      'acetylglucocoroglaucigenin',
      'acrocephalopolydactylousdysplasia',
      'canaliculodacryocystorhinostomy',
      'cholangiopancreatography',
      'chondromyxohemangioendotheliosarcoma',
      'encephalocraniocutaneouslipomatosis',
      'hematospectrophotometrically',
      'immunoelectrochemiluminescence',
      'lymphangioleiomyomatosis',
      'neohesperidindihydrochalcone',
      'pneumonoultramicroscopicsilicovolcanoconiosis',
      'psychoneuroendocrinological',
      'ribulosebisphosphatecarboxylaseoxygenase',
      'stereoelectroencephalography', 'uvulopalatopharyngoplasty',
      'aequeosalinocalcalinoceraceoaluminosocupreovitriolic',
      'llanfairpwllgwyngyllgogerychwyrndrobwllllantysiliogogogoch',
      'laparohysterosalpingooophorectomy'
    ]::text[]
  )
on conflict (difficulty) do update
set word_groups = excluded.word_groups;

notify pgrst, 'reload schema';

commit;
