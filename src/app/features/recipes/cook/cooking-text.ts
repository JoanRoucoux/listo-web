import { foldName } from '@core/catalogue/article-search';

const SMALL = new Set(['de', 'd', 'du', 'des', 'a', 'au', 'aux', 'en', 'le', 'la', 'les', 'l', 'et']);
const SHORTEST = 3;
const NEVER_ALONE = 'filet blanc jus petit gros noix tranche feuille';

const wordsOf = (text: string): string[] =>
  foldName(text)
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter(Boolean)
    .map((word) => (word.length > SHORTEST ? word.replace(/[sx]$/, '') : word));

const lone = new Set(wordsOf(NEVER_ALONE));
const MEASURED = new Set(['de', 'd', 'du', 'des']);

type Span = { start: number; end: number; whole: boolean };

const spansFor = (words: readonly string[], name: readonly string[]): Span[] => {
  for (let length = name.length; length > 0; length -= 1) {
    const prefix = name.slice(0, length);
    const last = prefix.at(-1)!;
    const alone = length === 1 && (last.length < SHORTEST || (name.length > 1 && lone.has(last)));
    if (SMALL.has(last) || alone) {
      continue;
    }
    const measure = (end: number): boolean => name.length === 1 && lone.has(last) && MEASURED.has(words[end] ?? '');
    const spans = words.flatMap((_word, start) =>
      prefix.every((word, offset) => words[start + offset] === word) && !measure(start + length)
        ? [{ start, end: start + length, whole: length === name.length }]
        : [],
    );
    if (spans.length) {
      return spans;
    }
  }
  return [];
};

const spansOf = (words: readonly string[], name: readonly string[]): Span[] => {
  const spans = spansFor(words, name);
  const headed = name.length > 2 && lone.has(name[0]!) && SMALL.has(name[1]!);
  return spans.length || !headed ? spans : spansFor(words, name.slice(2)).map((span) => ({ ...span, whole: false }));
};

const yields = (span: Span, other: Span): boolean => {
  const inside = span.start >= other.start && span.end <= other.end;
  const longer = other.end - other.start > span.end - span.start;
  return inside && (longer || (other.whole && !span.whole));
};

export const namedIn = <Named extends { name: string }>(text: string, ingredients: readonly Named[]): Named[] => {
  const words = wordsOf(text);
  const found = ingredients.map((ingredient) => ({ ingredient, spans: spansOf(words, wordsOf(ingredient.name)) }));
  const all = found.flatMap(({ spans }) => spans);

  return found
    .filter(({ spans }) => spans.some((span) => !all.some((other) => yields(span, other))))
    .map(({ ingredient }) => ingredient);
};

const NUMBERS = 'un deux trois quatre cinq six sept huit neuf dix onze douze treize quatorze quinze seize'.split(' ');
const TENS: Record<string, number> = { vingt: 20, trente: 30, quarante: 40, cinquante: 50, soixante: 60 };
const WORDS: Record<string, number> = {
  ...Object.fromEntries(NUMBERS.map((word, index) => [word, index + 1])),
  'dix-sept': 17,
  'dix-huit': 18,
  'dix-neuf': 19,
  une: 1,
};
const FRACTIONS: Record<string, number> = { '1/2': 0.5, '1/4': 0.25, '3/4': 0.75, '1/3': 1 / 3, '2/3': 2 / 3 };
const GLYPHS: Record<string, string> = { '½': ' 1/2', '¼': ' 1/4', '¾': ' 3/4' };

const SPOKEN = new RegExp(
  String.raw`(?<![\p{L}-])(?:(${Object.keys(TENS).join('|')})(?:(?:[- ]et)?[- ](une?|deux|trois|quatre|cinq|six|sept|huit|neuf))?|${Object.keys(
    WORDS,
  )
    .sort((one, other) => other.length - one.length)
    .join('|')})(?![\p{L}])`,
  'gu',
);

const SAID = [...Object.keys(TENS), ...Object.keys(WORDS)].sort((one, other) => other.length - one.length).join('|');
const BEYOND_SIXTY = new RegExp(
  String.raw`(?<!\p{L})(?:(?:cents?|quatre[- ]vingts?)(?:[\s-]+(?:et[\s-]+)?(?:${SAID}))*|soixante[\s-]+(?:et[\s-]+)?(?:dix|onze|douze|treize|quatorze|quinze|seize))(?!\p{L})`,
  'gu',
);

