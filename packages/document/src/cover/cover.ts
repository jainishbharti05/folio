import { z } from 'zod';

export const COVER_PATTERNS = ['wave', 'scallop', 'leaf', 'tile'] as const;
export type CoverPattern = (typeof COVER_PATTERNS)[number];

/** From dark to light: ground, main, soft, accent, paper. */
export type CoverPalette = readonly [string, string, string, string, string];

export const COVER_PALETTES: readonly CoverPalette[] = [
  ['#123F35', '#1C6650', '#4E9C7F', '#E9B949', '#F3E9D2'],
  ['#1D3557', '#2F5D8C', '#7FB0CF', '#F2C6B4', '#F6EFE6'],
  ['#6B2B22', '#B4513A', '#E08E5B', '#F4D6A0', '#FAF0DC'],
  ['#4A2545', '#8B3A62', '#D4839A', '#F1C9C0', '#F8ECE4'],
  ['#3C3A6E', '#6A67AE', '#A9A6D8', '#F0D58C', '#F3F0EC'],
  ['#5A4300', '#A97B12', '#DDB44B', '#6FA08F', '#F4EEDB'],
];

const MAX_SEED = 9999;

/** A few bytes from which every device draws the same cover. */
export const coverSchema = z.object({
  pattern: z.enum(COVER_PATTERNS),
  palette: z
    .number()
    .int()
    .min(0)
    .max(COVER_PALETTES.length - 1),
  seed: z.number().int().min(0).max(MAX_SEED),
});
export type Cover = z.infer<typeof coverSchema>;

export const DEFAULT_COVER: Cover = { pattern: 'wave', palette: 0, seed: 4 };

/** `random` returns a number from 0 up to but not including 1, like Math.random. */
export function randomCover(random: () => number): Cover {
  return {
    pattern: COVER_PATTERNS[Math.floor(random() * COVER_PATTERNS.length)] ?? DEFAULT_COVER.pattern,
    palette: Math.floor(random() * COVER_PALETTES.length),
    seed: Math.floor(random() * (MAX_SEED + 1)),
  };
}
