/**
 * Colours are stored by name, so each theme can use a shade that is easy to read.
 * There is no blue: in Folio, blue means "only on this device".
 */
export const HIGHLIGHT_COLORS = ['yellow', 'green', 'pink', 'orange', 'violet'] as const;
export type HighlightColor = (typeof HIGHLIGHT_COLORS)[number];

export const TEXT_COLORS = ['red', 'orange', 'gold', 'green', 'pink', 'violet'] as const;
export type TextColor = (typeof TEXT_COLORS)[number];

/** The value if it is one of the choices, otherwise null. For attributes in pasted HTML. */
export function oneOf<Choice extends string>(
  choices: readonly Choice[],
  value: string | null,
): Choice | null {
  return choices.find((choice) => choice === value) ?? null;
}
