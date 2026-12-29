import { COVER_PALETTES, type Cover } from './cover';
import { DRAW_PATTERN } from './patterns';

/**
 * Draws a cover as SVG. The same cover always gives the same picture, in the browser
 * and on the server. Only numbers and fixed colours reach the markup, never user text.
 */
export function renderCover(cover: Cover, shape: 'card' | 'wide'): string {
  const wide = shape === 'wide';
  const width = wide ? 1200 : 260;
  const height = wide ? 260 : 180;
  const palette = COVER_PALETTES[cover.palette];
  if (!palette) throw new RangeError(`There is no palette ${cover.palette}.`);

  const content = DRAW_PATTERN[cover.pattern]({
    width,
    height,
    wide,
    palette,
    seed: cover.seed,
    random: seededRandom(cover.seed),
  });
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" ` +
    `preserveAspectRatio="xMidYMid slice"><rect width="${width}" height="${height}" ` +
    `fill="${palette[1]}"/>${content}</svg>`
  );
}

/** A linear congruential generator. Good enough for patterns, and the same everywhere. */
function seededRandom(seed: number): () => number {
  let state = seed * 9301 + 7;
  return () => {
    state = (state * 9301 + 49297) % 233280;
    return state / 233280;
  };
}
