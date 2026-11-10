import { describe, it, expect } from 'vitest';
import {
  splitPinyin,
  toNumberedPinyin,
  normalizePinyin,
  normalizePinyinInput,
  pinyinMatches,
  splitPinyinQuery,
  validatePinyin,
} from '../../shared/pinyin.js';

/** What a query comes apart into, as syllables with their tone where one was given */
function query(input: string): string {
  return splitPinyinQuery(input)
    .map((token) => token.base + (token.tone ?? ''))
    .join(' ');
}

describe('toNumberedPinyin', () => {
  it('converts single syllable with tone 1', () => {
    expect(toNumberedPinyin('mā')).toBe('ma1');
    expect(toNumberedPinyin('hē')).toBe('he1');
    expect(toNumberedPinyin('chī')).toBe('chi1');
  });

  it('converts single syllable with tone 2', () => {
    expect(toNumberedPinyin('má')).toBe('ma2');
    expect(toNumberedPinyin('shí')).toBe('shi2');
    expect(toNumberedPinyin('hái')).toBe('hai2');
  });

  it('converts single syllable with tone 3', () => {
    expect(toNumberedPinyin('mǎ')).toBe('ma3');
    expect(toNumberedPinyin('hǎo')).toBe('hao3');
    expect(toNumberedPinyin('nǐ')).toBe('ni3');
  });

  it('converts single syllable with tone 4', () => {
    expect(toNumberedPinyin('mà')).toBe('ma4');
    expect(toNumberedPinyin('shì')).toBe('shi4');
    expect(toNumberedPinyin('dà')).toBe('da4');
  });

  it('handles neutral tone (no tone mark)', () => {
    expect(toNumberedPinyin('ma')).toBe('ma');
    expect(toNumberedPinyin('de')).toBe('de');
  });

  it('converts multiple syllables', () => {
    expect(toNumberedPinyin('nǐ hǎo')).toBe('ni3hao3');
    expect(toNumberedPinyin('zhōng guó')).toBe('zhong1guo2');
    expect(toNumberedPinyin('xué shēng')).toBe('xue2sheng1');
  });

  it('handles ü vowel and converts to v', () => {
    expect(toNumberedPinyin('lǖ')).toBe('lv1');
    expect(toNumberedPinyin('lǘ')).toBe('lv2');
    expect(toNumberedPinyin('lǚ')).toBe('lv3');
    expect(toNumberedPinyin('lǜ')).toBe('lv4');
    expect(toNumberedPinyin('nǚ')).toBe('nv3');
    expect(toNumberedPinyin('jué')).toBe('jue2');
  });

  it('converts to lowercase', () => {
    expect(toNumberedPinyin('MĀ')).toBe('ma1');
    expect(toNumberedPinyin('Nǐ Hǎo')).toBe('ni3hao3');
  });

  it('handles complex syllables', () => {
    expect(toNumberedPinyin('zhuāng')).toBe('zhuang1');
    expect(toNumberedPinyin('shuǐ')).toBe('shui3');
    expect(toNumberedPinyin('chuáng')).toBe('chuang2');
  });

  it('handles mixed tones in phrase', () => {
    expect(toNumberedPinyin('wǒ ài nǐ')).toBe('wo3ai4ni3');
    expect(toNumberedPinyin('zài jiàn')).toBe('zai4jian4');
  });
});

describe('splitPinyin', () => {
  it('splits basic multi-syllable words', () => {
    expect(splitPinyin('nǐhǎo')).toBe('nǐ hǎo');
    expect(splitPinyin('zhōngguó')).toBe('zhōng guó');
    expect(splitPinyin('xuéshēng')).toBe('xué shēng');
    expect(splitPinyin('lǎoshī')).toBe('lǎo shī');
    expect(splitPinyin('péngyǒu')).toBe('péng yǒu');
  });

  it('returns already-spaced pinyin as-is', () => {
    expect(splitPinyin('gè rén')).toBe('gè rén');
    expect(splitPinyin('nǐ hǎo')).toBe('nǐ hǎo');
  });

  it('gives r to next syllable when followed by a vowel', () => {
    expect(splitPinyin('gèrén')).toBe('gè rén');
    expect(splitPinyin('rènshi')).toBe('rèn shi');
  });

  it('keeps er final when r is not followed by a vowel', () => {
    expect(splitPinyin('ér')).toBe('ér');
    expect(splitPinyin('értóng')).toBe('ér tóng');
  });

  it('backtracks when greedy match leaves invalid remainder', () => {
    expect(splitPinyin('nǚér')).toBe('nǚ ér');
  });

  it('gives n to next syllable when followed by a vowel', () => {
    expect(splitPinyin('zhīdào')).toBe('zhī dào');
  });

  it('keeps erhua r as suffix, not breaking the preceding syllable', () => {
    expect(splitPinyin('yīdiǎnr')).toBe('yī diǎn r');
    expect(splitPinyin('nàr')).toBe('nà r');
  });

  /**
   * Only some finals can carry a syllable with no initial. "ui" is not one of them — that sound
   * alone is written "wei" — so the split has to back off rather than leave one standing.
   */
  it('does not take a final that cannot stand alone for a syllable', () => {
    expect(splitPinyin('zhēnguì')).toBe('zhēn guì');
    expect(splitPinyin('zhengui')).toBe('zhen gui');
    expect(splitPinyin('xīnguì')).toBe('xīn guì');
    expect(splitPinyin('jìnguò')).toBe('jìn guò');
  });

  it('keeps a tone digit with the syllable it follows', () => {
    expect(splitPinyin('zhen1gui4')).toBe('zhen1 gui4');
    expect(splitPinyin('zhengui4')).toBe('zhen gui4');
    expect(splitPinyin('ni3hao3')).toBe('ni3 hao3');
  });

  it('keeps a syllable it cannot read past, rather than shedding it', () => {
    expect(splitPinyin('dì-yī')).toBe('dì - yī');
  });
});

