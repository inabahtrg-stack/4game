// The page is written in English. Bahasa Melayu is looked up here by the English text.
import ms from './ms.json';

const saved = localStorage.getItem('4game-lang');
export const lang = saved || (/^(ms|id)\b/i.test(navigator.language) ? 'ms' : 'en');

export function setLang(value) {
  localStorage.setItem('4game-lang', value);
  window.location.reload();
}

export function tr(text, values = {}) {
  const found = (lang === 'ms' && (ms[text] || serverText(text))) || text;
  return found.replace(/\{(\w+)\}/g, (all, k) => (values[k] === undefined ? all : values[k]));
}

// Messages from the server that have a number or a name inside.
function serverText(text) {
  const rules = [
    [/^The tournament is full \((\d+) teams\)\.$/, 'Kejohanan sudah penuh ($1 pasukan).'],
    [/^(\d+) pools need at least (\d+) approved teams\.$/, '$1 kumpulan perlu sekurang-kurangnya $2 pasukan yang diluluskan.'],
    [/^Some pools have only (\d+) teams, so (\d+) cannot go through\.$/, 'Ada kumpulan yang hanya ada $1 pasukan, jadi $2 pasukan tidak boleh mara.'],
    [/^Please check the field "(.+)"\.$/, 'Sila semak ruangan "$1".']
  ];
  const rule = rules.find(([pattern]) => pattern.test(text));
  return rule && text.replace(rule[0], rule[1]);
}

// Round names and places that are not decided yet, such as "1st Pool A" or "Winner SF1".
export function trName(name) {
  if (lang !== 'ms' || !name) return name;
  const fixed = { Final: 'Akhir', 'Semi-final': 'Separuh akhir', 'Quarter-final': 'Suku akhir', 'Third place': 'Tempat ketiga' };
  return fixed[name] || name
    .replace(/^(\d+)(?:st|nd|rd|th) Pool ([A-H])$/, 'No. $1 Kumpulan $2')
    .replace(/^Pool ([A-H])$/, 'Kumpulan $1')
    .replace(/^Winner ((?:QF|SF|R\d+-)\d+)$/, 'Pemenang $1')
    .replace(/^Loser (SF\d)$/, 'Kalah $1')
    .replace(/^Round of (\d+)$/, 'Pusingan $1 pasukan')
    .replace(/^Round (\d+)$/, 'Pusingan $1');
}
