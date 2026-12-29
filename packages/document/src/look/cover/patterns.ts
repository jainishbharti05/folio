import type { CoverPalette, CoverPattern } from './cover';

export interface Canvas {
  width: number;
  height: number;
  /** Wide covers use larger motifs. */
  wide: boolean;
  palette: CoverPalette;
  seed: number;
  random: () => number;
}

type DrawPattern = (canvas: Canvas) => string;

export const DRAW_PATTERN: Record<CoverPattern, DrawPattern> = {
  wave: drawWaves,
  scallop: drawScallops,
  leaf: drawLeaves,
  tile: drawTiles,
};

function pick(random: () => number, colours: readonly [string, ...string[]]): string {
  return colours[Math.floor(random() * colours.length)] ?? colours[0];
}

/** Numbers from `start` up to but not including `end`. */
function* steps(start: number, end: number, step: number): Generator<number> {
  for (let value = start; value < end; value += step) yield value;
}

function drawWaves({ width, height, palette, seed }: Canvas): string {
  const [ground, main, soft, accent, paper] = palette;
  const colours = [main, accent, ground, soft, paper, main, ground, accent];
  const gap = height / 6.2;
  const margin = 20;
  const bottom = height + 40;

  return Array.from({ length: 14 }, (_, index) => {
    const row = index - 3;
    const top = row * gap + gap;
    const points = [...steps(-margin, width + margin + 1, 10)].map((x) => {
      const ripple = Math.sin(x / 41 + row * 1.25 + seed) * gap * 0.62;
      const swell = Math.sin(x / 97 + row * 0.7) * gap * 0.8;
      return `L${x} ${(top + ripple + swell).toFixed(1)}`;
    });
    const outline = `M${-margin} ${bottom}${points.join('')}L${width + margin} ${bottom}Z`;
    return `<path d="${outline}" fill="${colours[index % colours.length] ?? main}"/>`;
  }).join('');
}

function drawScallops({ width, height, wide, palette, random }: Canvas): string {
  const [ground, main, soft, accent, paper] = palette;
  const radius = wide ? 46 : 30;
  const shapes: string[] = [];
  let row = 0;
  for (const y of steps(radius / 2, height + radius * 2.5, radius / 2)) {
    for (const x of steps(row % 2 ? 0 : -radius, width + radius, radius * 2)) {
      const centre = `cx="${x}" cy="${y}"`;
      shapes.push(
        `<circle ${centre} r="${radius}" fill="${pick(random, [ground, main, soft])}" stroke="${paper}" stroke-width="1.6"/>`,
        `<circle ${centre} r="${radius * 0.62}" fill="none" stroke="${accent}" stroke-width="2.4"/>`,
        `<circle ${centre} r="${radius * 0.28}" fill="${accent}"/>`,
      );
    }
    row += 1;
  }
  return shapes.join('');
}

function drawLeaves({ width, height, wide, palette, random }: Canvas): string {
  const [ground, , soft, accent, paper] = palette;
  const size = wide ? 52 : 36;
  const n = (factor: number) => (size * factor).toFixed(1);
  const blade =
    `M0 ${n(-0.46)}C${n(0.34)} ${n(-0.12)} ${n(0.26)} ${n(0.3)} 0 ${n(0.46)}` +
    `C${n(-0.26)} ${n(0.3)} ${n(-0.34)} ${n(-0.12)} 0 ${n(-0.46)}Z`;
  const vein = `M0 ${n(-0.3)}V${n(0.4)}`;

  const shapes: string[] = [];
  let row = 0;
  for (const y of steps(size / 2, height + size, size * 0.82)) {
    const odd = row % 2 === 1;
    for (const x of steps(odd ? size / 2 : 0, width + size, size)) {
      const fill = random() > 0.82 ? accent : pick(random, [soft, paper]);
      shapes.push(
        `<g transform="translate(${x} ${y.toFixed(1)}) rotate(${odd ? 38 : -38})">` +
          `<path d="${blade}" fill="${fill}"/>` +
          `<path d="${vein}" stroke="${ground}" stroke-width="1.5"/></g>`,
      );
    }
    row += 1;
  }
  return shapes.join('');
}

function drawTiles({ width, height, wide, palette, random }: Canvas): string {
  const [ground, main, soft, accent, paper] = palette;
  const size = wide ? 52 : 36;
  const inner = size * 0.45;
  const quarter = (x: number, y: number, radius: number, fill: string) =>
    `<path d="M${x} ${y}h${radius}a${radius} ${radius} 0 0 1 ${-radius} ${radius}z" fill="${fill}"/>`;

  const shapes: string[] = [];
  for (const y of steps(0, height, size)) {
    for (const x of steps(0, width, size)) {
      const turn = Math.floor(random() * 4) * 90;
      const back = pick(random, [ground, main, soft, accent]);
      const front = pick(random, [paper, accent, soft]);
      shapes.push(
        `<g transform="rotate(${turn} ${x + size / 2} ${y + size / 2})">` +
          `<rect x="${x}" y="${y}" width="${size + 0.5}" height="${size + 0.5}" fill="${back}"/>` +
          `${quarter(x, y, size, front)}${quarter(x, y, inner, back)}</g>`,
      );
    }
  }
  return shapes.join('');
}
