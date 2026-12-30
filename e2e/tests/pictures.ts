import sharp from 'sharp';

/** A photo that says where it was taken, as phones make them. */
export function takePhoto(): Promise<Buffer> {
  return sharp({ create: { width: 1200, height: 800, channels: 3, background: '#4a7c59' } })
    .jpeg()
    .withExif({ IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '12/1 58/1 0/1' } })
    .toBuffer();
}

/** A striped awning over crates, so there is something to look at. */
export function drawMarket(): Promise<Buffer> {
  const stripes = Array.from({ length: 12 }, (_, index) => {
    const fill = index % 2 ? '#f4ead7' : '#b8443a';
    return `<path d="M${index * 100} 0h100v230a50 40 0 0 1-100 0z" fill="${fill}"/>`;
  });
  const crates = Array.from({ length: 5 }, (_, index) => {
    const fruit = ['#d4553a', '#e0a63a', '#6f9a4a', '#8a4a6b', '#d4793a'][index];
    const circles = Array.from(
      { length: 6 },
      (_, at) => `<circle cx="${70 + index * 220 + at * 32}" cy="540" r="26" fill="${fruit}"/>`,
    );
    return `${circles.join('')}<rect x="${40 + index * 220}" y="545" width="205" height="110" fill="#a8794b"/>`;
  });
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800">
    <rect width="1200" height="800" fill="#cfdde0"/><rect y="640" width="1200" height="160" fill="#8d8a80"/>
    ${crates.join('')}${stripes.join('')}</svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}
