import { describe, expect, it } from 'vitest';
import { drawGroups, similarGroups } from './similar-practice.js';

/** The rows as they are collected, read as the pairs the deck stores them as */
function pairsFrom(rows: string[][]): [string, string][] {
  const pairs: [string, string][] = [];
  for (const row of rows) {
    for (let i = 0; i < row.length; i++) {
      for (let j = i + 1; j < row.length; j++) {
        pairs.push(row[i] < row[j] ? [row[i], row[j]] : [row[j], row[i]]);
      }
    }
  }
  return pairs;
}

describe('similarGroups', () => {
  it('puts a character with everything it is taken for', () => {
    expect(similarGroups(pairsFrom([['己', '已']]))).toEqual([['己', '已']]);
  });

  it('joins rows that share a character, so no partner is left outside', () => {
    // 伯 is confused with 旦 on one row and with 怕 on another: a round holding 伯 holds both
    const groups = similarGroups(
      pairsFrom([
        ['但', '伯', '旦'],
        ['伯', '怕', '拍'],
      ])
    );
    expect(groups).toHaveLength(1);
    expect([...groups[0]].sort()).toEqual(['伯', '但', '怕', '拍', '旦']);
  });

  it('keeps rows that share nothing apart', () => {
    const groups = similarGroups(
      pairsFrom([
        ['己', '已'],
        ['手', '毛'],
      ])
    );
    expect(groups).toEqual([
      ['己', '已'],
      ['手', '毛'],
    ]);
  });

  it('orders a group by how it was reached, keeping paired characters together', () => {
    // 治 pairs with 洽, 洽 with 浴, 浴 with 俗 — a chain, and it comes out in that order
    const groups = similarGroups(
      pairsFrom([
        ['治', '洽'],
        ['洽', '浴'],
        ['浴', '俗'],
      ])
    );
    expect(groups).toEqual([['治', '洽', '浴', '俗']]);
  });
});

describe('drawGroups', () => {
  const groups = [
    ['己', '已'],
    ['真', '直', '具'],
    ['手', '毛'],
  ];

  it('fills the count a whole group at a time', () => {
    expect(drawGroups(5, groups)).toEqual(['己', '已', '真', '直', '具']);
  });

  it('passes over a group it cannot fit and takes the next that can', () => {
    // Four asked for: the first pair fits, the three that follow do not, the last pair does
    expect(drawGroups(4, groups)).toEqual(['己', '已', '手', '毛']);
  });

  it('asks half of no group, so a count can be left unfilled', () => {
    expect(drawGroups(4, groups.slice(0, 2))).toEqual(['己', '已']);
  });

  it('takes an oversized first group anyway, half a group teaching nothing', () => {
    expect(drawGroups(2, groups.slice(1))).toEqual(['真', '直', '具']);
  });
});
