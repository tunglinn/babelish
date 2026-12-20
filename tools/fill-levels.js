// Sets the level of every line in js/glossary/*.js from how common the English word is.
// Usage: node tools/fill-levels.js path/to/en_50k.txt
// The frequency list is not kept in the repo. It is "en_50k.txt" from
// https://github.com/hermitdave/FrequencyWords (content/2018/en), built from OpenSubtitles, CC BY-SA 4.0.
//
// rank in the list   level
//   up to 1,500        2   (level 1 stays for the hand-picked basics in the shared word list)
//   up to 4,000        3
//   up to 10,000       4
//   rarer or missing   5   (native readers only)
// A phrase (a key with a space) is one level harder than its rarest word, and keeps a higher
// level set by hand: idioms are often harder than their words suggest.
const fs = require('fs');
const path = require('path');

const freqFile = process.argv[2];
if (!freqFile) { console.error('Usage: node tools/fill-levels.js en_50k.txt'); process.exit(1); }
const rank = new Map();
fs.readFileSync(freqFile, 'utf8').split('\n').forEach((line, i) => {
  const w = line.split(' ')[0];
  if (w && !rank.has(w)) rank.set(w, i + 1);
});

const levelFor = (r) => (r <= 1500 ? 2 : r <= 4000 ? 3 : r <= 10000 ? 4 : 5);
// a key's rank: its own; for a multi-word key, its rarest word
const keyRank = (key) => Math.max(...key.replace('$', '').replace(/one's/g, 'his').split(/[\s-]+/)
  .map((w) => rank.get(w) || rank.get(w.replace(/'s$/, '')) || Infinity));

const dir = path.join(__dirname, '..', 'js', 'glossary');
for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.js'))) {
  const full = path.join(dir, file);
  let changed = 0;
  const out = fs.readFileSync(full, 'utf8').replace(/^"([^"|]+)\|([a-z])\|([^|]*)\|/gm, (m, keys, pos, old) => {
    const list = keys.split(',').map((k) => k.trim());
    const best = Math.min(...list.map(keyRank));
    const phrase = list[0].includes(' ');
    let lvl = Math.min(5, levelFor(best) + (phrase ? 1 : 0));
    if (phrase && Number(old) > lvl) lvl = Number(old);
    lvl = String(lvl);
    if (lvl !== old) changed++;
    return `"${keys}|${pos}|${lvl}|`;
  });
  fs.writeFileSync(full, out);
  console.log(`${file}: ${changed} levels changed`);
}
