import type { Page } from '@folio/sync-client';

export function pageTitle(page: Pick<Page, 'title'>): string {
  return page.title || 'Untitled';
}
