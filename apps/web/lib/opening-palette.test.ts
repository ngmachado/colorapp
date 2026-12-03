import { describe, expect, test } from 'vitest';
import { isOpeningPalette, OPENING_PALETTE, paletteLine } from './opening-palette';

describe('opening palette', () => {
  test('is recognised as stored and as read back from the address', () => {
    expect(isOpeningPalette(OPENING_PALETTE)).toBe(true);
    const fromAddress = OPENING_PALETTE.map((c) => c.map((v) => Number(v.toFixed(4))));
    expect(isOpeningPalette(fromAddress)).toBe(true);
  });

  test('a drawn or edited palette is not the opening palette', () => {
    expect(isOpeningPalette(OPENING_PALETTE.slice(0, 4))).toBe(false);
    const edited = OPENING_PALETTE.map((c, i) => (i === 3 ? [c[0], c[1], 120] : c));
    expect(isOpeningPalette(edited)).toBe(false);
  });

  test('its line says it was set by hand and names no rule', () => {
    const line = paletteLine({ palette: OPENING_PALETTE, structure: 'triadic', seed: 4027 });
    expect(line).toBe('opening palette, set by hand · 5 roles');
    expect(line).not.toContain('triadic');
  });

  test('any other palette keeps its rule and seed', () => {
    const drawn = [
      [0.52, 0.106, 6.43],
      [0.19, 0.104, 126.43],
      [0.5, 0.232, 246.43],
    ];
    expect(paletteLine({ palette: drawn, structure: 'triadic', seed: 4028 })).toBe(
      'triadic · seed 4028 · 3 roles',
    );
  });
});
