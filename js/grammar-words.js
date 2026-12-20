// Grammar words: when a grammar language is picked, its small words replace the English ones
// (articles, pronouns, prepositions, helper verbs, negation, conjunctions, clause words).
// Content words (nouns, verbs, adjectives, adverbs) still come from the language mix.
//
// Each table maps an English word to:
//   undefined        keep the English word (no good match)
//   null             drop it (the language has no such word, e.g. "the" in Mandarin)
//   w(...)           replace it with this word
//   { pre, post }    a word before the phrase and one after it, e.g. 在 ... 裡 for "in"
//   { word, final }  move the word to the end of its clause (Japanese から, とき, ...)
//   function(ctx)    decide from the context; returns any of the above
// ctx: { tok, tag, vg, np, prevChunk, nextChunk }
//   vg = { ing, passive, copula, past, did, adjNext } for helper verbs and "not"
(function () {
  const W = (lang) => (text, reading, romaji) => ({ lang, text, reading: reading || '', romaji });
  const zh = W('zh');
  // Japanese: kana-only words need no separate reading; を and は read "o" and "wa" as particles
  const ja = (text, reading, romaji) => {
    const kana = reading || text;
    const R = window.Romanize;
    const rom = romaji || (R ? R.kanaToRomaji(kana).replace(/^wo/, 'o ') : '');
    return { lang: 'ja', text, reading: kana, romaji: rom.trim() };
  };
  const es = W('es');
    // "this" before a noun (この, este) or standing alone (これ, esto)
  const dem = (det, alone) => (c) => {
    const nounAfter = c.np && c.np.slice(c.np.indexOf(c.tok) + 1).some((t) => ['N', 'PROPN', 'ADJ', 'NUM'].includes(t.tag));
    const v = nounAfter ? det : alone;
    return typeof v === 'function' ? v(c) : v;
  };
  const each = (keys, value) => Object.fromEntries(keys.split(' ').map((k) => [k, value]));
  const PAST_BE = new Set(['was', 'were']);

  // ---------------- Mandarin ----------------
  // "there is / there were" (existence): marked by the engine as tok.exist; "no" right after as tok.existNo
  const ZH = Object.assign(
    each('the do does did', null),
    { to: (c) => (c.tag === 'INF' ? null : zh('到', 'dào')) },
    each('i me', zh('我', 'wǒ')),
    each('you', zh('你', 'nǐ')),
    each('he him', zh('他', 'tā')),
    each('she her', zh('她', 'tā')),
    each('it', zh('它', 'tā')),
    each('we us', zh('我們/我们', 'wǒ men')),
    each('they them', zh('他們/他们', 'tā men')),
    each('myself yourself himself herself itself themselves', zh('自己', 'zì jǐ')),
    each('someone somebody', zh('某人', 'mǒu rén')),
    each('everyone everybody', zh('每個人/每个人', 'měi ge rén')),
    each('every each', zh('每個/每个', 'měi ge')),
    each('although though', zh('雖然/虽然', 'suī rán')),
    each('toward towards', zh('向', 'xiàng')),
    each('will would', zh('會/会', 'huì')),
    each('can could', zh('能', 'néng')),
    each('may might', zh('可能', 'kě néng')),
    each('have has had', zh('已經/已经', 'yǐ jīng')),
    {
      nobody: zh('沒有人/没有人', 'méi yǒu rén'), everything: zh('一切', 'yí qiè'), nothing: zh('沒有什麼/没有什么', 'méi yǒu shén me'),
      something: zh('某事', 'mǒu shì'), anything: zh('任何事', 'rèn hé shì'), anyone: zh('任何人', 'rèn hé rén'),
      my: zh('我的', 'wǒ de'), your: zh('你的', 'nǐ de'), his: zh('他的', 'tā de'), 'her$': zh('她的', 'tā de'), its: zh('它的', 'tā de'),
      our: zh('我們的/我们的', 'wǒ men de'), their: zh('他們的/他们的', 'tā men de'),
      this: zh('這個/这个', 'zhè ge'), 'that$': zh('那個/那个', 'nà ge'), these: zh('這些/这些', 'zhè xiē'), those: zh('那些', 'nà xiē'),
      all: zh('所有', 'suǒ yǒu'), some: zh('一些', 'yì xiē'), any: zh('任何', 'rèn hé'), no: (c) => (c.tok.existNo ? null : zh('沒有/没有', 'méi yǒu')),
      another: zh('另一個/另一个', 'lìng yí ge'),
      in: { pre: zh('在', 'zài'), post: zh('裡/里', 'lǐ') }, into: { pre: zh('進/进', 'jìn'), post: zh('裡/里', 'lǐ') },
      on: { pre: zh('在', 'zài'), post: zh('上', 'shàng') }, upon: { pre: zh('在', 'zài'), post: zh('上', 'shàng') },
      at: zh('在', 'zài'), from: zh('從/从', 'cóng'), with: zh('跟', 'gēn'), by: zh('由', 'yóu'), for: zh('為/为', 'wèi'),
      about: zh('關於/关于', 'guān yú'), through: zh('穿過/穿过', 'chuān guò'), without: zh('沒有/没有', 'méi yǒu'),
      before: (c) => (c.tag === 'SUB' ? { pre: zh('在', 'zài'), post: zh('之前', 'zhī qián') } : { pre: zh('在', 'zài'), post: zh('前', 'qián') }),
      after: (c) => (c.tag === 'SUB' ? { pre: zh('在', 'zài'), post: zh('之後/之后', 'zhī hòu') } : { pre: zh('在', 'zài'), post: zh('後/后', 'hòu') }),
      under: { pre: zh('在', 'zài'), post: zh('下', 'xià') }, over: { pre: zh('在', 'zài'), post: zh('上', 'shàng') },
      near: { pre: zh('在', 'zài'), post: zh('附近', 'fù jìn') }, during: { pre: zh('在', 'zài'), post: zh('期間/期间', 'qī jiān') },
      around: { pre: zh('在', 'zài'), post: zh('周圍/周围', 'zhōu wéi') }, behind: { pre: zh('在', 'zài'), post: zh('後面/后面', 'hòu miàn') },
      between: { pre: zh('在', 'zài'), post: zh('之間/之间', 'zhī jiān') }, among: { pre: zh('在', 'zài'), post: zh('之中', 'zhī zhōng') },
      within: { pre: zh('在', 'zài'), post: zh('內/内', 'nèi') }, 'like$': { pre: zh('像', 'xiàng'), post: zh('一樣/一样', 'yí yàng') },
      until: zh('直到', 'zhí dào'), against: zh('靠著/靠着', 'kào zhe'), across: zh('穿過/穿过', 'chuān guò'),
      despite: zh('儘管/尽管', 'jǐn guǎn'), along: zh('沿著/沿着', 'yán zhe'), of: zh('的', 'de'), "'s": zh('的', 'de'), "'": zh('的', 'de'),
      and: (c) => (c.tok.joinsNouns ? zh('和', 'hé') : zh('然後/然后', 'rán hòu')),
      but: zh('但是', 'dàn shì'), or: zh('或', 'huò'), nor: zh('也不', 'yě bù'), yet: zh('但', 'dàn'),
      that: null, because: zh('因為/因为', 'yīn wèi'), if: zh('如果', 'rú guǒ'), whether: zh('是否', 'shì fǒu'), unless: zh('除非', 'chú fēi'),
      when: (c) => (!c.tok.inQ ? { pre: zh('當/当', 'dāng'), post: zh('的時候/的时候', 'de shí hou') } : zh('什麼時候/什么时候', 'shén me shí hou')),
      while: { pre: zh('當/当', 'dāng'), post: zh('時/时', 'shí') }, once: zh('一旦', 'yí dàn'),
      who: (c) => (!c.tok.inQ ? null : zh('誰/谁', 'shéi')), whom: null, which: (c) => (!c.tok.inQ ? null : zh('哪個/哪个', 'nǎ ge')),
      since: (c) => (c.tag === 'SUB' ? zh('既然', 'jì rán') : zh('自從/自从', 'zì cóng')),
      what: zh('什麼/什么', 'shén me'), why: zh('為什麼/为什么', 'wèi shén me'), how: zh('怎麼/怎么', 'zěn me'), where: zh('哪裡/哪里', 'nǎ lǐ'),
      must: zh('必須/必须', 'bì xū'), should: zh('應該/应该', 'yīng gāi'), shall: zh('將/将', 'jiāng'),
      not: (c) => (c.vg && (c.vg.did || c.vg.past) && !c.vg.copula ? zh('沒/没', 'méi') : zh('不', 'bù')),
      never: zh('從不/从不', 'cóng bù')
    }
  );
  const zhBe = (c) => {
    if (c.tok.exist) return c.tok.existNeg ? zh('沒有/没有', 'méi yǒu') : zh('有', 'yǒu');
    if (!c.vg) return zh('是', 'shì');
    if (c.vg.ing) return zh('在', 'zài');
    if (c.vg.passive) return zh('被', 'bèi');
    if (c.vg.copula && c.vg.adjNext) return zh('很', 'hěn');
    return zh('是', 'shì');
  };
  Object.assign(ZH, each('am is are was were be been being', zhBe));

  // ---------------- Japanese ----------------
  // Japanese is verb-final, so clause words like "because" and "when" go at the end of the clause.
  const fin = (word) => ({ word, final: true });
  const JA = Object.assign(
    each('the a an do does did will shall have has had', null),
    each('i me', ja('私', 'わたし')),
    each('you', ja('あなた')),
    each('he him', ja('彼', 'かれ')),
    each('she her', ja('彼女', 'かのじょ')),
    each('it', ja('それ')),
    each('we us', ja('私たち', 'わたしたち')),
    each('they them', ja('彼ら', 'かれら')),
    each('myself yourself himself herself itself', ja('自分', 'じぶん')),
    each('themselves', ja('自分たち', 'じぶんたち')),
    each('someone somebody', ja('誰か', 'だれか')),
    each('everyone everybody', ja('みんな')),
    each('every all', ja('全ての', 'すべての')),
    each('on upon over', ja('の上に', 'のうえに')),
    each('in into within', ja('の中に', 'のなかに')),
    each('toward towards', ja('の方に', 'のほうに')),
    each('although though', fin(ja('けれど'))),
    each('can could', ja('できる')),
    each('may might', ja('かもしれない')),
    {
      nobody: ja('誰も', 'だれも'), everything: ja('全て', 'すべて'), nothing: ja('何も', 'なにも'), something: ja('何か', 'なにか'),
      anything: ja('何でも', 'なんでも'), anyone: ja('誰でも', 'だれでも'),
      my: ja('私の', 'わたしの'), your: ja('あなたの'), his: ja('彼の', 'かれの'), 'her$': ja('彼女の', 'かのじょの'), its: ja('その'),
      our: ja('私たちの', 'わたしたちの'), their: ja('彼らの', 'かれらの'),
      this: dem(ja('この'), ja('これ')), 'that$': ja('その'), these: ja('これらの'), those: ja('それらの'), each: ja('各', 'かく'),
      some: ja('いくつかの'), any: ja('どんな'), no: (c) => (c.tok.existNo ? null : ja('ない')), another: ja('もう一つの', 'もうひとつの'),
      at: ja('で'), to: (c) => (c.tag === 'INF' ? null : ja('に')), from: ja('から'), with: ja('と'), by: ja('で'), for: ja('のために'), about: ja('について'),
      before: (c) => (c.tag === 'SUB' ? fin(ja('前に', 'まえに')) : ja('の前に', 'のまえに')),
      after: (c) => (c.tag === 'SUB' ? fin(ja('後で', 'あとで')) : ja('の後で', 'のあとで')),
      through: ja('を通って', 'をとおって'), without: ja('なしで'), under: ja('の下に', 'のしたに'), near: ja('の近くに', 'のちかくに'),
      until: (c) => (c.tag === 'SUB' ? fin(ja('まで')) : ja('まで')), since: (c) => (c.tag === 'SUB' ? fin(ja('から')) : ja('から')),
      'like$': ja('のように'), during: ja('の間', 'のあいだ'), against: ja('に対して', 'にたいして'), around: ja('の周りに', 'のまわりに'),
      across: ja('を渡って', 'をわたって'), behind: ja('の後ろに', 'のうしろに'), between: ja('の間に', 'のあいだに'), among: ja('の中で', 'のなかで'),
      despite: ja('にもかかわらず'), along: ja('に沿って', 'にそって'), of: ja('の'), "'s": ja('の'), "'": ja('の'),
      and: (c) => (c.tok.joinsNouns ? ja('と') : ja('そして')),
      but: ja('でも'), or: ja('か'), nor: ja('も'), yet: ja('しかし'),
      that: fin(ja('と')), because: fin(ja('から')), if: fin(ja('なら')), whether: fin(ja('かどうか')), unless: fin(ja('なければ')),
      when: (c) => (!c.tok.inQ ? fin(ja('時', 'とき')) : ja('いつ')), while: fin(ja('間に', 'あいだに')), once: fin(ja('たら')),
      who: (c) => (!c.tok.inQ ? null : ja('誰', 'だれ')), whom: null, which: (c) => (!c.tok.inQ ? null : ja('どれ')),
      what: ja('何', 'なに'), why: ja('なぜ'), how: ja('どう'), where: ja('どこ'),
      would: ja('だろう'), must: ja('なければならない'), should: ja('べき'),
      not: ja('ない'), never: ja('決して', 'けっして')
    }
  );
  const jaBe = (c) => {
    const past = PAST_BE.has(c.tok.low);
    if (c.tok.exist) return c.tok.existNeg ? ja(past ? 'なかった' : 'ない') : ja(past ? 'あった' : 'ある');
    if (!c.vg) return ja(past ? 'だった' : 'だ');
    if (c.vg.ing) return ja(past ? 'ていた' : 'ている');
    if (c.vg.passive) return ja(past ? 'られた' : 'られる');
    if (c.vg.copula) return ja(past ? 'だった' : 'だ');
    return null;
  };
  Object.assign(JA, each('am is are was were be been being', jaBe));

  // ---------------- Spanish ----------------
  const FEM_EXCEPT = new Set(['día', 'mapa', 'problema', 'planeta', 'idioma', 'sistema', 'tema', 'programa', 'clima']);
  const MASC_EXCEPT = new Set(['mano', 'foto', 'radio', 'moto']);
  function esGender(noun) {
    const form = noun && noun.entry && noun.entry.forms.es;
    if (!form) return 'm';
    const w = form.text.toLowerCase().split(' ')[0];
    if (MASC_EXCEPT.has(w)) return 'f';
    if (FEM_EXCEPT.has(w)) return 'm';
    return /(a|ión|dad|tad|tud|umbre|ez)$/.test(w) ? 'f' : 'm';
  }
  function headNoun(np, tok) {
    const i = np ? np.indexOf(tok) : -1;
    return np ? np.slice(i + 1).find((t) => t.tag === 'N' || t.tag === 'PROPN') : null;
  }
  const IRREGULAR_PLURAL = new Set(['children', 'people', 'men', 'women', 'feet', 'teeth', 'mice', 'geese']);
  function plural(noun) {
    if (!noun || noun.tag === 'PROPN') return false;
    if (noun.infl === 's' || IRREGULAR_PLURAL.has(noun.low)) return true;
    return noun.tag === 'N' && /[^su]s$/.test(noun.low) && !/(ss|ics|ness|is)$/.test(noun.low);
  }
  // agree(['el','la','los','las']) picks by the gender and number of the noun that follows
  const agree = (forms) => (c) => {
    const n = headNoun(c.np, c.tok);
    const f = esGender(n) === 'f' ? 1 : 0;
    const p = plural(n) ? 2 : 0;
    return es(forms[Math.min(p + f, forms.length - 1)]);
  };
  // subject, object (before the verb) and after-a-preposition forms
  const pron = (subj, obj, prep) => (c) => (c.tok.inPP ? prep : c.tok.subj ? subj : obj);
  // helper verbs agree with a pronoun subject: yo puedo, tú puedes, él puede, nosotros podemos, ellos pueden
  const PERSON = { i: 0, you: 1, he: 2, she: 2, it: 2, we: 3, they: 4 };
  const agreeV = (forms) => (c) => {
    const p = c.prevChunk && c.prevChunk.type === 'NP' && c.prevChunk.toks.length === 1 ? c.prevChunk.toks[0] : null;
    const n = p && p.tag === 'PRON' ? PERSON[p.low] : p && plural(p) ? 4 : 2;
    return es(forms[n === undefined ? 2 : n]);
  };
  const ES = Object.assign(
    each('do does did would shall', null),
    each('myself', es('me')),
    each('yourself himself herself itself themselves', es('se')),
    each('in at on into', es('en')),
    each('toward towards', es('hacia')),
    each('between among', es('entre')),
    each('although though', es('aunque')),
    each('can may might', agreeV(['puedo', 'puedes', 'puede', 'podemos', 'pueden'])),
    each('have has', agreeV(['he', 'has', 'ha', 'hemos', 'han'])),
    {
      the: agree(['el', 'la', 'los', 'las']), a: agree(['un', 'una', 'unos', 'unas']), an: agree(['un', 'una', 'unos', 'unas']),
      this: dem(agree(['este', 'esta', 'estos', 'estas']), es('esto')), 'that$': agree(['ese', 'esa', 'esos', 'esas']),
      these: agree(['estos', 'estas', 'estos', 'estas']), those: agree(['esos', 'esas', 'esos', 'esas']),
      my: agree(['mi', 'mi', 'mis', 'mis']), your: agree(['tu', 'tu', 'tus', 'tus']),
      his: agree(['su', 'su', 'sus', 'sus']), 'her$': agree(['su', 'su', 'sus', 'sus']), its: agree(['su', 'su', 'sus', 'sus']),
      their: agree(['su', 'su', 'sus', 'sus']), our: agree(['nuestro', 'nuestra', 'nuestros', 'nuestras']),
      every: es('cada'), each: es('cada'), all: agree(['todo el', 'toda la', 'todos los', 'todas las']),
      some: agree(['algún', 'alguna', 'algunos', 'algunas']), any: es('cualquier'), no: (c) => (c.tok.existNo ? null : agree(['ningún', 'ninguna', 'ningunos', 'ningunas'])(c)),
      another: agree(['otro', 'otra', 'otros', 'otras']),
      i: es('yo'), me: pron(es('me'), es('me'), es('mí')), you: pron(es('tú'), es('te'), es('ti')),
      he: es('él'), him: pron(es('lo'), es('lo'), es('él')), she: es('ella'), her: pron(es('la'), es('la'), es('ella')),
      it: pron(null, es('lo'), es('ello')), we: es('nosotros'), us: pron(es('nos'), es('nos'), es('nosotros')),
      they: es('ellos'), them: pron(es('los'), es('los'), es('ellos')),
      someone: es('alguien'), somebody: es('alguien'), nobody: es('nadie'), everyone: es('todos'), everybody: es('todos'),
      everything: es('todo'), nothing: es('nada'), something: es('algo'), anything: es('nada'), anyone: es('nadie'),
      upon: es('sobre'), to: (c) => (c.tag === 'INF' ? null : es('a')), from: es('de'), with: es('con'), by: es('por'), for: es('para'), of: es('de'), about: es('sobre'),
      before: (c) => es(c.tag === 'SUB' ? 'antes de que' : 'antes de'), after: (c) => es(c.tag === 'SUB' ? 'después de que' : 'después de'),
      through: es('por'), without: es('sin'), under: es('bajo'), over: es('sobre'), near: es('cerca de'),
      until: (c) => es(c.tag === 'SUB' ? 'hasta que' : 'hasta'), since: (c) => es(c.tag === 'SUB' ? 'ya que' : 'desde'),
      'like$': es('como'), during: es('durante'), against: es('contra'), around: es('alrededor de'), across: es('a través de'),
      behind: es('detrás de'), despite: es('a pesar de'), within: es('dentro de'), along: es('a lo largo de'),
      and: es('y'), but: es('pero'), or: es('o'), nor: es('ni'), yet: es('sin embargo'),
      that: es('que'), because: es('porque'), when: (c) => es(!c.tok.inQ ? 'cuando' : 'cuándo'), while: es('mientras'),
      if: es('si'), whether: es('si'), unless: es('a menos que'), once: es('una vez que'), as: es('como'), than: es('que'),
      who: (c) => es(!c.tok.inQ ? 'que' : 'quién'), whom: es('quien'), which: (c) => es(!c.tok.inQ ? 'que' : 'cuál'),
      whose: es('cuyo'), what: (c) => es(!c.tok.inQ ? 'lo que' : 'qué'), why: es('por qué'), how: (c) => es(!c.tok.inQ ? 'como' : 'cómo'),
      where: (c) => es(!c.tok.inQ ? 'donde' : 'dónde'),
      had: es('había'), will: agreeV(['voy a', 'vas a', 'va a', 'vamos a', 'van a']),
      could: agreeV(['podía', 'podías', 'podía', 'podíamos', 'podían']), must: agreeV(['debo', 'debes', 'debe', 'debemos', 'deben']),
      should: agreeV(['debería', 'deberías', 'debería', 'deberíamos', 'deberían']),
      not: es('no'), never: es('nunca')
    }
  );
  const ES_BE = {
    estar: { am: 'estoy', is: 'está', are: 'están', was: 'estaba', were: 'estaban', be: 'estar', been: 'estado', being: 'estando' },
    passive: { am: 'soy', is: 'es', are: 'son', was: 'fue', were: 'fueron', be: 'ser', been: 'sido', being: 'siendo' },
    ser: { am: 'soy', is: 'es', are: 'son', was: 'era', were: 'eran', be: 'ser', been: 'sido', being: 'siendo' }
  };
  const esBe = (c) => {
    const k = c.tok.contr ? c.tok.full : c.tok.low;
    if (c.tok.exist) { const h = PAST_BE.has(k) ? 'había' : 'hay'; return es(c.tok.existNeg ? 'no ' + h : h); }
    if (c.vg && c.vg.would) return es('sería');
    const table = c.vg && c.vg.ing ? ES_BE.estar : c.vg && c.vg.passive ? ES_BE.passive : ES_BE.ser;
    return es(table[k] || 'es');
  };
  Object.assign(ES, each('am is are was were be been being', esBe));

  window.GRAMMAR_WORDS = { zh: ZH, ja: JA, es: ES };
})();
