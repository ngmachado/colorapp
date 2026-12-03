import { describe, expect, it } from 'vitest';
import { colour, convert, toHex } from '@sca/colour-engine';
import {
  paletteParam,
  parsePairs,
  parsePalette,
  parseStateExtras,
  quantizePalette,
  stateParams,
  type Oklch,
} from './palette-param';

describe('palette state in the address', () => {
  it('round-trips names with commas, locks, records and intended pairs', () => {
    const state = {
      palette: [
        [0.5, 0.1, 20],
        [0.7, 0.2, 200],
      ] as [number, number, number][],
      structure: 'complementary',
      seed: 7,
      locked: [true, false],
      labels: ['red, warm', null],
      sourceIds: ['css-rebeccapurple-srgb', null],
      weights: [7, 3],
      pairs: [[0, 1]] as [number, number][],
    };
    const sp = Object.fromEntries(new URLSearchParams(stateParams(state)));
    expect(sp.pairs).toBe('0-1');
    expect(parsePalette(sp.palette)).toEqual(state.palette);
    expect(parseStateExtras(2, sp)).toEqual({
      locked: [true, false],
      labels: ['red, warm', null],
      sourceIds: ['css-rebeccapurple-srgb', null],
      weights: [7, 3],
      pairs: [[0, 1]],
    });
  });
  it('ignores malformed extras', () => {
    expect(parseStateExtras(2, { locks: 'xy', names: '{not json', records: 'a' })).toEqual({
      locked: [false, false],
      labels: [null, null],
      sourceIds: ['a', null],
      weights: [1, 1],
      pairs: [],
    });
  });
  it('drops pairs that name a missing column, the same column twice, or repeat', () => {
    expect(parsePairs('0-1,1-0,2-0,1-1,0-1,x-y', 2)).toEqual([
      [0, 1],
      [1, 0],
    ]);
    expect(
      stateParams({ palette: [[0.5, 0, 0]], structure: 'free-form', seed: 1, pairs: [] }),
    ).not.toContain('pairs');
  });
});

it('defaults old palettes and malformed area weights to equal areas', () => {
  for (const weights of [undefined, '0,2', '-1,2', 'NaN,2', '101,2', '1.5,2', '7', '7,2,1']) {
    expect(parseStateExtras(2, { weights }).weights).toEqual([1, 1]);
  }
});

describe('palette precision', () => {
  // A drawn palette from the Library test that reopened with #7b003f as #7b0040 before quantizing.
  const drawn: Oklch[] = [
    [0.4206734512, 0.1823418831, 4.1267734],
    [0.6634129981, 0.2398812216, 352.98112],
    [0.9172344105, 0.0612398123, 355.40122],
    [0.3402276531, 0.1366122872, 352.50051],
    [0.5791223377, 0.2711092843, 339.12002],
  ];

  it('keeps four decimals and returns the same array when nothing changes', () => {
    const q = quantizePalette(drawn);
    expect(q[0]).toEqual([0.4207, 0.1823, 4.1268]);
    expect(quantizePalette(q)).toBe(q);
  });

  it('turns a hue that rounds up to 360 into 0', () => {
    expect(
      quantizePalette([
        [0.5, 0.1, 359.99996],
        [0.5, 0.1, 10],
      ])[0]![2],
    ).toBe(0);
  });

  it('reopens from the address to exactly the colours shown', () => {
    const shown = quantizePalette(drawn);
    const reopened = parsePalette(paletteParam(shown))!;
    const hex = (p: Oklch[]) => p.map((c) => toHex(convert(colour('oklch', c), 'srgb')));
    expect(reopened).toEqual(shown);
    expect(hex(reopened)).toEqual(hex(shown));
  });
});
