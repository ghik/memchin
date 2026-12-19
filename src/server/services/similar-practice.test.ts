import { describe, expect, it } from 'vitest';
import { drawGroups } from './similar-practice.js';

/** The rows as they are collected, read as the pairs the deck stores them as */
function neighboursOf(rows: string[][]): (hanzi: string) => string[] {
  return (hanzi) => {
    const partners = new Set<string>();
    for (const row of rows) {
      if (row.includes(hanzi)) {
        for (const member of row) {
          if (member !== hanzi) {
            partners.add(member);
          }
        }
      }
    }
    return [hanzi, ...partners];
  };
}

describe('drawGroups', () => {
  const rows = [
    ['己', '已'],
    ['真', '直', '具'],
    ['手', '毛'],
  ];
  const groupOf = neighboursOf(rows);

  it('takes a character together with what it is taken for', () => {
    expect(drawGroups(10, ['己'], groupOf)).toEqual(['己', '已']);
  });

  it('fills the count a whole group at a time', () => {
    expect(drawGroups(5, ['己', '真', '手'], groupOf)).toEqual(['己', '已', '真', '直', '具']);
  });

  it('stops before a group it cannot fit, rather than asking half of one', () => {
    // Four asked for: the pair fits, the three that follow do not, and the pair after them does
    expect(drawGroups(4, ['己', '真', '手'], groupOf)).toEqual(['己', '已']);
  });

  it('takes an oversized first group anyway, a round of half a group teaching nothing', () => {
    expect(drawGroups(2, ['真'], groupOf)).toEqual(['真', '直', '具']);
  });

  it('asks a character once, with the group it came in', () => {
    // 直 is drawn with 真, so its own turn as a start adds nothing and is passed over
    expect(drawGroups(10, ['真', '直', '手'], groupOf)).toEqual(['真', '直', '具', '手', '毛']);
  });

  it('passes over a character with nothing left to contrast it with', () => {
    const lonely = (hanzi: string) => [hanzi];
    expect(drawGroups(10, ['己', '真'], lonely)).toEqual([]);
  });
});