describe('splitPinyinQuery', () => {
  it('splits where splitPinyin splits, a final that cannot stand alone included', () => {
    expect(query('zhengui')).toBe('zhen gui');
    expect(query('keneng')).toBe('ke neng');
    expect(query('banguanshi')).toBe('ban guan shi');
    expect(query('gèrén')).toBe('ge4 ren2');
  });

  it('reads tone digits, spaced or not', () => {
    expect(query('zhen1gui4')).toBe('zhen1 gui4');
    expect(query('xiangxin4')).toBe('xiang xin4');
    expect(query('zhong1 guo2')).toBe('zhong1 guo2');
  });
});

describe('validatePinyin', () => {
  it('accepts what splits into syllables, run together or not', () => {
    for (const input of ['zhengui', 'zhēnguì', 'zhen1gui4', 'fànguǎn', 'nèiróng', 'gèrén']) {
      expect(validatePinyin(input), input).toBe(true);
    }
  });

  it('accepts erhua, where the r could not be a syllable of its own', () => {
    expect(validatePinyin('yi1dian3r')).toBe(true);
    expect(validatePinyin('nàr')).toBe(true);
  });

  it('rejects what is not pinyin', () => {
    for (const input of ['xyz', 'ui', 'zhq', '']) {
      expect(validatePinyin(input), input).toBe(false);
    }
  });
});

describe('normalizePinyinInput', () => {
  it('converts unspaced numbered pinyin without adding spaces', () => {
    expect(normalizePinyinInput('huo3che1zhan4')).toBe('huǒchēzhàn');
    expect(normalizePinyinInput('ni3hao3')).toBe('nǐhǎo');
    expect(normalizePinyinInput('zhong1guo2')).toBe('zhōngguó');
  });

  it('converts spaced numbered pinyin preserving spaces', () => {
    expect(normalizePinyinInput('huo3 che1 zhan4')).toBe('huǒ chē zhàn');
    expect(normalizePinyinInput('zhong1 guo2')).toBe('zhōng guó');
  });

  it('preserves partial spacing between tokens', () => {
    expect(normalizePinyinInput('huo3che1 zhan4')).toBe('huǒchē zhàn');
  });

  it('passes through tone-marked pinyin via splitPinyin', () => {
    expect(normalizePinyinInput('nǐhǎo')).toBe('nǐ hǎo');
    expect(normalizePinyinInput('nǐ hǎo')).toBe('nǐ hǎo');
  });
});

describe('erhua normalization', () => {
  it('accepts numbered erhua input for tone-marked expected', () => {
    expect(pinyinMatches('yi1dian3r', 'yīdiǎnr')).toBe(true);
    expect(pinyinMatches('na4r', 'nàr')).toBe(true);
  });
});

describe('ü in numbered pinyin', () => {
  /**
   * A ü with a tone mark of its own goes through the tone table as v. The ü of lüè has no mark —
   * the tone sits on the e — and was being left alone, then dropped by the ASCII filter, so the
   * answer it was matched against had no ü in it at all.
   */
  it('writes a ü as v, marked or not', () => {
    expect(toNumberedPinyin('lüè')).toBe('lve4');
    expect(toNumberedPinyin('cèlüè')).toBe('ce4lve4');
    expect(toNumberedPinyin('lǜ')).toBe('lv4');
    expect(toNumberedPinyin('nǚ')).toBe('nv3');
  });

  it('accepts either spelling of it as an answer', () => {
    expect(pinyinMatches('lve4', 'lüè')).toBe(true);
    expect(pinyinMatches('lüe4', 'lüè')).toBe(true);
    expect(pinyinMatches('ce4lve4', 'cèlüè')).toBe(true);
  });

  it('no longer takes a u for a ü', () => {
    expect(pinyinMatches('lue4', 'lüè')).toBe(false);
    expect(pinyinMatches('ce4le4', 'cèlüè')).toBe(false);
  });
});

describe('pinyinMatches', () => {
  it('matches numbered input against tone-marked expected', () => {
    expect(pinyinMatches('ge4ren2', 'gèrén')).toBe(true);
    expect(pinyinMatches('ni3hao3', 'nǐhǎo')).toBe(true);
    expect(pinyinMatches('zhong1guo2', 'zhōngguó')).toBe(true);
  });

  it('matches tone-marked input against tone-marked expected', () => {
    expect(pinyinMatches('gèrén', 'gè rén')).toBe(true);
  });

  it('rejects incorrect tones', () => {
    expect(pinyinMatches('ge4ren3', 'gèrén')).toBe(false);
  });
});
