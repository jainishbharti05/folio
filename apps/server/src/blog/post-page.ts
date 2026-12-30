import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { renderCover, type NoteLook } from '@folio/document';
import { html, join, text, trusted, type Html } from './html';
import { renderIcon } from './icons';
import { FONT_STYLES } from './post-fonts';

interface PageText {
  title: string;
  look: NoteLook;
  body: Html;
}

export interface PostPage extends PageText {
  /** The first words, for link previews. */
  description: string;
  author: string;
  publishedAt: Date;
  /** Null for the first version. */
  updatedAt: Date | null;
  /** The full address of the post. */
  address: string;
  /** The full address of the first image. */
  picture: string | null;
  /** Shown inside the app, where a link must not replace it. */
  isPreview?: boolean;
}

const read = (address: string) =>
  readFileSync(address.startsWith('file:') ? fileURLToPath(address) : address, 'utf8');

/** Inline, so the first answer is enough to show the text. */
const STYLES = [
  FONT_STYLES,
  ...['tokens', 'content', 'drawing'].map((name) =>
    read(import.meta.resolve(`@folio/document/styles/${name}.css`)),
  ),
  read(new URL('post.css', import.meta.url).href),
]
  .join('\n')
  .replace(/\/\*.*?\*\//gs, '')
  .replace(/\s+/g, ' ')
  .replace(/ ?([{};,]) ?/g, '$1');

/** A post as readers get it. */
export function renderPostPage(post: PostPage): string {
  const title = titleOf(post);
  return renderPage(post, renderByline(post), [
    ...(post.isPreview ? [html('base', { target: '_blank' })] : []),
    html('meta', { name: 'description', content: post.description }),
    html('meta', { name: 'author', content: post.author }),
    html('link', { rel: 'canonical', href: post.address }),
    html('meta', { property: 'og:type', content: 'article' }),
    html('meta', { property: 'og:title', content: title }),
    html('meta', { property: 'og:description', content: post.description }),
    html('meta', { property: 'og:url', content: post.address }),
    ...(post.picture ? [html('meta', { property: 'og:image', content: post.picture })] : []),
  ]);
}

/** A note for whoever has its address. It says who shared it, and has nothing for link previews. */
export function renderSharedPage({ sharedBy, ...note }: PageText & { sharedBy: string }): string {
  const byline = html('p', { class: 'post-byline' }, text(`Shared by ${sharedBy}`));
  return renderPage(note, byline, [html('meta', { name: 'robots', content: 'noindex, nofollow' })]);
}

const titleOf = ({ title }: PageText) => title || 'Untitled';

/** A whole page without scripts. Its colours follow the reader's system. */
function renderPage(page: PageText, byline: Html, about: Html[]): string {
  const { look, body } = page;
  const title = titleOf(page);
  const document = html(
    'html',
    { lang: 'und' },
    html(
      'head',
      {},
      html('meta', { charset: 'utf-8' }),
      html('meta', { name: 'viewport', content: 'width=device-width, initial-scale=1' }),
      html('title', {}, text(title)),
      ...about,
      html('style', {}, trusted(STYLES)),
    ),
    html(
      'body',
      { 'data-font': look.font, 'data-text-size': look.textSize, 'data-width': look.width },
      html(
        'div',
        { class: 'post-cover', 'aria-hidden': 'true' },
        trusted(renderCover(look.cover, 'wide')),
      ),
      html(
        'main',
        {},
        html(
          'article',
          {},
          look.icon ? html('div', { class: 'post-icon' }, renderIcon(look.icon, 32)) : join([]),
          html('h1', { class: 'post-title' }, text(title)),
          byline,
          html('div', { class: 'note-text' }, body),
        ),
      ),
    ),
  );
  return `<!doctype html>${document}`;
}

function renderByline({ author, publishedAt, updatedAt }: PostPage): Html {
  const isLater = updatedAt !== null && day(updatedAt) !== day(publishedAt);
  return html(
    'p',
    { class: 'post-byline' },
    text(`${author}, `),
    renderDay(publishedAt),
    ...(isLater ? [text('. Updated '), renderDay(updatedAt)] : []),
  );
}

const LONG_DAY = new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeZone: 'UTC' });

function renderDay(date: Date): Html {
  return html('time', { datetime: day(date) }, text(LONG_DAY.format(date)));
}

function day(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** For an address whose post was unpublished, or never was there. */
export function renderNoPost(message: string): string {
  const page = html(
    'html',
    { lang: 'en' },
    html(
      'head',
      {},
      html('meta', { charset: 'utf-8' }),
      html('meta', { name: 'viewport', content: 'width=device-width, initial-scale=1' }),
      html('title', {}, text(message)),
      html('style', {}, trusted(STYLES)),
    ),
    html(
      'body',
      {},
      html('main', {}, html('article', {}, html('h1', { class: 'post-title' }, text(message)))),
    ),
  );
  return `<!doctype html>${page}`;
}
