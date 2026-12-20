# Babelish

A static page that rewrites a short story into "Babelish": English with words swapped in from ten other languages, reordered by the grammar of a language you pick.

Open `index.html` in a browser. There is no build step and no server.

## Files

- `js/stories.js`: the four stories, in English and Traditional Chinese (all public domain; the Kafka English and every Chinese text were translated for this prototype).
- `js/lexicon-1.js`, `js/lexicon-2.js`: about 420 words in Mandarin, Japanese, Korean, Spanish, French, German, Portuguese, Russian, Hindi and Arabic, with the reading level each word needs. The file header explains the line format.
- `js/romanize.js`: pinyin to zhuyin, kana to romaji, hangul and Cyrillic to Latin letters.
- `js/babelish.js`: the engine (tokenize, tag, chunk, reorder by grammar, choose languages, render).
- `js/grammar-words.js`: the grammar language's own small words (articles, pronouns, prepositions, helper verbs, negation, clause words) for Mandarin, Japanese and Spanish. With "grammar words" on, these replace the English ones and show in dashed boxes.
- `js/i18n.js`: page text in English and Traditional Chinese.
- `js/app.js`: the settings form; settings are saved in localStorage.

## Adding a page language

Add its strings to `js/i18n.js`, a `text.<code>` translation to each story in `js/stories.js`, and an `<option>` to the page-language select in `index.html`.
