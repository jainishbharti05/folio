/** The colours that tell people apart, from the text colours. Blue and red mean other things. */
export const PERSON_COLORS = ['violet', 'pink', 'orange', 'green', 'gold'] as const;
export type PersonColor = (typeof PERSON_COLORS)[number];

/** The same person has the same colour everywhere, without anyone having to agree on it. */
export function personColor(personId: string): PersonColor {
  let hash = 0;
  for (const letter of personId) hash = (hash * 31 + letter.charCodeAt(0)) >>> 0;
  return PERSON_COLORS[hash % PERSON_COLORS.length] ?? PERSON_COLORS[0];
}
