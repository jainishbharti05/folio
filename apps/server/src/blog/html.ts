/** Markup that is safe to put into a page. Only `html` and `text` make it. */
export type Html = string & { readonly isHtml: unique symbol };

const ESCAPES: Readonly<Record<string, string>> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export function text(value: string): Html {
  return value.replace(/[&<>"']/g, (character) => ESCAPES[character] ?? '') as Html;
}

/** For markup that this server makes itself, such as a cover. Never for anything from a note. */
export function trusted(markup: string): Html {
  return markup as Html;
}

export function join(parts: readonly Html[]): Html {
  return parts.join('') as Html;
}

type Attributes = Readonly<Record<string, string | number | boolean | null | undefined>>;

const WITHOUT_END = new Set(['base', 'br', 'hr', 'img', 'link', 'meta']);

/** An attribute that is false, null or undefined is left out. True leaves out only its value. */
export function html(name: string, attributes: Attributes = {}, ...content: Html[]): Html {
  const written = Object.entries(attributes).flatMap(([key, value]) => {
    if (value === false || value === null || value === undefined) return [];
    return value === true ? [` ${key}`] : [` ${key}="${text(String(value))}"`];
  });
  const start = `<${name}${written.join('')}>`;
  return (WITHOUT_END.has(name) ? start : `${start}${join(content)}</${name}>`) as Html;
}
