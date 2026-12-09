export const JAPANESE_DIGIT_MAP: Record<string, number> = {
  〇: 0,
  一: 1,
  二: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
  七: 7,
  八: 8,
  九: 9,
};

const POSITIONAL_UNITS: Record<string, number> = {
  十: 10,
  百: 100,
  千: 1_000,
};

const BIG_UNIT_VALUES: Record<string, number> = {
  万: 1e4,
  億: 1e8,
  兆: 1e12,
};

const DIGITS = ["", ...Object.keys(JAPANESE_DIGIT_MAP).slice(1)];
const UNITS = ["", ...Object.keys(POSITIONAL_UNITS)];
const BIG_UNITS = ["", ...Object.keys(BIG_UNIT_VALUES)];

export const KANJI_BIG_UNITS = Object.keys(BIG_UNIT_VALUES).join("");
export const KANJI_UNITS = `${Object.keys(POSITIONAL_UNITS).join("")}${KANJI_BIG_UNITS}`;
export const KANJI_NUMS = `${Object.keys(JAPANESE_DIGIT_MAP).join("")}${KANJI_UNITS}`;
export const KANJI_NUM_REGEX = new RegExp(`[${KANJI_NUMS}]`);

/**
 * Converts an Arabic numeral to a Japanese numeral string.
 * @param num The Arabic numeral (e.g., 123)
 * @returns The Japanese numeral string (e.g., "百二十三")
 */
export function arabicToJapanese(num: number): string {
  if (num === 0) return "〇";

  let result = "";
  let i = 0;
  while (num > 0) {
    let chunk = num % 10_000;
    let chunkStr = "";
    let j = 0;
    while (chunk > 0) {
      const d = chunk % 10;
      if (d) {
        const digitPart = d === 1 && j > 0 ? "" : (DIGITS[d] ?? "");
        chunkStr = digitPart + (UNITS[j] ?? "") + chunkStr;
      }
      chunk = Math.floor(chunk / 10);
      j++;
    }
    if (chunkStr) result = chunkStr + (BIG_UNITS[i] ?? "") + result;
    num = Math.floor(num / 10_000);
    i++;
  }
  return result;
}

/**
 * Converts a Japanese numeral string to an Arabic numeral.
 * @param kanji The Japanese numeral string (e.g., "百二十三")
 * @returns The numeric value (e.g., 123)
 */
export function japaneseToArabic(kanji: string): number {
  let total = 0;
  let section = 0;
  let number = 0;

  for (const ch of kanji) {
    const digit = JAPANESE_DIGIT_MAP[ch];
    const posUnit = POSITIONAL_UNITS[ch];
    const bigUnit = BIG_UNIT_VALUES[ch];
    if (digit !== undefined) {
      number = digit;
    } else if (posUnit !== undefined) {
      section += (number || 1) * posUnit;
      number = 0;
    } else if (bigUnit !== undefined) {
      total += (section + number || 1) * bigUnit;
      section = number = 0;
    }
  }
  return total + section + number;
}
