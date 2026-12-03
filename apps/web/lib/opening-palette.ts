/**
 * The Laboratory's opening palette. It is set by hand, not drawn by a rule, so nothing that shows it
 * names the rule that happened to be selected. Recognised by its colours, because a name can be changed.
 */
export const OPENING_PALETTE: [number, number, number][] = [
  [0.885, 0, 0],
  [0.762, 0.007, 174],
  [0.535, 0.001, 17],
  [0.64, 0.253, 349],
  [0.664, 0.262, 354],
];

/** True for the opening palette as stored or as read back from the address (four decimals). */
export function isOpeningPalette(palette: readonly (readonly number[])[]): boolean {
  return (
    palette.length === OPENING_PALETTE.length &&
    palette.every((c, i) => c.every((v, j) => Math.abs(v - OPENING_PALETTE[i]![j]!) < 1e-4))
  );
}

/** The line under a saved palette's name: its rule and seed, or that it is the hand-set opening palette. */
export function paletteLine(p: {
  palette: readonly (readonly number[])[];
  structure: string;
  seed: number;
}): string {
  const head = isOpeningPalette(p.palette)
    ? 'opening palette, set by hand'
    : `${p.structure} · seed ${p.seed}`;
  return `${head} · ${p.palette.length} roles`;
}
