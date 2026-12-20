// Readings for non-Latin scripts: pinyin -> zhuyin, kana -> romaji, hangul -> Latin, Cyrillic -> Latin.
(function () {
  // ---------- pinyin -> zhuyin ----------
  const TONE_MARKS = {
    'ā': ['a', 1], 'á': ['a', 2], 'ǎ': ['a', 3], 'à': ['a', 4],
    'ē': ['e', 1], 'é': ['e', 2], 'ě': ['e', 3], 'è': ['e', 4],
    'ī': ['i', 1], 'í': ['i', 2], 'ǐ': ['i', 3], 'ì': ['i', 4],
    'ō': ['o', 1], 'ó': ['o', 2], 'ǒ': ['o', 3], 'ò': ['o', 4],
    'ū': ['u', 1], 'ú': ['u', 2], 'ǔ': ['u', 3], 'ù': ['u', 4],
    'ǖ': ['ü', 1], 'ǘ': ['ü', 2], 'ǚ': ['ü', 3], 'ǜ': ['ü', 4]
  };
  const INITIALS = [
    ['zh', 'ㄓ'], ['ch', 'ㄔ'], ['sh', 'ㄕ'], ['b', 'ㄅ'], ['p', 'ㄆ'], ['m', 'ㄇ'], ['f', 'ㄈ'],
    ['d', 'ㄉ'], ['t', 'ㄊ'], ['n', 'ㄋ'], ['l', 'ㄌ'], ['g', 'ㄍ'], ['k', 'ㄎ'], ['h', 'ㄏ'],
    ['j', 'ㄐ'], ['q', 'ㄑ'], ['x', 'ㄒ'], ['r', 'ㄖ'], ['z', 'ㄗ'], ['c', 'ㄘ'], ['s', 'ㄙ']
  ];
  const FINALS = {
    a: 'ㄚ', o: 'ㄛ', e: 'ㄜ', 'ê': 'ㄝ', ai: 'ㄞ', ei: 'ㄟ', ao: 'ㄠ', ou: 'ㄡ', an: 'ㄢ', en: 'ㄣ',
    ang: 'ㄤ', eng: 'ㄥ', er: 'ㄦ', i: 'ㄧ', u: 'ㄨ', 'ü': 'ㄩ', ia: 'ㄧㄚ', ie: 'ㄧㄝ', iao: 'ㄧㄠ',
    iou: 'ㄧㄡ', ian: 'ㄧㄢ', in: 'ㄧㄣ', iang: 'ㄧㄤ', ing: 'ㄧㄥ', iong: 'ㄩㄥ', io: 'ㄧㄛ',
    ua: 'ㄨㄚ', uo: 'ㄨㄛ', uai: 'ㄨㄞ', uei: 'ㄨㄟ', uan: 'ㄨㄢ', uen: 'ㄨㄣ', uang: 'ㄨㄤ',
    ueng: 'ㄨㄥ', ong: 'ㄨㄥ', 'üe': 'ㄩㄝ', 'üan': 'ㄩㄢ', 'ün': 'ㄩㄣ'
  };
  const Y_W = {
    yi: 'i', ya: 'ia', ye: 'ie', yao: 'iao', you: 'iou', yan: 'ian', yin: 'in', yang: 'iang',
    ying: 'ing', yong: 'iong', yo: 'io', yu: 'ü', yue: 'üe', yuan: 'üan', yun: 'ün',
    wu: 'u', wa: 'ua', wo: 'uo', wai: 'uai', wei: 'uei', wan: 'uan', wen: 'uen', wang: 'uang', weng: 'ueng'
  };
  const TONE_SIGN = ['', '', 'ˊ', 'ˇ', 'ˋ'];

  function syllableToZhuyin(syl) {
    let tone = 5;
    let plain = '';
    for (const ch of syl.toLowerCase()) {
      if (TONE_MARKS[ch]) { plain += TONE_MARKS[ch][0]; tone = TONE_MARKS[ch][1]; } else plain += ch;
    }
    plain = plain.replace('v', 'ü');
    let initial = '';
    let final = plain;
    if (Y_W[plain]) final = Y_W[plain];
    else {
      for (const [p, z] of INITIALS) {
        if (plain.startsWith(p)) { initial = z; final = plain.slice(p.length); break; }
      }
      if ('ㄐㄑㄒ'.includes(initial) && final.startsWith('u')) final = 'ü' + final.slice(1);
      if (final === 'iu') final = 'iou';
      else if (final === 'ui') final = 'uei';
      else if (final === 'un') final = 'uen';
      else if (final === 'ün') final = 'ün';
      if ('ㄓㄔㄕㄖㄗㄘㄙ'.includes(initial) && final === 'i') final = '';
    }
    const fz = final === '' ? '' : FINALS[final];
    if (fz === undefined) return syl; // unknown syllable: leave as pinyin
    const body = initial + fz;
    return tone === 5 ? '˙' + body : body + TONE_SIGN[tone];
  }

  function pinyinToZhuyin(pinyin) {
    return pinyin.split(/\s+/).filter(Boolean).map(syllableToZhuyin).join(' ');
  }

  // ---------- kana -> romaji (Hepburn) ----------
  const KANA = {
    'あ': 'a', 'い': 'i', 'う': 'u', 'え': 'e', 'お': 'o', 'か': 'ka', 'き': 'ki', 'く': 'ku', 'け': 'ke', 'こ': 'ko',
    'さ': 'sa', 'し': 'shi', 'す': 'su', 'せ': 'se', 'そ': 'so', 'た': 'ta', 'ち': 'chi', 'つ': 'tsu', 'て': 'te', 'と': 'to',
    'な': 'na', 'に': 'ni', 'ぬ': 'nu', 'ね': 'ne', 'の': 'no', 'は': 'ha', 'ひ': 'hi', 'ふ': 'fu', 'へ': 'he', 'ほ': 'ho',
    'ま': 'ma', 'み': 'mi', 'む': 'mu', 'め': 'me', 'も': 'mo', 'や': 'ya', 'ゆ': 'yu', 'よ': 'yo',
    'ら': 'ra', 'り': 'ri', 'る': 'ru', 'れ': 're', 'ろ': 'ro', 'わ': 'wa', 'を': 'o', 'ん': 'n',
    'が': 'ga', 'ぎ': 'gi', 'ぐ': 'gu', 'げ': 'ge', 'ご': 'go', 'ざ': 'za', 'じ': 'ji', 'ず': 'zu', 'ぜ': 'ze', 'ぞ': 'zo',
    'だ': 'da', 'ぢ': 'ji', 'づ': 'zu', 'で': 'de', 'ど': 'do', 'ば': 'ba', 'び': 'bi', 'ぶ': 'bu', 'べ': 'be', 'ぼ': 'bo',
    'ぱ': 'pa', 'ぴ': 'pi', 'ぷ': 'pu', 'ぺ': 'pe', 'ぽ': 'po', 'ぁ': 'a', 'ぃ': 'i', 'ぅ': 'u', 'ぇ': 'e', 'ぉ': 'o'
  };
  const SMALL_Y = { 'ゃ': 'a', 'ゅ': 'u', 'ょ': 'o' };

  function toHiragana(s) {
    return s.replace(/[\u30a1-\u30f6]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
  }

  function kanaToRomaji(kana) {
    const s = toHiragana(kana);
    let out = '';
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      const next = s[i + 1];
      if (c === 'っ') {
        const r = KANA[next] || '';
        out += r ? (r.startsWith('ch') ? 't' : r[0]) : '';
        continue;
      }
      if (c === 'ー') { out += out.slice(-1); continue; }
      let r = KANA[c];
      if (r === undefined) { out += c; continue; }
      if (next && SMALL_Y[next]) {
        const v = SMALL_Y[next];
        if (r === 'shi') r = 'sh' + v;
        else if (r === 'chi') r = 'ch' + v;
        else if (r === 'ji') r = 'j' + v;
        else r = r.slice(0, -1) + 'y' + v;
        i++;
      }
      if (c === 'ん' && next && 'あいうえおやゆよ'.includes(next)) r = "n'";
      out += r;
    }
    return out;
  }

  // ---------- hangul -> Latin (Revised Romanization, without sound changes) ----------
  const KO_L = ['g', 'kk', 'n', 'd', 'tt', 'r', 'm', 'b', 'pp', 's', 'ss', '', 'j', 'jj', 'ch', 'k', 't', 'p', 'h'];
  const KO_V = ['a', 'ae', 'ya', 'yae', 'eo', 'e', 'yeo', 'ye', 'o', 'wa', 'wae', 'oe', 'yo', 'u', 'wo', 'we', 'wi', 'yu', 'eu', 'ui', 'i'];
  const KO_T = ['', 'k', 'k', 'k', 'n', 'n', 'n', 't', 'l', 'k', 'm', 'l', 'l', 'l', 'p', 'l', 'm', 'p', 'p', 't', 't', 'ng', 't', 't', 'k', 't', 'p', 't'];
  // final consonant carried to the next syllable when it starts with silent ㅇ
  const KO_T_LIAISON = ['', 'g', 'kk', 'ks', 'n', 'nj', 'nh', 'd', 'r', 'lg', 'lm', 'lb', 'ls', 'lt', 'lp', 'lh', 'm', 'b', 'bs', 's', 'ss', 'ng', 'j', 'ch', 'k', 't', 'p', 'h'];

  function hangulToLatin(s) {
    const syl = [];
    for (const ch of s) {
      const code = ch.charCodeAt(0) - 0xac00;
      if (code < 0 || code > 11171) { syl.push({ raw: ch }); continue; }
      syl.push({ l: Math.floor(code / 588), v: Math.floor((code % 588) / 28), t: code % 28 });
    }
    let out = '';
    syl.forEach((x, i) => {
      if (x.raw !== undefined) { out += x.raw; return; }
      const next = syl[i + 1];
      out += KO_L[x.l] + KO_V[x.v];
      if (x.t) out += (next && next.l === 11 && x.t !== 21) ? KO_T_LIAISON[x.t] : KO_T[x.t];
    });
    return out;
  }

  // ---------- Cyrillic -> Latin ----------
  const CYR = {
    'а': 'a', 'б': 'b', 'в': 'v', 'г': 'g', 'д': 'd', 'е': 'e', 'ё': 'yo', 'ж': 'zh', 'з': 'z', 'и': 'i', 'й': 'y',
    'к': 'k', 'л': 'l', 'м': 'm', 'н': 'n', 'о': 'o', 'п': 'p', 'р': 'r', 'с': 's', 'т': 't', 'у': 'u', 'ф': 'f',
    'х': 'kh', 'ц': 'ts', 'ч': 'ch', 'ш': 'sh', 'щ': 'shch', 'ъ': '', 'ы': 'y', 'ь': "'", 'э': 'e', 'ю': 'yu', 'я': 'ya'
  };

  function cyrillicToLatin(s) {
    let out = '';
    for (const ch of s) {
      const low = ch.toLowerCase();
      const r = CYR[low];
      if (r === undefined) { out += ch; continue; }
      out += ch !== low && r ? r[0].toUpperCase() + r.slice(1) : r;
    }
    return out;
  }

  window.Romanize = { pinyinToZhuyin, kanaToRomaji, toHiragana, hangulToLatin, cyrillicToLatin };
})();
