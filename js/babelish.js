// Babelish engine: turns English text into a mix of languages.
// Steps per sentence: tokenize -> tag parts of speech -> chunk into phrases ->
// reorder by the chosen grammar -> swap words into other languages -> render HTML.
(function () {
  const R = window.Romanize;

  const LANGS = [
    { code: 'zh', name: { en: 'Mandarin', zh: '中文' }, native: '中文' },
    { code: 'ja', name: { en: 'Japanese', zh: '日文' }, native: '日本語' },
    { code: 'ko', name: { en: 'Korean', zh: '韓文' }, native: '한국어' },
    { code: 'es', name: { en: 'Spanish', zh: '西班牙文' }, native: 'Español' },
    { code: 'fr', name: { en: 'French', zh: '法文' }, native: 'Français' },
    { code: 'de', name: { en: 'German', zh: '德文' }, native: 'Deutsch' },
    { code: 'pt', name: { en: 'Portuguese', zh: '葡萄牙文' }, native: 'Português' },
    { code: 'ru', name: { en: 'Russian', zh: '俄文' }, native: 'Русский' },
    { code: 'hi', name: { en: 'Hindi', zh: '印地文' }, native: 'हिन्दी' },
    { code: 'ar', name: { en: 'Arabic', zh: '阿拉伯文' }, native: 'العربية' }
  ];
  const ORDER = LANGS.map((l) => l.code);
  const LATIN = new Set(['es', 'fr', 'de', 'pt']);

  // ---------------- lexicon ----------------
  const KANA_ONLY = /^[\u3040-\u30ff\u30fc\s]+$/;

  function parseForm(lang, v) {
    const c = v.indexOf(':');
    const text = c >= 0 ? v.slice(0, c) : v;
    const reading = c >= 0 ? v.slice(c + 1) : '';
    if (lang === 'zh') {
      const [trad, simp] = text.split('/');
      return { trad, simp: simp || trad, pinyin: reading };
    }
    if (lang === 'ja') return { text, kana: reading || (KANA_ONLY.test(text) ? text : '') };
    return { text, translit: reading };
  }

  function buildIndex(lines) {
    const index = new Map();
    for (const line of lines || []) {
      const f = line.split('|');
      if (f.length !== 3 + ORDER.length) { console.warn('Bad lexicon line:', line); continue; }
      const keys = f[0].split(',').map((s) => s.trim());
      const entry = { id: keys[0].replace('$', ''), pos: f[1], lvl: Number(f[2]), forms: {} };
      ORDER.forEach((lang, i) => {
        let v = f[3 + i].trim();
        if (!v) return;
        let famous = false;
        if (v[0] === '!') { famous = true; v = v.slice(1); }
        entry.forms[lang] = Object.assign(parseForm(lang, v), { famous });
      });
      for (const k of keys) {
        if (!index.has(k)) index.set(k, []);
        index.get(k).push(entry);
      }
    }
    return index;
  }
  const INDEX = buildIndex(window.LEX_LINES);

  // Per-story glossaries (js/glossary/*.js): looked up first while that story renders,
  // so a word gets the sense it has in that story.
  const STORY_INDEX = new Map();
  let ACTIVE = null;
  function storyIndex(id) {
    const lines = (window.STORY_LEX || {})[id];
    if (!lines) return null;
    if (!STORY_INDEX.has(id)) STORY_INDEX.set(id, buildIndex(lines));
    return STORY_INDEX.get(id);
  }
  function idxGet(k) {
    const own = ACTIVE && ACTIVE.get(k);
    const shared = INDEX.get(k);
    return own ? (shared ? own.concat(shared) : own) : shared;
  }
  function idxHas(k) { return INDEX.has(k) || !!(ACTIVE && ACTIVE.has(k)); }

  // ---------------- phrases ----------------
  // A key with a space ("at last", "for heaven's sake") is a phrase. Before tagging, a run of words
  // that matches one becomes a single word carrying the phrase's entry.
  // "one's" in a key matches any possessive (under one's breath = under her breath);
  // the last word may take a plural -s (gas chamber = gas chambers).
  const ONES = "\u0000one's";
  const POSSESSIVES = new Set(['my', 'your', 'his', 'her', 'its', 'our', 'their']);
  const PHRASE_TABLES = new WeakMap();
  function phraseTable(index) {
    if (!index) return null;
    if (PHRASE_TABLES.has(index)) return PHRASE_TABLES.get(index);
    const table = new Map();
    for (const [key, entries] of index) {
      if (!key.includes(' ')) continue;
      const lows = tokenize(key).filter((t) => t.type === 'w').map((t) => t.low);
      const seq = [];
      for (let i = 0; i < lows.length; i++) {
        if (lows[i] === 'one' && lows[i + 1] === "'s") { seq.push(ONES); i++; } else seq.push(lows[i]);
      }
      if (!table.has(seq[0])) table.set(seq[0], []);
      table.get(seq[0]).push({ seq, key, entry: entries[0] });
    }
    for (const list of table.values()) list.sort((a, b) => b.seq.length - a.seq.length);
    PHRASE_TABLES.set(index, table);
    return table;
  }
  function phraseMatches(sent, i, seq) {
    if (i + seq.length > sent.length) return false;
    return seq.every((w, j) => {
      const t = sent[i + j];
      if (!t || t.type !== 'w') return false;
      if (w === ONES) return POSSESSIVES.has(t.low);
      if (t.low === w) return true;
      return j === seq.length - 1 && (t.low === w + 's' || t.low === w + 'es');
    });
  }
  function mergePhrases(sent) {
    const tables = [phraseTable(ACTIVE), phraseTable(INDEX)].filter(Boolean);
    const out = [];
    for (let i = 0; i < sent.length; i++) {
      const t = sent[i];
      let hit = null;
      if (t.type === 'w') {
        for (const table of tables) {
          for (const c of table.get(t.low) || []) {
            if ((!hit || c.seq.length > hit.seq.length) && phraseMatches(sent, i, c.seq)) hit = c;
          }
        }
      }
      if (!hit) { out.push(t); continue; }
      const span = sent.slice(i, i + hit.seq.length);
      out.push({
        type: 'w', id: t.id, sp: t.sp, phrase: true, entry: hit.entry, low: hit.key, lemma: hit.key,
        text: span.map((x, j) => (j && x.sp ? ' ' : '') + x.text).join('')
      });
      i += hit.seq.length - 1;
    }
    return out;
  }

  // ---------------- word lists ----------------
  const set = (s) => new Set(s.split(' '));
  const ARTICLES = set('the a an');
  const POSS_DET = set('my your his her its our their');
  const DEMONSTRATIVE = set('this these those every each all some any no another');
  const PRONOUNS = set('i me you he him she her it we us they them myself yourself himself herself itself ourselves themselves someone somebody nobody everyone everybody everything nothing something anything anyone one who whom what');
  const SUBJECT_PRON = set('i you he she it we they');
  const OBJECT_PRON = set('me him her us them it');
  const BE = set('am is are was were be been being');
  const HAVE = set('have has had having');
  const DO = set('do does did');
  const MODALS = set('will would shall should can could may might must');
  const PREPS = set('in on at to from with by for of into onto upon over under through about before after since until toward towards against between among without within behind beyond near across along around off out up down during despite except like');
  const PARTICLE_ADV = set('up down out off away back over');
  const CONJS = set('and but or nor yet');
  const SUBS = set('that because when while if although though whether where which who whom whose unless as since until before after once than');
  const CLAUSE_PREPS = set('before after since until');
  const WH = set('what who why how where when which whom whose');
  const PREVERB_PREPS = set('in at on from with for into upon by through during near toward towards under over behind before after across around along without');
  const ABBR = set('mr mrs dr jr st ms');
  const FUNCTION_ADV = set('there so too just quite rather such once ever already yet instead indeed else');
  const IRREGULAR = {
    went: 'go', gone: 'go', was: 'be', were: 'be', been: 'be', said: 'say', came: 'come', saw: 'see', seen: 'see',
    thought: 'think', knew: 'know', known: 'know', took: 'take', taken: 'take', gave: 'give', given: 'give',
    found: 'find', told: 'tell', made: 'make', felt: 'feel', left: 'leave', stood: 'stand', sat: 'sit', men: 'man',
    women: 'woman', children: 'child', got: 'get', began: 'begin', begun: 'begin', brought: 'bring', held: 'hold',
    kept: 'keep', fell: 'fall', fallen: 'fall', ran: 'run', heard: 'hear', meant: 'mean', shot: 'shoot',
    threw: 'throw', thrown: 'throw', rose: 'rise', wept: 'weep', drank: 'drink', ate: 'eat', grew: 'grow',
    grown: 'grow', shook: 'shake', became: 'become', forgot: 'forget', forgotten: 'forget', lay: 'lie',
    led: 'lead', put: 'put', let: 'let', kids: 'kid', lives: 'life', dying: 'die', lying: 'lie'
  };
  const IRREGULAR_PARTICIPLE = set('gone been seen known taken given made found told felt left stood sat begun brought held kept fallen heard meant shot thrown grown become forgotten led put let drawn done born had');

  function lexHas(lemma) { return idxHas(lemma); }

  // Find the dictionary form of a word. Returns { lemma, infl } where infl is 'past', 'ing', 's' or ''.
  function lemmatize(low) {
    if (lexHas(low)) return { lemma: low, infl: '' };
    if (IRREGULAR[low]) return { lemma: IRREGULAR[low], infl: 'past' };
    const tries = [];
    if (low.endsWith('ies')) tries.push([low.slice(0, -3) + 'y', 's']);
    if (low.endsWith('es')) tries.push([low.slice(0, -2), 's']);
    if (low.endsWith('s')) tries.push([low.slice(0, -1), 's']);
    if (low.endsWith('ied')) tries.push([low.slice(0, -3) + 'y', 'past']);
    if (low.endsWith('ed')) {
      tries.push([low.slice(0, -2), 'past'], [low.slice(0, -1), 'past']);
      if (low.length > 4 && low[low.length - 3] === low[low.length - 4]) tries.push([low.slice(0, -3), 'past']);
    }
    if (low.endsWith('ing')) {
      tries.push([low.slice(0, -3), 'ing'], [low.slice(0, -3) + 'e', 'ing']);
      if (low.length > 5 && low[low.length - 4] === low[low.length - 5]) tries.push([low.slice(0, -4), 'ing']);
    }
    if (low.endsWith('est')) tries.push([low.slice(0, -3), ''], [low.slice(0, -2), '']);
    if (low.endsWith('er')) tries.push([low.slice(0, -2), ''], [low.slice(0, -1), '']);
    if (low.endsWith('ily')) tries.push([low.slice(0, -3) + 'y', 'ly']);
    if (low.endsWith('ly')) tries.push([low.slice(0, -2), 'ly'], [low.slice(0, -1) + 'e', 'ly']);
    for (const [lemma, infl] of tries) if (lexHas(lemma)) return { lemma, infl };
    return { lemma: low, infl: low.endsWith('ed') ? 'past' : low.endsWith('ing') ? 'ing' : '' };
  }

  // ---------------- tokenizer ----------------
  const OPENING = set('“ ‘ ( ¿');
  const CLOSING = set(', . ; : ! ? ” ’ ) …');
  const SENTENCE_END = set('. ! ? …');

  function tokenize(text) {
    const toks = [];
    const re = /(\s+)|([A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*['’]?)|(\.\.\.|--|.)/g;
    let m;
    let space = false;
    let id = 0;
    const push = (t) => { t.id = id++; t.sp = space; space = false; toks.push(t); return t; };
    while ((m = re.exec(text))) {
      if (m[1]) {
        if (m[1].includes('\n')) { push({ type: 'br' }); } else space = true;
        continue;
      }
      if (m[2]) {
        let w = m[2].replace(/’/g, "'");
        let trailingQuote = false;
        if (w.endsWith("'") && !/s'$/i.test(w)) { w = w.slice(0, -1); trailingQuote = true; }
        // Mr. / Mrs. / Dr. and initials like "K."
        const nextCh = text[re.lastIndex];
        if (nextCh === '.' && (ABBR.has(w.toLowerCase()) ||
            (/^[A-Z]$/.test(w) && /^\. [A-Z][a-z]/.test(text.slice(re.lastIndex, re.lastIndex + 4))))) {
          w += '.';
          re.lastIndex++;
        }
        splitContraction(w).forEach((piece, i) => {
          const t = push({ type: 'w', text: piece.text, low: piece.low });
          if (i > 0) { t.host = t.id - 1; t.contr = true; t.full = piece.full; }
        });
        if (trailingQuote) push({ type: 'p', text: '’' });
        continue;
      }
      let p = m[3];
      if (p === '--') p = '—';
      if (p === '...') p = '…';
      if (p === '"' || p === "'") {
        const prev = toks[toks.length - 1];
        const open = !prev || space || prev.type === 'br' || (prev.type === 'p' && (OPENING.has(prev.text) || prev.text === '—'));
        p = p === '"' ? (open ? '“' : '”') : (open ? '‘' : '’');
      }
      push({ type: 'p', text: p });
    }
    // a dash keeps the spacing it had after it
    toks.forEach((t, i) => { if (t.type === 'p' && t.text === '—') t.spAfter = !!(toks[i + 1] && toks[i + 1].sp); });
    return toks;
  }

  function splitContraction(w) {
    const low = w.toLowerCase();
    if (low === 'cannot') return [{ text: w.slice(0, 3), low: 'can' }, { text: 'not', low: 'not', full: 'not' }];
    const m = /^(.+?)(n't|'s|'m|'re|'ve|'ll|'d|s')$/i.exec(w);
    if (!m) return [{ text: w, low }];
    let host = m[1];
    let tail = m[2];
    if (tail.toLowerCase() === "s'") { host += 's'; tail = "'"; }
    let hostLow = host.toLowerCase();
    if (tail.toLowerCase() === "n't") {
      if (hostLow === 'ca') { hostLow = 'can'; host = host + 'n'; }
      if (hostLow === 'wo') { hostLow = 'will'; host = host[0] === 'W' ? 'Will' : 'will'; }
      return [{ text: host, low: hostLow }, { text: "n't", low: 'not', full: 'not' }];
    }
    const FULL = { "'m": 'am', "'re": 'are', "'ve": 'have', "'ll": 'will', "'d": 'would', "'s": "'s", "'": "'" };
    return [{ text: host, low: hostLow }, { text: tail, low: tail.toLowerCase(), full: FULL[tail.toLowerCase()] }];
  }

  // ---------------- tagging ----------------
  const POS_TAG = { n: 'N', v: 'V', a: 'ADJ', r: 'ADV', p: 'PRON', d: 'DEM', c: 'CONJ', s: 'SUB', x: 'PREP', m: 'NUM', q: 'NEG', i: 'INTJ', t: 'TITLE' };

  function lookup(key, wanted) {
    const list = idxGet(key);
    if (!list) return null;
    if (wanted) for (const want of wanted) { const e = list.find((x) => x.pos === want); if (e) return e; }
    return list[0];
  }

  function isWord(t) { return t && t.type === 'w'; }

  function looksVerbal(t) {
    if (!isWord(t)) return false;
    if (t.low === 'not' || t.low === "n't") return true;
    const { lemma, infl } = lemmatize(t.low);
    const list = idxGet(lemma);
    if (list && list.some((e) => e.pos === 'v')) return true;
    return infl === 'past' || infl === 'ing' || IRREGULAR_PARTICIPLE.has(t.low);
  }

  function looksNominal(t) {
    if (!isWord(t)) return false;
    if (ARTICLES.has(t.low) || POSS_DET.has(t.low) || PRONOUNS.has(t.low) || PREPS.has(t.low) || CONJS.has(t.low) || BE.has(t.low) ||
        SUBS.has(t.low) || FUNCTION_ADV.has(t.low) || t.low === 'not' || t.low === 'never') return false;
    const list = idxGet(lemmatize(t.low).lemma);
    if (list) return list.some((e) => e.pos === 'n' || e.pos === 'a' || e.pos === 'm');
    return !/^(will|would|can|could|may|might|must|shall|should|do|does|did|have|has|had)$/.test(t.low);
  }

  function tagSentence(toks) {
    let initial = true;
    toks.forEach((t, i) => {
      if (t.type !== 'w') {
        t.tag = t.type === 'br' ? 'BR' : 'P';
        if (t.type === 'p' && (OPENING.has(t.text) || t.text === ':')) initial = initial || OPENING.has(t.text);
        return;
      }
      const prev = toks[i - 1];
      const next = toks[i + 1];
      const low = t.low;
      t.initial = initial;
      initial = false;
      const cap = /^[A-Z]/.test(t.text);
      t.wasCap = cap;
      if (t.phrase) { t.tag = POS_TAG[t.entry.pos] || 'ADV'; return; }

      if (t.contr) {
        if (low === 'not') t.tag = 'NEG';
        else if (low === "'s") {
          const host = toks[i - 1];
          const pronounLike = host && (PRONOUNS.has(host.low) || set('here there that what who where how').has(host.low));
          t.tag = pronounLike ? 'AUX' : 'POSSM';
          if (pronounLike) t.full = 'is';
        } else if (low === "'") t.tag = 'POSSM';
        else t.tag = 'AUX';
        return;
      }
      if (/^\d+$/.test(low)) { t.tag = 'NUM'; return; }
      if (ARTICLES.has(low)) { t.tag = 'DET'; return; }
      if (low === 'her') { t.tag = looksNominal(next) ? 'POSS' : 'PRON'; t.key = t.tag === 'POSS' ? 'her$' : 'her'; return; }
      if (POSS_DET.has(low)) { t.tag = 'POSS'; return; }
      if (low === 'that') {
        const nominal = looksNominal(next) && !PRONOUNS.has(next.low) && !/^[A-Z]/.test(next.text);
        t.tag = nominal ? 'DEM' : 'SUB';
        if (nominal) t.key = 'that$';
        return;
      }
      if (low === 'like') {
        const verbal = prev && isWord(prev) && (SUBJECT_PRON.has(prev.low) || prev.low === 'to' || prev.low === 'not' || MODALS.has(prev.low) || DO.has(prev.low));
        t.tag = verbal ? 'V' : 'PREP';
        t.key = verbal ? 'like' : 'like$';
        return;
      }
      if (low === 'to') { t.tag = next && isWord(next) && looksVerbal(next) && !looksNominal(next) ? 'INF' : 'PREP'; return; }
      if (CLAUSE_PREPS.has(low)) {
        t.tag = next && isWord(next) && (SUBJECT_PRON.has(next.low) || /^[A-Z]/.test(next.text)) ? 'SUB' : 'PREP';
        return;
      }
      if (low === 'not' || low === 'never') { t.tag = 'NEG'; return; }
      if (FUNCTION_ADV.has(low)) { t.tag = 'ADV'; return; }
      if (BE.has(low) || MODALS.has(low)) { t.tag = 'AUX'; return; }
      if (HAVE.has(low)) {
        let j = i + 1;
        while (toks[j] && isWord(toks[j]) && (toks[j].low === 'not' || toks[j].low === "n't")) j++;
        const n = toks[j];
        t.tag = n && isWord(n) && (lemmatize(n.low).infl === 'past' || IRREGULAR_PARTICIPLE.has(n.low)) ? 'AUX' : 'V';
        return;
      }
      if (DO.has(low)) {
        const n = next;
        t.tag = n && isWord(n) && (n.low === "n't" || n.low === 'not' || PRONOUNS.has(n.low) || ARTICLES.has(n.low) || POSS_DET.has(n.low) || looksVerbal(n)) ? 'AUX' : 'V';
        return;
      }
      if (PARTICLE_ADV.has(low) && !(next && looksNominal(next))) { t.tag = 'ADV'; return; }
      if (PREPS.has(low)) { t.tag = 'PREP'; return; }
      if (CONJS.has(low)) { t.tag = 'CONJ'; return; }
      if (SUBS.has(low)) { t.tag = WH.has(low) && !prev ? 'PRON' : 'SUB'; return; }
      if (PRONOUNS.has(low)) { t.tag = 'PRON'; return; }
      if (DEMONSTRATIVE.has(low)) { t.tag = 'DEM'; return; }

      const bare = low.replace(/\.$/, '');
      const { lemma, infl } = lemmatize(bare);
      t.lemma = lemma;
      t.infl = infl;
      const list = idxGet(lemma);
      const commonNoun = list && prev && prev.tag === 'DET' && list.some((e) => e.pos === 'n');
      if (cap && !t.initial && !commonNoun && !(list && list.some((e) => e.pos === 't'))) { t.tag = 'PROPN'; return; }
      if (list) {
        let wanted;
        const pt = prev && prev.tag;
        if (list.some((e) => e.pos === 't') && cap) wanted = ['t'];
        else if (['DET', 'POSS', 'DEM', 'ADJ', 'NUM', 'PREP'].includes(pt) && infl !== 'past') wanted = ['n', 'a', 'v'];
        else if (pt === 'V' || (pt === 'AUX' && BE.has(prev.low))) wanted = ['a', 'n', 'v'];
        else if (['PRON', 'AUX', 'NEG', 'INF', 'N', 'PROPN'].includes(pt)) wanted = ['v', 'a', 'n'];
        else if (infl === 'past' || infl === 'ing') wanted = ['v', 'a', 'n'];
        else wanted = ['n', 'v', 'a'];
        const e = lookup(lemma, wanted);
        t.entry = e;
        t.tag = POS_TAG[e.pos] || 'N';
        if (infl === 'ly' && (t.tag === 'ADJ')) t.tag = 'ADV';
        return;
      }
      if (cap && t.initial && !/(ing|ed|ly)$/.test(low)) { t.tag = 'PROPN'; return; }
      if (low.endsWith('ly')) t.tag = 'ADV';
      else if (prev && (['NEG', 'INF'].includes(prev.tag) || (prev.tag === 'AUX' && (MODALS.has(prev.low) || DO.has(prev.low))) || (prev.tag === 'PRON' && SUBJECT_PRON.has(prev.low)))) t.tag = 'V';
      else if (/(ing|ed)$/.test(low)) t.tag = prev && ['AUX', 'PRON', 'N', 'PROPN', 'NEG'].includes(prev.tag) ? 'V' : 'ADJ';
      else t.tag = 'N';
    });
    // lowercase a sentence-initial word that is not a name, so it can move
    for (const t of toks) {
      if (t.type === 'w' && t.initial && !['PROPN', 'TITLE'].includes(t.tag) && t.low !== 'i' && /^[A-Z]([a-z']|$)/.test(t.text)) {
        t.text = t.text[0].toLowerCase() + t.text.slice(1);
      }
      if (t.type === 'w' && !t.entry && t.tag !== 'PROPN' && !t.contr) {
        const key = t.key || t.lemma || lemmatize(t.low.replace(/\.$/, '')).lemma;
        const wanted = { PRON: ['p', 'r'], POSS: ['d'], DEM: ['d', 'q'], NEG: ['q', 'r'], SUB: ['s', 'r', 'p'], CONJ: ['c'], PREP: ['x'], ADV: ['r'], NUM: ['m'], V: ['v'], TITLE: ['t'] }[t.tag];
        if (t.tag === 'AUX' || t.tag === 'DET' || t.tag === 'INF') continue;
        const e = lookup(key, wanted);
        if (e && (!wanted || wanted.includes(e.pos))) t.entry = e;
      }
      if (t.type === 'w' && t.contr && t.tag === 'NEG') t.entry = lookup('not', ['q']);
    }
    return toks;
  }

  // ---------------- grammar profiles ----------------
  // A particle is a little grammar word taken from the grammar language.
  function particle(lang, text, reading, def, romaji) {
    return { lang, text, reading: reading || '', def, romaji };
  }
  const GRAMMARS = {
    en: { label: { en: 'English', zh: '英文' }, order: 'SVO', adj: 'pre', adp: 'pre', articles: true, gen: 'keep',
      note: { en: 'Unchanged English word order.', zh: '保留英文語序。' } },
    zh: { label: { en: 'Mandarin', zh: '中文' }, order: 'SVO', adj: 'pre', adp: 'pre', articles: false, gen: 'pre',
      measure: particle('zh', '一個/一个', 'yí ge', { en: 'a, one', zh: '一個' }),
      genP: particle('zh', '的', 'de', { en: "'s, of", zh: '的' }),
      past: particle('zh', '了', 'le', { en: '(done)', zh: '了' }),
      qEnd: particle('zh', '嗎/吗', 'ma', { en: '(question)', zh: '嗎' }), qSkipWh: true, dropDo: true, ppPreVerb: true,
      note: { en: 'No articles · 一個 for “a” · X 的 Y · place phrases before the verb · 了 for the past · 嗎 questions.',
        zh: '沒有冠詞 · 用「一個」· X 的 Y · 地點片語放在動詞前 · 過去式加「了」· 是非問句加「嗎」。' } },
    ja: { label: { en: 'Japanese', zh: '日文' }, order: 'SOV', adj: 'pre', adp: 'post', articles: false, gen: 'pre',
      genP: particle('ja', 'の', 'の', { en: "'s, of", zh: '的' }, 'no'),
      topic: particle('ja', 'は', 'は', { en: '(topic)', zh: '（主題）' }, 'wa'),
      obj: particle('ja', 'を', 'を', { en: '(object)', zh: '（受詞）' }, 'o'),
      qEnd: particle('ja', 'か', 'か', { en: '(question)', zh: '嗎' }, 'ka'), dropDo: true, vg: 'aux-last',
      note: { en: 'Verb last · は after the subject, を after the object · “in the house” → “house in” · X の Y · か questions.',
        zh: '動詞放最後 · 主詞後加「は」、受詞後加「を」· 介詞後置 · X の Y · 問句加「か」。' } },
    ko: { label: { en: 'Korean', zh: '韓文' }, order: 'SOV', adj: 'pre', adp: 'post', articles: false, gen: 'pre',
      genP: particle('ko', '의', '', { en: "'s, of", zh: '的' }),
      topic: particle('ko', '는', '', { en: '(topic)', zh: '（主題）' }),
      obj: particle('ko', '를', '', { en: '(object)', zh: '（受詞）' }), dropDo: true, vg: 'neg-first',
      note: { en: 'Verb last · 는 after the subject, 를 after the object · postpositions · X 의 Y.',
        zh: '動詞放最後 · 主詞後加「는」、受詞後加「를」· 介詞後置 · X 의 Y。' } },
    hi: { label: { en: 'Hindi', zh: '印地文' }, order: 'SOV', adj: 'pre', adp: 'post', articles: false, gen: 'pre',
      genP: particle('hi', 'का', 'kā', { en: "'s, of", zh: '的' }),
      qStart: particle('hi', 'क्या', 'kyā', { en: '(question)', zh: '（問句）' }), qSkipWh: true, dropDo: true, vg: 'neg-first',
      note: { en: 'Verb last · postpositions · X का Y · क्या starts yes/no questions.',
        zh: '動詞放最後 · 介詞後置 · X का Y · 是非問句以「क्या」開頭。' } },
    es: { label: { en: 'Spanish', zh: '西班牙文' }, order: 'SVO', adj: 'post', adp: 'pre', articles: true, gen: 'post',
      genP: particle('es', 'de', '', { en: 'of', zh: '的' }), clitic: true,
      note: { en: 'Adjectives after the noun · “the Y de X” instead of “X’s Y” · object pronouns before the verb.',
        zh: '形容詞放在名詞後 · 用「Y de X」代替「X 的 Y」· 受詞代名詞放在動詞前。' } },
    fr: { label: { en: 'French', zh: '法文' }, order: 'SVO', adj: 'post', adp: 'pre', articles: true, gen: 'post',
      genP: particle('fr', 'de', '', { en: 'of', zh: '的' }), clitic: true,
      note: { en: 'Adjectives after the noun · “the Y de X” · object pronouns before the verb.',
        zh: '形容詞放在名詞後 · 用「Y de X」· 受詞代名詞放在動詞前。' } },
    pt: { label: { en: 'Portuguese', zh: '葡萄牙文' }, order: 'SVO', adj: 'post', adp: 'pre', articles: true, gen: 'post',
      genP: particle('pt', 'de', '', { en: 'of', zh: '的' }), clitic: true,
      note: { en: 'Adjectives after the noun · “the Y de X” · object pronouns before the verb.',
        zh: '形容詞放在名詞後 · 用「Y de X」· 受詞代名詞放在動詞前。' } },
    de: { label: { en: 'German', zh: '德文' }, order: 'V2', adj: 'pre', adp: 'pre', articles: true, gen: 'keep',
      note: { en: 'Verb second · main verb to the end after a helper verb · verb last in “that/when/because” clauses.',
        zh: '動詞放第二位 · 有助動詞時主要動詞移到句尾 · 子句中動詞放最後。' } },
    ru: { label: { en: 'Russian', zh: '俄文' }, order: 'SVO', adj: 'pre', adp: 'pre', articles: false, gen: 'post', copulaDrop: true,
      note: { en: 'No articles · no “is/are” · “the Y X” for possession.', zh: '沒有冠詞 · 省略現在式的 be 動詞 · 所有格放在後面。' } },
    ar: { label: { en: 'Arabic', zh: '阿拉伯文' }, order: 'VSO', adj: 'post', adp: 'pre', articles: true, gen: 'post', copulaDrop: true,
      qStart: particle('ar', 'هل', 'hal', { en: '(question)', zh: '（問句）' }), qSkipWh: true, dropDo: true,
      note: { en: 'Verb first · adjectives after the noun · no “is/are” · “the Y X” for possession · هل starts yes/no questions.',
        zh: '動詞放最前 · 形容詞放在名詞後 · 省略現在式的 be 動詞 · 所有格放在後面 · 是非問句以「هل」開頭。' } }
  };
  const GRAMMAR_ORDER = ['en', 'zh', 'ja', 'ko', 'hi', 'es', 'fr', 'pt', 'de', 'ru', 'ar'];
  for (const code of Object.keys(GRAMMARS)) GRAMMARS[code].code = code;
  GRAMMARS.zh.vg = 'neg-before';
  GRAMMARS.ja.past = particle('ja', 'た', 'た', { en: '(past)', zh: '（過去）' }, 'ta');
  Object.assign(GRAMMARS.es, { dropDo: true, qOpen: true, vg: 'neg-before' });

  function particleToken(p) { return { type: 'w', tag: 'PART', particle: p, text: p.text }; }

  // ---------------- chunking ----------------
  const NP_TAGS = new Set(['DET', 'POSS', 'DEM', 'NUM', 'ADJ', 'N', 'PROPN', 'TITLE']);
  const NP_PREFIX = new Set(['DET', 'POSS', 'DEM', 'NUM', 'TITLE']);

  function chunk(toks) {
    const out = [];
    let i = 0;
    const readNP = () => {
      const start = i;
      if (toks[i].tag === 'PRON') { i++; }
      else {
        while (i < toks.length && (NP_TAGS.has(toks[i].tag) || (toks[i].tag === 'ADV' && toks[i + 1] && toks[i + 1].tag === 'ADJ' && i > start))) i++;
      }
      const np = { type: 'NP', toks: toks.slice(start, i) };
      if (toks[i] && toks[i].tag === 'POSSM') { np.marker = toks[i]; i++; }
      return np;
    };
    while (i < toks.length) {
      const t = toks[i];
      if (NP_TAGS.has(t.tag) || t.tag === 'PRON') { out.push(readNP()); continue; }
      if (t.tag === 'PREP') {
        i++;
        const pp = { type: 'PP', prep: [t], np: null };
        if (toks[i] && (NP_TAGS.has(toks[i].tag) || toks[i].tag === 'PRON')) pp.np = readNP();
        out.push(pp);
        continue;
      }
      if (['AUX', 'NEG', 'V', 'INF'].includes(t.tag)) {
        const start = i;
        let sawMain = false;
        while (i < toks.length) {
          const x = toks[i];
          if (x.tag === 'V') { if (sawMain) break; sawMain = true; i++; continue; }
          if (sawMain) break;
          if (['AUX', 'NEG', 'INF'].includes(x.tag)) { i++; continue; }
          if (x.tag === 'ADV' && toks[i + 1] && ['V', 'AUX', 'NEG'].includes(toks[i + 1].tag)) { i++; continue; }
          break;
        }
        out.push({ type: 'VG', toks: toks.slice(start, i), inf: t.tag === 'INF' });
        continue;
      }
      out.push({ type: t.tag, toks: [t] });
      i++;
    }
    return out;
  }

  function flatten(chunks) {
    const out = [];
    for (const c of chunks) {
      if (c.type === 'PP') { out.push(...(c.postposition ? [] : c.prep)); if (c.np) out.push(...npToks(c.np)); if (c.postposition) out.push(...c.prep); }
      else if (c.type === 'NP') out.push(...npToks(c));
      else out.push(...c.toks);
    }
    return out;
  }
  function npToks(np) { return np.marker ? np.toks.concat([np.marker]) : np.toks; }

  // ---------------- reordering ----------------
  function reorderNP(np, g) {
    let toks = np.toks;
    if (!g.articles) {
      toks = toks.flatMap((t) => {
        if (t.tag !== 'DET') return [t];
        if (g.measure && (t.low === 'a' || t.low === 'an')) return [particleToken(g.measure)];
        return [];
      });
    }
    if (g.adj === 'post') {
      const pre = toks.filter((t) => NP_PREFIX.has(t.tag) || t.tag === 'PART');
      const nouns = toks.filter((t) => t.tag === 'N' || t.tag === 'PROPN');
      const adjs = toks.filter((t) => t.tag === 'ADJ' || t.tag === 'ADV');
      if (nouns.length && adjs.length) toks = pre.concat(nouns, adjs);
    }
    np.toks = toks;
  }

  function applyGenitive(chunks, g) {
    if (g.gen === 'keep') return chunks;
    const glue = () => (g.genP ? [particleToken(g.genP)] : []);
    const own = (owner, owned) => (g.gen === 'pre' ? owner.concat(glue(), owned) : owned.concat(glue(), owner));
    // "with X's Y": the owner sits inside a prepositional phrase
    const merged = [];
    for (let i = 0; i < chunks.length; i++) {
      const c = chunks[i];
      const next = chunks[i + 1];
      if (c.type === 'PP' && c.np && c.np.marker && next && next.type === 'NP') {
        c.np = { type: 'NP', toks: own(c.np.toks, next.toks), marker: next.marker };
        i++;
      }
      merged.push(c);
    }
    chunks = merged;
    const out = [];
    for (let i = 0; i < chunks.length; i++) {
      const c = chunks[i];
      const next = chunks[i + 1];
      // X's Y
      if (c.type === 'NP' && c.marker && next && next.type === 'NP') {
        const owner = { type: 'NP', toks: c.toks };
        const owned = next;
        const glue = g.genP ? [particleToken(g.genP)] : [];
        if (g.gen === 'pre') out.push({ type: 'NP', toks: owner.toks.concat(glue, owned.toks), marker: owned.marker });
        else out.push({ type: 'NP', toks: owned.toks.concat(glue, owner.toks), marker: owned.marker });
        i++;
        continue;
      }
      // Y of X  ->  X の Y
      if (g.gen === 'pre' && c.type === 'NP' && !c.marker && next && next.type === 'PP' && next.prep[0].low === 'of' && next.np) {
        out.push({ type: 'NP', toks: next.np.toks.concat([particleToken(g.genP)], c.toks), marker: next.np.marker });
        i++;
        continue;
      }
      out.push(c);
    }
    return out;
  }

  function reorderVG(vg, style) {
    if (!style || vg.inf) return;
    const adv = vg.toks.filter((t) => t.tag === 'ADV');
    const main = vg.toks.filter((t) => t.tag === 'V');
    const aux = vg.toks.filter((t) => t.tag === 'AUX');
    const neg = vg.toks.filter((t) => t.tag === 'NEG');
    if (!main.length && !neg.length) return;
    if (style === 'neg-before') vg.toks = neg.concat(adv, aux, main);
    else vg.toks = style === 'neg-first' ? adv.concat(neg, main, aux) : adv.concat(main, aux, neg);
  }

  function transformSegment(chunks, g, opts) {
    if (!chunks.length) return chunks;
    // remember subject pronouns before anything moves
    chunks.forEach((c, i) => {
      const n = chunks[i + 1];
      if (c.type === 'NP' && c.toks.length === 1 && c.toks[0].tag === 'PRON' && n && n.type === 'VG') c.toks[0].subj = true;
    });
    chunks.forEach((c) => {
      if (c.type === 'NP') reorderNP(c, g);
      if (c.type === 'PP' && c.np) reorderNP(c.np, g);
    });
    chunks = applyGenitive(chunks, g);
    if (g.adp === 'post') chunks.forEach((c) => { if (c.type === 'PP' && c.np) c.postposition = true; });

    // drop present-tense "is / are"
    if (g.copulaDrop) {
      chunks = chunks.filter((c, i) => {
        if (c.type !== 'VG' || c.inf) return true;
        const onlyBe = c.toks.every((t) => (t.tag === 'AUX' && set('is am are').has(t.low)) || (t.contr && set("'s 'm 're").has(t.low) && t.tag === 'AUX') || t.tag === 'NEG');
        const next = chunks[i + 1];
        if (onlyBe && next && (next.type === 'NP' || next.type === 'PP' || next.type === 'ADJ')) {
          c.toks = c.toks.filter((t) => t.tag === 'NEG');
          return c.toks.length > 0;
        }
        return true;
      });
    }

    // past tense marker (了)
    if (g.past) {
      chunks.forEach((c) => {
        if (c.type !== 'VG' || c.inf || c.toks.some((t) => t.tag === 'AUX')) return;
        const vi = c.toks.findIndex((t) => t.tag === 'V' && t.infl === 'past');
        if (vi >= 0) c.toks.splice(vi + 1, 0, particleToken(g.past));
      });
    }

    const vgIndex = () => {
      let idx = chunks.findIndex((c) => c.type === 'VG' && !c.inf);
      return idx >= 0 ? idx : chunks.findIndex((c) => c.type === 'VG');
    };
    const lead = chunks[0] && (chunks[0].type === 'SUB' || chunks[0].type === 'CONJ') ? 1 : 0;

    // object pronouns before the verb (Romance)
    if (g.clitic) {
      for (let i = 0; i < chunks.length - 1; i++) {
        const c = chunks[i];
        const n = chunks[i + 1];
        const p = n.toks && n.toks[0];
        const ok = n.type === 'NP' && n.toks.length === 1 && p.tag === 'PRON' &&
          ((OBJECT_PRON.has(p.low) && p.low !== 'it') || (opts.words && CLITIC_EXTRA.has(p.low)));
        if (c.type === 'VG' && ok) {
          p.clitic = true;
          chunks.splice(i, 2, n, c);
          i++;
        }
      }
    }

    // place phrases go before the verb (Mandarin)
    if (g.ppPreVerb) {
      const v = vgIndex();
      if (v >= 0) {
        const after = chunks.slice(v + 1);
        const moving = after.filter((c) => c.type === 'PP' && c.np && PREVERB_PREPS.has(c.prep[0].low));
        if (moving.length) {
          const rest = after.filter((c) => !moving.includes(c));
          chunks = chunks.slice(0, v).concat(moving, [chunks[v]], rest);
        }
      }
    }

    if (g.order === 'SOV') {
      const v = vgIndex();
      if (v >= 0) {
        const vg = chunks[v];
        reorderVG(vg, g.vg);
        let subj = v - 1 >= lead && chunks[v - 1].type === 'NP' ? chunks[v - 1] : null;
        let o = v + 1;
        if (!subj && chunks[o] && chunks[o].type === 'NP') subj = chunks[o++]; // "says the doorkeeper"
        const obj = chunks[o] && chunks[o].type === 'NP' ? chunks[o] : null;
        if (g.topic && subj) subj.toks = subj.toks.concat([particleToken(g.topic)]);
        if (g.obj && obj && !vg.toks.some((t) => BE.has(t.low))) obj.toks = obj.toks.concat([particleToken(g.obj)]);
        chunks.splice(v, 1);
        chunks.push(vg);
      }
    } else if (g.order === 'VSO') {
      const v = vgIndex();
      if (v > lead && chunks[v - 1].type === 'NP') {
        const vg = chunks[v];
        chunks.splice(v, 1);
        chunks.splice(v - 1, 0, vg);
      }
    } else if (g.order === 'V2') {
      const v = vgIndex();
      if (v >= 0) {
        const vg = chunks[v];
        if (lead && chunks[0].type === 'SUB') {
          chunks.splice(v, 1);
          chunks.push(vg);
        } else {
          const hasAux = vg.toks.some((t) => t.tag === 'AUX');
          const mainIdx = vg.toks.findIndex((t) => t.tag === 'V');
          if (hasAux && mainIdx > 0 && v < chunks.length - 1) {
            const main = vg.toks.slice(mainIdx);
            vg.toks = vg.toks.slice(0, mainIdx);
            chunks.push({ type: 'VG', toks: main, inf: true });
          }
          if (v === lead + 2 && ['ADV', 'PP'].includes(chunks[lead].type) && chunks[lead + 1].type === 'NP') {
            const subj = chunks[lead + 1];
            chunks.splice(lead + 1, 2, vg, subj);
          }
        }
      }
    }
    if (g.order !== 'SOV' && g.vg) chunks.forEach((c) => { if (c.type === 'VG') reorderVG(c, g.vg); });
    // "lo no puede" → "no lo puede"
    if (g.clitic) {
      chunks.forEach((c, i) => {
        const v = chunks[i + 1];
        if (c.type !== 'NP' || !c.toks[0] || !c.toks[0].clitic || !v || v.type !== 'VG') return;
        const neg = v.toks.filter((t) => t.tag === 'NEG');
        if (!neg.length || v.toks[0].tag !== 'NEG') return;
        v.toks = v.toks.filter((t) => t.tag !== 'NEG');
        c.toks = neg.concat(c.toks);
      });
    }
    if (opts.words) chunks = applyWords(chunks, g.code);
    return chunks;
  }

  // ---------------- grammar words ----------------
  const FUNCTION_TAGS = new Set(['DET', 'POSS', 'DEM', 'PRON', 'PREP', 'AUX', 'NEG', 'CONJ', 'SUB', 'INF', 'POSSM']);
  const CLITIC_EXTRA = set('it you myself yourself himself herself itself themselves');

  function vgInfo(c, next) {
    const toks = c.toks;
    const be = toks.find((t) => t.tag === 'AUX' && (BE.has(t.low) || (t.contr && set('is am are').has(t.full))));
    const main = toks.find((t) => t.tag === 'V');
    return {
      ing: !!(be && main && main.infl === 'ing'),
      passive: !!(be && main && (main.infl === 'past' || IRREGULAR_PARTICIPLE.has(main.low))),
      copula: !main,
      past: !!(main && main.infl === 'past') || toks.some((t) => set('was were did had could').has(t.low)),
      did: toks.some((t) => t.low === 'did'),
      would: toks.some((t) => t.low === 'would'),
      adjNext: !!(next && next.type === 'NP' && next.toks.length && next.toks.every((t) => t.tag === 'ADJ' || t.tag === 'ADV'))
    };
  }

  function gramToken(word, orig) { return { type: 'w', tag: 'PART', gram: word, text: word.text, origLow: orig, sp: true }; }

  function resolveWord(table, t, ctx) {
    const key = t.key || (t.contr ? String(t.full || t.low).toLowerCase() : t.low.replace(/\.$/, ''));
    if (!Object.prototype.hasOwnProperty.call(table, key)) return undefined;
    const spec = table[key];
    return typeof spec === 'function' ? spec(Object.assign({ tok: t, tag: t.tag }, ctx)) : spec;
  }

  // Swap the small grammar words for the grammar language's own.
  function applyWords(chunks, code) {
    const table = window.GRAMMAR_WORDS && window.GRAMMAR_WORDS[code];
    if (!table) return chunks;
    chunks.forEach((c, i) => {
      const base = { prevChunk: chunks[i - 1], nextChunk: chunks[i + 1] };
      const swap = (t, extra) => {
        if (!t || t.particle || !FUNCTION_TAGS.has(t.tag)) return null;
        const spec = resolveWord(table, t, Object.assign({}, base, extra));
        if (spec === undefined) return null;
        t.origLow = t.contr ? t.full || t.low : t.low;
        if (spec === null) { t.drop = true; return null; }
        if (spec.final) { t.gram = spec.word; t.final = true; return null; }
        if (spec.pre || spec.post) {
          if (spec.pre) t.gram = spec.pre; else t.drop = true;
          return spec.post ? { post: spec.post } : null;
        }
        t.gram = spec;
        return null;
      };
      if (c.type === 'NP') {
        c.toks.forEach((t) => swap(t, { np: c.toks }));
        swap(c.marker, {});
      } else if (c.type === 'PP') {
        const r = swap(c.prep[0], { np: c.np && c.np.toks });
        c.prep.slice(1).forEach((t) => swap(t, {}));
        if (r && r.post && !c.np) { c.prep[0].gram = r.post; c.prep[0].drop = false; }
        if (c.np) c.np.toks.forEach((t) => { if (t.tag === 'PRON') t.inPP = true; });
        if (c.np) {
          c.np.toks.forEach((t) => swap(t, { np: c.np.toks }));
          swap(c.np.marker, {});
          if (r && r.post) c.np.toks = c.np.toks.concat([gramToken(r.post, c.prep[0].low)]);
        }
      } else if (c.type === 'VG') {
        const vg = vgInfo(c, chunks[i + 1]);
        c.toks.forEach((t) => swap(t, { vg }));
      } else {
        c.toks.forEach((t) => {
          const r = swap(t, {});
          if (!r || !r.post) return;
          if (t.tag === 'SUB' || t.tag === 'CONJ') { const e = gramToken(r.post, t.low); e.final = true; c.toks = c.toks.concat([e]); }
          else { t.gram = r.post; t.drop = false; }
        });
      }
    });
    return chunks;
  }

  // Before reordering: which words sit in a question, and which "since / until / after" start a clause.
  const CLAUSE_PREP_WORDS = set('since until after');
  const NP_INNER = new Set(['DET', 'POSS', 'DEM', 'ADJ', 'NUM', 'N', 'PROPN']);
  function markForWords(sent) {
    for (let q = 0; q < sent.length; q++) {
      if (!(sent[q].type === 'p' && sent[q].text === '?')) continue;
      for (let s = q - 1; s >= 0; s--) {
        const t = sent[s];
        if (t.type === 'br' || (t.type === 'p' && (OPENING.has(t.text) || SENTENCE_END.has(t.text) || t.text === ':' || t.text === ';'))) break;
        t.inQ = true;
      }
    }
    // "there were (no) prisons": the be-word means "exist"; "there" goes, and "no" folds into the verb
    sent.forEach((t, i) => {
      const b = sent[i + 1];
      if (t.low !== 'there' || !b || !(BE.has(b.low) || (b.contr && BE.has(b.full)))) return;
      t.drop = true;
      b.exist = true;
      const n = sent[i + 2];
      if (n && (n.low === 'no' || n.low === 'not')) { b.existNeg = true; n.existNo = true; if (n.low === 'not') n.drop = true; }
    });
    sent.forEach((t, i) => {
      if (t.tag !== 'PREP' || !CLAUSE_PREP_WORDS.has(t.low)) return;
      let j = i + 1;
      if (sent[j] && sent[j].tag === 'PRON') j++;
      else while (sent[j] && (NP_INNER.has(sent[j].tag) || (sent[j].tag === 'PREP' && sent[j + 1] && NP_INNER.has(sent[j + 1].tag)))) j++;
      if (j > i + 1 && sent[j] && (sent[j].tag === 'V' || sent[j].tag === 'AUX')) t.tag = 'SUB';
    });
  }

  // Japanese: verb + ない → one word (できない, じゃない, られない)
  const JA_DROP_AFTER = { 'だろう': 'だ', 'かもしれない': 'だ' };
  const JA_NEG = { 'できる': ['できない', 'dekinai'], 'だ': ['じゃない', 'janai'], 'だった': ['じゃなかった', 'janakatta'],
    'られる': ['られない', 'rarenai'], 'ている': ['ていない', 'teinai'], 'かもしれない': ['ないかもしれない', 'nai kamoshirenai'] };
  function joinJapanese(toks) {
    const out = [];
    for (let i = 0; i < toks.length; i++) {
      const t = toks[i];
      const n = toks[i + 1];
      if (t.gram && n && n.gram && JA_DROP_AFTER[t.gram.text] === n.gram.text) { out.push(t); i++; continue; }
      if (t.gram && n && n.gram && n.gram.text === 'ない' && JA_NEG[t.gram.text]) {
        const [text, romaji] = JA_NEG[t.gram.text];
        t.gram = Object.assign({}, t.gram, { text, reading: text, romaji });
        t.origLow = t.origLow + ' ' + n.origLow;
        out.push(t);
        i++;
        continue;
      }
      out.push(t);
    }
    return out;
  }

  // Spanish: a + el = al, de + el = del (also "antes de el" → "antes del")
  function contractSpanish(toks) {
    const out = [];
    for (let i = 0; i < toks.length; i++) {
      const t = toks[i];
      const n = toks[i + 1];
      const m = t.gram && n && n.gram && n.gram.text === 'el' && /^(.*?)(?:^|\s)(a|de)$/i.exec(t.gram.text);
      if (m) {
        const pre = t.gram.text.slice(0, t.gram.text.length - m[2].length);
        t.gram = Object.assign({}, t.gram, { text: pre + (m[2].toLowerCase() === 'a' ? 'al' : 'del') });
        t.origLow = t.origLow + ' ' + n.origLow;
        out.push(t);
        i++;
        continue;
      }
      out.push(t);
    }
    return out;
  }

  // "and" between two noun phrases (和 / と) rather than between clauses (然後 / そして)
  const NOUNY = new Set(['N', 'PROPN', 'PRON']);
  const NP_START = new Set(['N', 'PROPN', 'PRON', 'DET', 'POSS', 'DEM', 'ADJ', 'NUM']);
  function joinsNouns(seg, toks, i) {
    const prev = seg[seg.length - 1];
    if (!prev || !NOUNY.has(prev.tag) || !toks[i + 1] || !NP_START.has(toks[i + 1].tag)) return false;
    let j = i + 1;
    while (toks[j] && NP_START.has(toks[j].tag)) j++;
    return !(toks[j] && (toks[j].tag === 'V' || toks[j].tag === 'AUX' || toks[j].tag === 'NEG'));
  }

  function segmentAndTransform(toks, g, opts) {
    // split at punctuation, then before conjunctions and subordinators
    const out = [];
    let seg = [];
    const flush = () => {
      if (!seg.length) return;
      const flat = flatten(transformSegment(chunk(seg), g, opts)).filter((t) => !t.drop);
      // clause words that close the clause (Japanese から, 時; Mandarin 的時候) go last
      out.push(...flat.filter((t) => !t.final), ...flat.filter((t) => t.final));
      seg = [];
    };
    for (let i = 0; i < toks.length; i++) {
      const t = toks[i];
      if (t.tag === 'P' || t.tag === 'BR') { flush(); out.push(t); continue; }
      if (t.tag === 'CONJ' && t.low === 'and') t.joinsNouns = joinsNouns(seg, toks, i);
      if ((t.tag === 'CONJ' || t.tag === 'SUB') && seg.length) flush();
      seg.push(t);
    }
    flush();
    return out;
  }

  function applyQuestions(toks, g) {
    if (!g.qEnd && !g.qStart && !g.dropDo && !g.qOpen) return toks;
    const out = toks.slice();
    for (let q = 0; q < out.length; q++) {
      if (!(out[q].type === 'p' && out[q].text === '?')) continue;
      let s = q - 1;
      while (s >= 0 && !(out[s].type === 'p' && (OPENING.has(out[s].text) || SENTENCE_END.has(out[s].text) || out[s].text === ':' || out[s].text === ';')) && out[s].type !== 'br') s--;
      s++;
      const words = out.slice(s, q).filter((t) => t.type === 'w');
      if (!words.length) continue;
      const hasWh = words.some((t) => WH.has(t.low));
      if (g.dropDo) {
        const k = words.findIndex((t, j) => j < 2 && t.tag === 'AUX' && DO.has(t.low) && words[j + 1] && ['PRON', 'DET', 'PROPN', 'POSS', 'N'].includes(words[j + 1].tag));
        if (k >= 0) { out.splice(out.indexOf(words[k]), 1); q--; }
      }
      if (hasWh && g.qSkipWh) continue;
      if (g.qOpen) { out.splice(s, 0, { type: 'p', text: '¿', sp: true }); q++; }
      if (g.qEnd) { out.splice(q, 0, particleToken(g.qEnd)); q++; }
      else if (g.qStart) { out.splice(s, 0, particleToken(g.qStart)); q++; }
    }
    return out;
  }

  // ---------------- sentences ----------------
  function splitSentences(toks) {
    const out = [];
    let cur = [];
    for (let i = 0; i < toks.length; i++) {
      const t = toks[i];
      cur.push(t);
      const endsHere = (t.type === 'p' && SENTENCE_END.has(t.text)) || t.type === 'br';
      if (endsHere) {
        while (toks[i + 1] && toks[i + 1].type === 'p' && CLOSING.has(toks[i + 1].text) && !SENTENCE_END.has(toks[i + 1].text)) cur.push(toks[++i]);
        out.push(cur);
        cur = [];
      }
    }
    if (cur.length) out.push(cur);
    return out;
  }

  // ---------------- choosing languages ----------------
  function hash(s) {
    let h = 5381;
    for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
    return h;
  }

  // A word goes to the language where it best fits your level: basic words to the languages you are
  // learning, hard words to the ones you read well. Weight by how far your level is above the word's.
  const FIT_WEIGHT = [12, 6, 3, 2, 1];
  function chooseLang(entry, levels) {
    const cands = [];
    for (const L of ORDER) {
      const form = entry.forms[L];
      const lv = levels[L] || 0;
      if (!form || !lv) continue;
      const need = form.famous ? 1 : entry.lvl;
      if (lv >= need) cands.push([L, FIT_WEIGHT[Math.min(lv - need, FIT_WEIGHT.length - 1)]]);
    }
    if (!cands.length) return null;
    const total = cands.reduce((s, c) => s + c[1], 0);
    let pick = hash(entry.id) % total;
    for (const [L, w] of cands) { if (pick < w) return L; pick -= w; }
    return cands[0][0];
  }

  // ---------------- rendering ----------------
  function esc(s) {
    return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  }

  // Returns { text, reading } for a form in a language, following the script settings.
  function display(lang, form, scripts) {
    if (lang === 'zh') {
      const text = scripts.zhChars === 'simp' ? form.simp : form.trad;
      let reading = '';
      if (scripts.zh === 'pinyin') reading = form.pinyin.replace(/\s+/g, '');
      else if (scripts.zh === 'zhuyin') reading = R.pinyinToZhuyin(form.pinyin);
      return { text, reading };
    }
    if (lang === 'ja') {
      let reading = '';
      const kana = form.kana || '';
      if (scripts.ja === 'kana' && kana && kana !== form.text) reading = kana;
      else if (scripts.ja === 'romaji') reading = form.romaji || R.kanaToRomaji(kana || form.text);
      return { text: form.text, reading };
    }
    if (lang === 'ko') return { text: form.text, reading: scripts.ko === 'rom' ? R.hangulToLatin(form.text) : '' };
    if (lang === 'ru') return { text: form.text, reading: scripts.ru === 'rom' ? R.cyrillicToLatin(form.text) : '' };
    if (lang === 'hi' || lang === 'ar') return { text: form.text, reading: scripts[lang] === 'rom' ? form.translit : '' };
    return { text: form.text, reading: '' };
  }

  function particleForm(p) {
    if (p.lang === 'zh') {
      const [trad, simp] = p.text.split('/');
      return { trad, simp: simp || trad, pinyin: p.reading };
    }
    if (p.lang === 'ja') return { text: p.text, kana: p.reading, romaji: p.romaji };
    return { text: p.text, translit: p.reading };
  }

  function defFor(entry, page) {
    if (page === 'zh') return entry.forms.zh ? entry.forms.zh.trad : entry.id;
    return entry.id;
  }

  function langOf(t, s) {
    if (t.particle) return t.particle.lang;
    if (t.gram) return t.gram.lang;
    return t.entry ? chooseLang(t.entry, s.levels) : null;
  }

  function renderWord(t, s, stats, lang, cap) {
    let form;
    let def;
    const grammarWord = !!(t.particle || t.gram);
    if (t.particle) {
      form = particleForm(t.particle);
      def = t.particle.def[s.page] || t.particle.def.en;
      stats.particles++;
    } else if (t.gram) {
      form = particleForm(t.gram);
      def = t.origLow;
      stats.particles++;
    } else if (lang) {
      form = t.entry.forms[lang];
      def = defFor(t.entry, s.page);
      stats.foreign++;
      stats.byLang[lang] = (stats.byLang[lang] || 0) + 1;
    }
    stats.words++;
    if (!lang) {
      if (t.contr) return esc(t.attached ? t.text : t.full || t.text);
      return esc(t.text);
    }
    const d = display(lang, form, s.scripts);
    if (cap && LATIN.has(lang)) d.text = d.text[0].toUpperCase() + d.text.slice(1);
    const word = d.reading ? `<ruby>${esc(d.text)}<rt>${esc(d.reading)}</rt></ruby>` : esc(d.text);
    const showDef = s.defs !== 'off' && !(s.page === 'zh' && lang === 'zh') && def;
    const dir = lang === 'ar' ? ' dir="rtl"' : '';
    if (showDef && s.defs === 'under') {
      return `<span class="w${grammarWord ? ' g' : ''} l-${lang} under"${dir}><span class="t">${word}</span><span class="d">${esc(def)}</span></span>`;
    }
    const attr = showDef ? ` data-def="${esc(def)}" tabindex="0"` : '';
    return `<span class="w${grammarWord ? ' g' : ''} l-${lang}"${dir}${attr}>${word}</span>`;
  }

  function renderTokens(toks, s, stats) {
    let html = '';
    let prev = null;
    let prevForeign = false;
    let capNext = true;
    for (const t of toks) {
      const lang = t.type === 'w' ? langOf(t, s) : null;
      if (t.type === 'br') { html += '<br>'; prev = t; capNext = true; continue; }
      let space = false;
      if (prev && prev.type !== 'br') {
        if (t.type === 'p') {
          if (CLOSING.has(t.text)) space = false;
          else if (OPENING.has(t.text)) space = !(prev.type === 'p' && OPENING.has(prev.text));
          else space = !!t.sp;
        } else {
          t.attached = t.contr && !lang && prev.id === t.host && prev.type === 'w' && (!prevForeign || t.tag === 'POSSM');
          if (t.attached) space = false;
          else if (prev.type === 'p' && OPENING.has(prev.text)) space = false;
          else if (prev.type === 'p' && prev.text === '—') space = !!prev.spAfter;
          else space = true;
        }
      }
      if (space) html += ' ';
      if (t.type === 'p') {
        html += esc(t.text);
        if (SENTENCE_END.has(t.text)) capNext = true;
        else if (OPENING.has(t.text) && !capNext) capNext = 'quote';
      } else {
        const cap = capNext === true || (capNext === 'quote' && t.wasCap);
        if (cap && !lang && /^[a-z]/.test(t.text)) t.text = t.text[0].toUpperCase() + t.text.slice(1);
        if (cap && t.contr && !t.attached && t.full) t.full = t.full[0].toUpperCase() + t.full.slice(1);
        if (!t.attached) capNext = false;
        html += renderWord(t, s, stats, lang, cap);
      }
      prevForeign = !!lang;
      prev = t;
    }
    return html;
  }

  function renderParagraph(text, s, stats) {
    if (/^(\*\s*){3}$/.test(text.trim())) return '<p class="break">* * *</p>';
    // "## Title" is a section heading
    const heading = text.startsWith('## ');
    if (heading) text = text.slice(3);
    const toks = tokenize(text);
    const g = GRAMMARS[s.grammar] || GRAMMARS.en;
    const opts = { words: !!s.words && !!(window.GRAMMAR_WORDS || {})[g.code] };
    let html = '';
    splitSentences(toks).map(mergePhrases).forEach((sent, i) => {
      // the English sentence, kept for "tap to see the original"
      const orig = sent.map((t, j) => (t.type === 'br' ? '' : (j && t.sp ? ' ' : '') + t.text)).join('');
      tagSentence(sent);
      if (opts.words) markForWords(sent);
      let moved = s.grammar === 'en' ? sent : applyQuestions(segmentAndTransform(sent, g, opts), g);
      if (opts.words && g.code === 'es') moved = contractSpanish(moved);
      if (opts.words && g.code === 'ja') moved = joinJapanese(moved);
      if (i && sent[0].sp) html += ' ';
      html += `<span class="s">${renderTokens(moved, s, stats)}</span><span class="orig" lang="en" hidden>${esc(orig)}</span>`;
    });
    if (heading) return `<h3>${html}</h3>`;
    const cls = text.includes('\n') ? ' class="verse"' : '';
    return `<p${cls}>${html}</p>`;
  }

  function render(paragraphs, settings) {
    const stats = { words: 0, foreign: 0, particles: 0, byLang: {} };
    ACTIVE = settings.story ? storyIndex(settings.story) : null;
    try {
      const html = paragraphs.map((p) => renderParagraph(p, settings, stats)).join('\n');
      return { html, stats };
    } finally {
      ACTIVE = null;
    }
  }

  window.Babelish = { LANGS, ORDER, GRAMMARS, GRAMMAR_ORDER, render, tokenize, tagSentence, lemmatize, INDEX, display };
})();
