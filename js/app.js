// Page wiring: settings form, saving settings, rendering the story.
(function () {
  const B = window.Babelish;
  const KEY = 'babelish-settings-v1';
  const SCRIPT_OPTIONS = {
    zh: ['none', 'pinyin', 'zhuyin'],
    ja: ['none', 'kana', 'romaji'],
    ko: ['none', 'rom'],
    ru: ['none', 'rom'],
    hi: ['none', 'rom'],
    ar: ['none', 'rom']
  };
  const $ = (id) => document.getElementById(id);

  function defaults(page) {
    return {
      page,
      story: 'law',
      mode: 'original',
      grammar: 'en',
      defs: 'hover',
      words: true,
      levels: { zh: page === 'zh' ? 5 : 2, ja: 2, ko: 1, es: 2, fr: 1, de: 1, pt: 1, ru: 1, hi: 1, ar: 1 },
      include: Object.fromEntries(B.ORDER.map((l) => [l, true])),
      scripts: { zhChars: 'trad', zh: page === 'zh' ? 'none' : 'pinyin', ja: 'romaji', ko: 'rom', ru: 'rom', hi: 'rom', ar: 'rom' }
    };
  }

  function load() {
    const page = (navigator.language || 'en').toLowerCase().startsWith('zh') ? 'zh' : 'en';
    const base = defaults(page);
    try {
      const saved = JSON.parse(localStorage.getItem(KEY));
      if (saved) {
        return Object.assign(base, saved, {
          levels: Object.assign(base.levels, saved.levels),
          include: Object.assign(base.include, saved.include),
          scripts: Object.assign(base.scripts, saved.scripts)
        });
      }
    } catch (e) { /* ignore bad saved data */ }
    return base;
  }

  let S = load();
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* private mode */ } };
  const t = (k) => (window.I18N[S.page] || window.I18N.en)[k];

  function option(value, label, selected) {
    const o = document.createElement('option');
    o.value = value;
    o.textContent = label;
    if (selected) o.selected = true;
    return o;
  }

  // ---------- build the controls ----------
  function buildStatic() {
    document.documentElement.lang = S.page === 'zh' ? 'zh-Hant' : 'en';
    document.querySelectorAll('[data-t]').forEach((el) => { el.textContent = t(el.dataset.t); });

    const page = $('page');
    page.value = S.page;

    const story = $('story');
    story.replaceChildren(...window.STORIES.map((s) => option(s.id, `${s.title[S.page]} — ${s.author[S.page]}`, s.id === S.story)));

    document.querySelectorAll('input[name=mode]').forEach((r) => { r.checked = r.value === S.mode; });

    const grammar = $('grammar');
    grammar.replaceChildren(...B.GRAMMAR_ORDER.map((g) => option(g, B.GRAMMARS[g].label[S.page], g === S.grammar)));

    $('words').checked = S.words;

    const defs = $('defs');
    defs.replaceChildren(option('off', t('defsOff'), S.defs === 'off'), option('hover', t('defsHover'), S.defs === 'hover'), option('under', t('defsUnder'), S.defs === 'under'));

    const rows = B.LANGS.map((L) => {
      const tr = document.createElement('tr');
      const use = document.createElement('input');
      use.type = 'checkbox';
      use.checked = S.include[L.code];
      use.id = 'use-' + L.code;
      use.addEventListener('change', () => { S.include[L.code] = use.checked; update(); });
      const name = document.createElement('label');
      name.htmlFor = use.id;
      name.innerHTML = `<span class="swatch l-${L.code}"></span>${L.native} <span class="muted">${L.name[S.page]}</span>`;

      const level = document.createElement('select');
      level.setAttribute('aria-label', `${L.name[S.page]}: ${t('level')}`);
      for (let n = 1; n <= 5; n++) level.append(option(n, t('levels')[n], S.levels[L.code] === n));
      level.addEventListener('change', () => { S.levels[L.code] = Number(level.value); update(); });

      const reading = document.createElement('td');
      if (SCRIPT_OPTIONS[L.code]) {
        const sel = document.createElement('select');
        sel.setAttribute('aria-label', `${L.name[S.page]}: ${t('reading')}`);
        SCRIPT_OPTIONS[L.code].forEach((v) => sel.append(option(v, t(v), S.scripts[L.code] === v)));
        sel.addEventListener('change', () => { S.scripts[L.code] = sel.value; update(); });
        reading.append(sel);
        if (L.code === 'zh') {
          const chars = document.createElement('select');
          chars.setAttribute('aria-label', `${L.name[S.page]}: ${t('trad')} / ${t('simp')}`);
          chars.append(option('trad', t('trad'), S.scripts.zhChars === 'trad'), option('simp', t('simp'), S.scripts.zhChars === 'simp'));
          chars.addEventListener('change', () => { S.scripts.zhChars = chars.value; update(); });
          reading.append(' ', chars);
        }
      }
      const c1 = document.createElement('td'); c1.append(use);
      const c2 = document.createElement('td'); c2.append(name);
      const c3 = document.createElement('td'); c3.append(level);
      tr.append(c1, c2, c3, reading);
      return tr;
    });
    $('langs').replaceChildren(...rows);
  }

  // ---------- render the story ----------
  function update() {
    save();
    const story = window.STORIES.find((s) => s.id === S.story) || window.STORIES[0];
    $('settings').hidden = S.mode !== 'babelish';
    $('grammar-note').textContent = B.GRAMMARS[S.grammar].note[S.page];
    const hasWords = !!(window.GRAMMAR_WORDS || {})[S.grammar];
    $('words').disabled = S.grammar === 'en' || !hasWords;
    $('words-note').textContent = S.grammar === 'en' ? '' : !hasWords ? t('wordsNone') : S.words ? t('wordsOn') : '';
    $('tap-hint').hidden = S.mode !== 'babelish';
    $('title').textContent = story.title[S.page];
    $('byline').textContent = `${story.author[S.page]}, ${story.year}`;
    $('note').textContent = story.note[S.page];

    const text = $('text');
    text.className = 'text defs-' + S.defs;
    if (S.mode !== 'babelish') {
      const paras = story.text[S.page] || story.text.en;
      text.lang = S.page === 'zh' ? 'zh-Hant' : 'en';
      text.replaceChildren(...paras.map((p) => {
        const el = document.createElement('p');
        if (/^(\*\s*){3}$/.test(p.trim())) { el.className = 'break'; el.textContent = '* * *'; return el; }
        if (p.startsWith('## ')) { const h = document.createElement('h3'); h.textContent = p.slice(3); return h; }
        if (p.includes('\n')) el.className = 'verse';
        el.textContent = p;
        return el;
      }));
      $('stats').textContent = '';
      return;
    }
    const levels = {};
    for (const L of B.ORDER) levels[L] = S.include[L] ? S.levels[L] : 0;
    const { html, stats } = B.render(story.text.en, { page: S.page, story: story.id, grammar: S.grammar, words: S.words, levels, scripts: S.scripts, defs: S.defs });
    text.lang = 'en';
    text.innerHTML = html;
    const pct = stats.words ? Math.round((100 * stats.foreign) / stats.words) : 0;
    $('stats').textContent = t('stats').replace('{f}', stats.foreign).replace('{t}', stats.words) + ` (${pct}%)`;
  }

  // ---------- events ----------
  $('page').addEventListener('change', (e) => {
    const page = e.target.value;
    // The mother tongue reads natively: raise it to native and drop its reading aid.
    if (page === 'zh') { S.levels.zh = 5; S.scripts.zh = 'none'; }
    else if (S.page === 'zh') { S.levels.zh = 2; S.scripts.zh = 'pinyin'; }
    S.page = page;
    buildStatic();
    update();
  });
  $('story').addEventListener('change', (e) => { S.story = e.target.value; update(); window.scrollTo(0, $('reader').offsetTop - 8); });
  document.querySelectorAll('input[name=mode]').forEach((r) => r.addEventListener('change', () => { S.mode = r.value; update(); }));
  $('grammar').addEventListener('change', (e) => { S.grammar = e.target.value; update(); });
  $('defs').addEventListener('change', (e) => { S.defs = e.target.value; update(); });
  $('words').addEventListener('change', (e) => { S.words = e.target.checked; update(); });
  // tap a sentence to show the English under it (tapping a word with a meaning shows the meaning instead)
  $('text').addEventListener('click', (e) => {
    const s = e.target.closest('.s');
    if (!s || (S.defs === 'hover' && e.target.closest('.w[data-def]'))) return;
    const orig = s.nextElementSibling;
    if (orig && orig.classList.contains('orig')) { orig.hidden = !orig.hidden; s.classList.toggle('open', !orig.hidden); }
  });

  buildStatic();
  update();
})();
