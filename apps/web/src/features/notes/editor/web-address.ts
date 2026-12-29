/** Turns what people type into a link: `folio.app` becomes `https://folio.app`. */
export function toWebAddress(typed: string): string {
  const text = typed.trim();
  if (text === '' || /^([a-z][a-z\d+.-]*:|[/#])/i.test(text)) return text;
  if (/^[^\s/@]+@[^\s/@]+\.[^\s/@]+$/.test(text)) return `mailto:${text}`;
  return `https://${text}`;
}
