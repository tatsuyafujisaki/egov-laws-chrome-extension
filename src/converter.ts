import {
  JAPANESE_DIGIT_MAP,
  japaneseToArabic,
  KANJI_BIG_UNITS,
  KANJI_NUMS,
  KANJI_UNITS,
} from "./numeral-converter.ts";

const KANJI_NUMS_DOT = `${KANJI_NUMS}・`;
const KANJI_UNIT_REGEX = new RegExp(`[${KANJI_UNITS}]`);

interface ConversionRule {
  pattern: RegExp;
  replace: (match: string, p1: string, p2: string) => string;
}

const rules: ConversionRule[] = [
  // Fractions: 三分の二 -> 2/3
  {
    pattern: new RegExp(`([${KANJI_NUMS}]+)分の([${KANJI_NUMS}]+)`, "g"),
    replace: (_, d, n) => `${fmt(n)}/${fmt(d)}`,
  },
  // Units with commas
  ...[
    "円",
    "年",
    "月",
    "日",
    "人",
    "割",
    "週",
    "期",
    "親等",
    "個",
    "歳",
    "犯",
    "回",
    "以上",
    "メートル",
    "キロメートル",
    "センチメートル",
    "ミリメートル",
  ].map((unit) => ({
    pattern: new RegExp(`([${KANJI_NUMS_DOT}]+)${unit}`, "g"),
    replace: (_: string, n: string) => `${fmt(n)}${unit}`,
  })),
  // Percentage
  {
    pattern: new RegExp(`([${KANJI_NUMS_DOT}]+)パーセント`, "g"),
    replace: (_, n) => `${fmt(n)}%`,
  },
  // Special handling for 箇月
  {
    pattern: new RegExp(`([${KANJI_NUMS}]+)箇月`, "g"),
    replace: (_, n) => `${fmt(n)}か月`,
  },
  // Ordinals (no commas for article numbers usually)
  {
    pattern: new RegExp(
      `第([${KANJI_NUMS}]+)(?![${KANJI_NUMS}])(?!取得者|債務者|者|方|般)`,
      "g",
    ),
    replace: (_, n) => `第${convertString(n)}`,
  },
  {
    pattern: new RegExp(
      `前([${KANJI_NUMS}]+)(?![${KANJI_NUMS}])(?!方|般)`,
      "g",
    ),
    replace: (_, n) => `前${convertString(n)}`,
  },
  {
    pattern: new RegExp(
      `([条項章節款目\\d])((?:の[${KANJI_NUMS}]+)+)(?![${KANJI_NUMS}])(?!方|般)`,
      "g",
    ),
    replace: (_: string, prefix: string, branches: string) =>
      prefix +
      branches.replace(
        new RegExp(`の([${KANJI_NUMS}]+)`, "g"),
        (__: string, n: string) => `の${convertString(n)}`,
      ),
  },
  // Large numbers without specific unit suffix (e.g. 二十万)
  {
    pattern: new RegExp(
      `[${KANJI_NUMS}]+([${KANJI_BIG_UNITS}])[${KANJI_NUMS}]*`,
      "g",
    ),
    replace: (match) => {
      const val = japaneseToArabic(match);
      return Number.isNaN(val) ? match : val.toLocaleString("ja-JP");
    },
  },
];

function fmt(kanji: string): string {
  const converted = convertString(kanji);
  const num = Number(converted);
  return Number.isNaN(num) ? converted : num.toLocaleString("ja-JP");
}

export function convertJapaneseNumeralToNumber(text: string): string {
  let result = text;
  for (const rule of rules) {
    result = result.replace(rule.pattern, rule.replace);
  }
  // Final cleanup for any missed 箇月
  return result.replaceAll("箇月", "か月");
}

function mapDigits(str: string): string {
  return Array.from(str, (c) => String(JAPANESE_DIGIT_MAP[c] ?? c)).join("");
}

function convertString(str: string): string {
  const [intPart = "", ...fracParts] = str.split("・");
  const convertedInt = KANJI_UNIT_REGEX.test(intPart)
    ? String(japaneseToArabic(intPart))
    : mapDigits(intPart);
  if (fracParts.length === 0) return convertedInt;
  return [convertedInt, ...fracParts.map(mapDigits)].join(".");
}
