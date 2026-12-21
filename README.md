# Babelish

A static page that rewrites a short story into "Babelish": English with words swapped in from ten other languages, reordered by the grammar of a language you pick.

Open `index.html` in a browser. There is no build step and no server.

## Files

- `js/stories.js`: the four stories and one article, in English and Traditional Chinese (the stories are public domain; the Kafka English, every Chinese text and the article "Thirty Kilometers an Hour", on Taipei's school slow zones, were written for this prototype). A paragraph that starts with `## ` is a section heading.
- `js/lexicon-1.js`, `js/lexicon-2.js`: about 420 words in Mandarin, Japanese, Korean, Spanish, French, German, Portuguese, Russian, Hindi and Arabic, with the reading level each word needs. The file header explains the line format.
- `js/phrases.js`: idioms and fixed phrases shared by all stories (at last, of course, for heaven's sake, under one's breath). A word-list key with a space is a phrase: the engine merges the matching words into one before tagging, so the phrase is swapped as a whole. `one's` matches any possessive, and the last word may be plural.
- `js/glossary/<story>.js`: each story's own words that the shared list lacks, about 800 in all (the article's has about 250), translated in the sense they have in that story, plus the story's own idioms (elixir of life, take up one's place, gas chamber). They are looked up first while that story is shown. Levels come from how common the English word is, so native readers get the rare ones (elixir, sobriquet, bayonet).
- `tools/fill-levels.js`: sets the glossary levels from an English frequency list (`en_50k.txt` from github.com/hermitdave/FrequencyWords, not kept here). Run `node tools/fill-levels.js path/to/en_50k.txt` after adding words.
- `js/romanize.js`: pinyin to zhuyin, kana to romaji, hangul and Cyrillic to Latin letters.
- `js/babelish.js`: the engine (tokenize, tag, chunk, reorder by grammar, choose languages, render).
- `js/grammar-words.js`: the grammar language's own small words (articles, pronouns, prepositions, helper verbs, negation, clause words) for Mandarin, Japanese and Spanish. With "grammar words" on, these replace the English ones and show in dashed boxes.
- `js/i18n.js`: page text in English and Traditional Chinese.
- `js/app.js`: the settings form; settings are saved in localStorage.

## Adding a page language

Add its strings to `js/i18n.js`, a `text.<code>` translation to each story in `js/stories.js`, and an `<option>` to the page-language select in `index.html`.