const written = (sentence: string): string =>
  sentence
    .toLocaleLowerCase('fr')
    .replaceAll('’', "'")
    .replace(/[‐‑‒]/g, '-')
    .replace(BEYOND_SIXTY, 'x')
    .replace(/[½¼¾]/g, (glyph) => GLYPHS[glyph]!)
    .replace(SPOKEN, (word: string, ten?: string, unit?: string) =>
      String(ten ? TENS[ten]! + (unit ? WORDS[unit]! : 0) : WORDS[word]),
    )
    .replace(/(?<![\d/])3\/4(?=\s*(?:minutes?|min|mn)(?!\p{L}))/gu, '3 à 4')
    .replace(
      /(?:(?<![\d/.,])(\d+)\s+)?(?<![\d/])(1\/[234]|[23]\/[34])(?![\d/])/g,
      (_all, whole?: string, part?: string) => String(Number(whole ?? 0) + FRACTIONS[part!]!),
    )
    .replace(/(?:(\d+)\s*)?quarts? d'heure/g, (_all, count?: string) => `${Number(count ?? 1) * 15} min`)
    .replace(/(?:(\d+)\s*)?demi[- ]heures?/g, (_all, count?: string) => `${Number(count ?? 1) * 30} min`)
    .replace(/(\d) d'heure/g, '$1 h')
    .replace(
      /entre (\d+(?:[.,]\d+)?(?:\s*\p{L}+(?:\s+et\s+(?:demie?|quart))?(?:\s*\d{1,2}(?:\s*(?:minutes?|min|mn))?)?)?) et /gu,
      '$1 à ',
    );

const NUMBER = String.raw`\d+(?:[.,]\d+)?`;
const UNIT = String.raw`(?:(?:heures?|h|minutes?|min|mn|secondes?|sec)(?!\p{L})|(?<=\d)'(?!\p{L}))`;
const BETWEEN = String.raw`(?:à|-|–|ou|\/)`;
const DURATION = new RegExp(String.raw`(?<![\p{L}\d.,/])(${NUMBER})(\s*${BETWEEN}\s*${NUMBER})?\s*(${UNIT})`, 'gu');
const LINKING = 'sans|sous|puis|dans|après|aux|mais|plus|moins|toujours|alors|doux|très';
const NOT_A_PART = String.raw`(?![\d/]|[.,]\d)(?!\s*(?:°|(?:g|kg|ml|cl|l|degrés|œufs|personnes)(?!\p{L})))(?!\s+(?!(?:${LINKING})(?!\p{L}))\p{L}+[sx](?!\p{L}))`;
const NOT_A_DURATION = new RegExp(
  String.raw`^\s*(?:\/|(?:par|chacune?)(?!\p{L})|\d+(?:[.,]\d+)?\s*(?:°|degrés)|moins\s+(?:(?:le|un)\s+)?(?:quart|demie|\d)|avant(?=\s*(?:$|[,)]|la fin|de servir)))`,
  'u',
);
const AFTER_HOURS = new RegExp(
  String.raw`^\.?\s*(?:et\s+)?(?:(?<half>demie?)|(?<quarter>quart)|(?<most>3 quarts?)|(?<share>0\.\d+)|(?<small>\d{1,2})\s*(?:minutes?|min|mn)(?!\p{L})|(?<bare>\d{2})${NOT_A_PART})`,
  'u',
);
const AFTER_MINUTES = new RegExp(
  String.raw`^\s*(?:et\s+)?(?:(?<half>demie?)|(?<small>\d{1,2})\s*(?:secondes?|sec|s)(?!\p{L})|(?<bare>\d{2})${NOT_A_PART})`,
  'u',
);
const NOT_WAITED = /(?:toutes les|tous les|chaque|vers)\s*$/;
const LONGEST = 12 * 3600;

const secondsIn = (unit: string): number => (unit.startsWith('h') ? 3600 : unit.startsWith('s') ? 1 : 60);

const partAfter = (text: string, size: number): { seconds: number; length: number } => {
  const found = (size === 3600 ? AFTER_HOURS : size === 60 ? AFTER_MINUTES : undefined)?.exec(text);
  if (!found) {
    return { seconds: 0, length: 0 };
  }
  const { half, quarter, most, share, small, bare } = found.groups!;
  const fraction = half ? 0.5 : quarter ? 0.25 : most ? 0.75 : Number(share ?? 0);
  return { seconds: fraction * size + (Number(small ?? bare ?? 0) * size) / 60, length: found[0].length };
};

const durationsIn = (sentence: string): number[] => {
  const text = written(sentence);
  if (text.includes('veille')) {
    return [];
  }
  const found: number[] = [];
  let read = 0;
  for (const match of text.matchAll(DURATION)) {
    if (match.index < read) {
      continue;
    }
    const size = secondsIn(match[3]!);
    const end = match.index + match[0].length;
    const part = partAfter(text.slice(end), size);
    read = end + part.length;
    const upper = new RegExp(String.raw`^\s*${BETWEEN}\s*${NUMBER}\s*${UNIT}`, 'u').exec(text.slice(read));
    if (upper) {
      read += upper[0].length;
      read += partAfter(text.slice(read), secondsIn(upper[0].replace(/[^a-z']+$/, '').replace(/^.*\d\s*/, ''))).length;
    }
    const seconds = Math.round(Number(match[1]!.replace(',', '.')) * size + (match[2] ? 0 : part.seconds));
    const waited = !NOT_WAITED.test(text.slice(0, match.index)) && !NOT_A_DURATION.test(text.slice(read));
    if (seconds > 0 && seconds <= LONGEST && waited) {
      found.push(seconds);
    }
  }
  return found;
};

export const durationsOf = (text: string): number[] => text.split(/[!?;\n]|\.(?=\s+\p{Lu}|\s*$)/u).flatMap(durationsIn);
